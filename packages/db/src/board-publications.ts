import { and, count, desc, eq, isNull } from "drizzle-orm";
import {
  BoardConflict,
  BoardDocument,
  BoardPublish,
  BoardRevoke,
  boardSnapshot,
  canonicalHash,
  LEGAL_TERMS_VERSION,
} from "@startodel/core";
import type { Connection } from "./index.ts";
import type { Transaction } from "./owned.ts";
import { boardPublications as versions, boards, users } from "./schema.ts";
import { recordTermsAcceptance } from "./terms-acceptance.ts";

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
