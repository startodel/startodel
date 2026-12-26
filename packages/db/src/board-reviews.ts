import { createHmac } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  BOARD_REVIEW_POLICY,
  BoardConflict,
  BoardDocument,
  BoardReviewBatch,
  type BoardSize,
  boardLayoutReview,
  boardReviewIdentity,
  boardReviewSubjects,
  canonicalHash,
} from "@startodel/core";
import { lockCredential } from "./board-agent.ts";
import type { Connection, McpCredential } from "./index.ts";
import { boardReviews as reviews, boards } from "./schema.ts";

export function reviewsForCredential(
  db: Connection,
  userId: string,
  { kind, id }: McpCredential,
  appSecret?: string,
) {
  const credential = { kind, id: id.toLowerCase() };
  const agent = canonicalHash(credential);
  const owned = (id: string) => and(eq(reviews.userId, userId), eq(reviews.boardId, id));

  // Lock in the same order as Board edits, including on a replay.
  async function lock(tx: Connection, id: string, mode: "share" | "update") {
    const [head] = await tx
      .select({ id: boards.id, revision: boards.revision, document: boards.document })
      .from(boards)
      .where(and(eq(boards.userId, userId), eq(boards.id, id)))
      .for(mode);
    if (head && (await lockCredential(tx, userId, credential))) return head;
  }

  function subjects({ id: boardId, document }: { id: string; document: BoardDocument }) {
    // A public digest of a private source could be tested against guessed URLs.
    // Key only the comparison token. Stored identities survive rotation.
    if (!appSecret) throw new Error("NUXT_APP_SECRET is required for Board reviews");
    const key = createHmac("sha256", appSecret)
      .update("startodel:board-review:v1")
      .update(canonicalHash({ userId, boardId, agent }))
      .digest();
    const targetHashes = new WeakMap<object, string>();
    return new Map(
      boardReviewSubjects(BoardDocument.parse(document)).map((subject) => {
        const identity = boardReviewIdentity(subject, BOARD_REVIEW_POLICY, targetHashes);
        const token = createHmac("sha256", key).update(identity).digest("hex");
        return [subject.id, { subject, identity, token }];
      }),
    );
  }

  return {
    async read(id: string, layout?: BoardSize) {
      return db.transaction(async (tx) => {
        const head = await lock(tx, id, "share");
        if (!head) return;
        const live = subjects(head);
        // One indexed lookup per live item. Do not scan the entire history or
        // search backwards for a report that happens to match today's graph.
        const report = tx
          .select({
            id: reviews.itemId,
            identity: reviews.identity,
            policy: reviews.policy,
            revision: reviews.revision,
            assessment: reviews.assessment,
          })
          .from(reviews)
          .where(and(owned(id), eq(reviews.itemId, sql`item.id`)))
          .orderBy(sql`${reviews.ordinal} desc nulls last`)
          .limit(1)
          .as("report");
        const rows = await tx
          .select({
            id: report.id,
            policy: report.policy,
            revision: report.revision,
            identity: report.identity,
            assessment: report.assessment,
          })
          .from(
            sql`jsonb_array_elements_text(${JSON.stringify([...live.keys()])}::jsonb) as item(id)`,
          )
          .crossJoinLateral(report);
        const latest = new Map(rows.map((row) => [row.id, row]));
        return {
          revision: head.revision,
          policy: BOARD_REVIEW_POLICY,
          ...(layout && { layout: boardLayoutReview(head.document, layout) }),
          items: Array.from(live, ([id, { subject, identity, token }]) => {
            const row = latest.get(id);
            return {
              id,
              type: subject.type,
              token,
              latest: row
                ? {
                    revision: row.revision,
                    policy: row.policy,
                    stale: row.policy !== BOARD_REVIEW_POLICY || row.identity !== identity,
                    agentAssessment: row.assessment,
                    sourceReading: "unattested" as const,
                  }
                : null,
            };
          }),
        };
      });
    },

    async record(id: string, input: unknown) {
      const batch = BoardReviewBatch.parse(input);
      const { requestId, findings } = batch;
      const requestHash = canonicalHash(batch);
      return db.transaction(async (tx) => {
        const head = await lock(tx, id, "update");
        if (!head) return;
        const [prior] = await tx
          .select({
            revision: reviews.revision,
            requestHash: reviews.requestHash,
            agent: reviews.agent,
          })
          .from(reviews)
          .where(and(owned(id), eq(reviews.requestId, requestId)))
          .limit(1);
        if (prior) {
          if (prior.agent !== agent || prior.requestHash !== requestHash)
            throw new BoardConflict("REQUEST_REUSED", head.revision);
          return { requestId, revision: prior.revision, replayed: true };
        }

        const live = subjects(head);
        const revision = head.revision;
        const rows = findings.map(({ id: itemId, token, assessment, reason }) => {
          const target = live.get(itemId);
          if (!target || target.token !== token) throw new BoardConflict("STALE", revision, itemId);
          return {
            userId,
            boardId: head.id,
            requestId,
            itemId,
            revision,
            agent,
            requestHash,
            policy: BOARD_REVIEW_POLICY,
            subject: target.subject,
            identity: target.identity,
            assessment,
            reason,
          };
        });
        await tx.insert(reviews).values(rows);
        return { requestId, revision, replayed: false };
      });
    },
  };
}
