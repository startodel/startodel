import { and, count, desc, eq, inArray, isNull } from "drizzle-orm";
import {
  BoardConflict,
  BoardDocument,
  BoardPublish,
  BoardRevoke,
  BoardSnapshot,
  BoardVersionId,
  type LessonBlocks,
  boardSnapshot,
  canonicalHash,
  LEGAL_TERMS_VERSION,
} from "@startodel/core";
import type { Connection } from "./index.ts";
import type { Transaction } from "./owned.ts";
import { boardPublications as versions, boards, users } from "./schema.ts";
import { recordTermsAcceptance } from "./terms-acceptance.ts";
import { guardBoardDetails } from "./board-details.ts";

// All public reads and Lesson checks fail closed on unsupported or unexpected fields.
// Limit each result set since every snapshot can contain a whole Board.
export async function* publishedVersions(db: Connection, ids: string[], lock = false) {
  for (let i = 0; i < ids.length; i += 32) {
    const query = db
      .select({ versionId: versions.versionId, snapshot: versions.snapshot })
      .from(versions)
      .where(and(inArray(versions.versionId, ids.slice(i, i + 32)), isNull(versions.revokedAt)));
    const rows = await (lock ? query.for("share") : query);
    for (const { versionId, snapshot } of rows) {
      const parsed = BoardSnapshot.safeParse(snapshot);
      if (parsed.success) yield { versionId, snapshot: parsed.data };
    }
  }
}

export async function availableBoardVersions(db: Connection, blocks: LessonBlocks, lock = false) {
  const ids = new Set<string>();
  for (const block of blocks)
    if (block?.type === "board" && BoardVersionId.safeParse(block.versionId).success)
      ids.add(block.versionId);
  const available = new Set<string>();
  for await (const { versionId } of publishedVersions(db, [...ids], lock)) available.add(versionId);
  return available;
}

// A Lesson Owner can forward any public link. A shared lock keeps newly chosen
// versions available through commit. Revocation must not prevent unrelated edits.
export async function validateBoardPins(
  tx: Transaction,
  blocks: LessonBlocks,
  before: LessonBlocks = [],
) {
  const prior = new Map(
    before.flatMap((b) => (b.type === "board" ? [[b.id, b.versionId] as const] : [])),
  );
  const added = blocks.filter((b) => b.type === "board" && b.versionId !== prior.get(b.id));
  if (!added.length) return;
  const available = await availableBoardVersions(tx, added, true);
  for (const b of added)
    if (b.type === "board" && !available.has(b.versionId))
      throw new RangeError(`Block ${b.id} needs an available published Board versionId.`);
}

export function publicationsForOwner(db: Connection, userId: string) {
  const owned = (id: string) => and(eq(versions.userId, userId), eq(versions.boardId, id));
  const fields = { versionId: versions.versionId, revision: versions.revision };
  const board = (tx: Transaction, id: string) =>
    tx
      .select({ name: boards.name, revision: boards.revision, document: boards.document })
      .from(boards)
      .where(and(eq(boards.userId, userId), eq(boards.id, id)));
  const terms = (tx: Transaction) =>
    tx
      .select({ version: users.acceptedTermsVersion, at: users.acceptedTermsAt })
      .from(users)
      .where(eq(users.id, userId));

  async function preview(
    tx: Transaction,
    id: string,
    head: { name: string; revision: number; document: BoardDocument },
  ) {
    const { name, revision, document } = head;
    if (!document.nodes.length) return null;
    const snapshot = boardSnapshot(name, BoardDocument.parse(document));
    // A review is also the receipt key. Even republishing the same revision after
    // revocation requires a fresh review and issues an unrelated, random URL.
    const [prior] = await tx
      .select({ generation: count(), revoked: count(versions.revokedAt) })
      .from(versions)
      .where(and(owned(id), eq(versions.revision, revision)));
    if (!prior || prior.generation !== prior.revoked) return null;
    const review = canonicalHash({
      id: id.toLowerCase(),
      revision,
      snapshot,
      generation: prior.generation,
      terms: LEGAL_TERMS_VERSION,
    });
    return { snapshot, revision, review };
  }

  return {
    async publications(id: string) {
      return db.transaction(
        async (tx) => {
          const [head] = await board(tx, id);
          if (!head) return;
          const items = await tx
            .select(fields)
            .from(versions)
            .where(and(owned(id), isNull(versions.revokedAt)))
            .orderBy(desc(versions.revision));
          const [user] = await terms(tx);
          const accepted = user?.version === LEGAL_TERMS_VERSION && !!user.at;
          const current = items.some((item) => item.revision === head.revision);
          return { items, accepted, preview: current ? null : await preview(tx, id, head) };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },

    async publish(id: string, input: unknown) {
      const { review, acceptTerms } = BoardPublish.parse(input);
      return db.transaction(async (tx) => {
        const [head] = await board(tx, id).for("update");
        if (!head) return;
        const [prior] = await tx
          .select({ ...fields, revokedAt: versions.revokedAt })
          .from(versions)
          .where(and(owned(id), eq(versions.review, review)));
        if (prior)
          return {
            versionId: prior.versionId,
            revision: prior.revision,
            revoked: !!prior.revokedAt,
          };
        const proposal = await preview(tx, id, head);
        if (!proposal || proposal.review !== review)
          throw new BoardConflict("STALE", head.revision);
        guardBoardDetails(head.revision, head.document);
        const [user] = await terms(tx).for("no key update");
        if (user?.version !== LEGAL_TERMS_VERSION || !user.at) {
          if (!acceptTerms) throw new BoardConflict("TERMS_REQUIRED", head.revision);
          await recordTermsAcceptance(tx, userId, "publish");
        }
        const [created] = await tx
          .insert(versions)
          .values({
            userId,
            boardId: id,
            revision: head.revision,
            snapshot: proposal.snapshot,
            review,
            publishedTermsVersion: LEGAL_TERMS_VERSION,
          })
          .returning(fields);
        return { ...created!, revoked: false };
      });
    },

    async revoke(id: string, input: unknown) {
      const { versionId } = BoardRevoke.parse(input);
      const target = and(owned(id), eq(versions.versionId, versionId));
      // Retain the receipt even when the response is lost. No retry can undo a revocation.
      const [updated] = await db
        .update(versions)
        .set({ revokedAt: new Date() })
        .where(and(target, isNull(versions.revokedAt)))
        .returning(fields);
      if (updated) return updated;
      const [existing] = await db.select(fields).from(versions).where(target);
      return existing;
    },
  };
}
