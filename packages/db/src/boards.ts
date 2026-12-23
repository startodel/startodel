import { and, eq } from "drizzle-orm";
import {
  applyBoardBatch,
  BoardBatch,
  BoardConflict,
  BoardCreate,
  BoardDocument,
  canonicalHash,
} from "@startodel/core";
import type { Connection } from "./index.ts";
import { boards, boardChanges } from "./schema.ts";

export function boardsForOwner(db: Connection, userId: string) {
  const own = eq(boards.userId, userId);
  const byId = (id: string) => and(own, eq(boards.id, id));
  const fields = { id: boards.id, name: boards.name, revision: boards.revision };
  return {
    async create(input: unknown) {
      const { requestId, name } = BoardCreate.parse(input);
      const document = BoardDocument.parse({ v: 1, nodes: [], edges: [], focusSteps: [] });
      const [created] = await db
        .insert(boards)
        .values({ userId, requestId, name, document })
        .onConflictDoNothing({ target: [boards.userId, boards.requestId] })
        .returning(fields);
      if (created) return created;

      const [prior] = await db
        .select(fields)
        .from(boards)
        .where(and(own, eq(boards.requestId, requestId)));
      if (!prior) throw new Error("Missing Board creation receipt");
      if (prior.name !== name) throw new BoardConflict("REQUEST_REUSED", prior.revision);
      return { ...prior, revision: 0 };
    },

    async read(id: string) {
      const [row] = await db
        .select({ ...fields, document: boards.document })
        .from(boards)
        .where(byId(id));
      return row && { ...row, document: BoardDocument.parse(row.document) };
    },

    async apply(id: string, input: unknown) {
      const { requestId, baseRevision, ops } = BoardBatch.parse(input);
      return db.transaction(async (tx) => {
        const [head] = await tx
          .select({ revision: boards.revision, document: boards.document })
          .from(boards)
          .where(byId(id))
          .for("update");
        if (!head) return undefined;

        // The first writer may have committed while this request waited for the lock.
        const [prior] = await tx
          .select()
          .from(boardChanges)
          .where(
            and(
              eq(boardChanges.userId, userId),
              eq(boardChanges.boardId, id),
              eq(boardChanges.requestId, requestId),
            ),
          );
        if (prior) {
          if (
            prior.baseRevision !== baseRevision ||
            canonicalHash(prior.ops) !== canonicalHash(ops)
          )
            throw new BoardConflict("REQUEST_REUSED", head.revision);
          return { revision: prior.revision };
        }

        const document = applyBoardBatch(head.document, head.revision, {
          requestId,
          baseRevision,
          ops,
        });
        const revision = head.revision + 1;
        await tx.update(boards).set({ document, revision, updatedAt: new Date() }).where(byId(id));
        await tx
          .insert(boardChanges)
          .values({ userId, boardId: id, revision, requestId, baseRevision, ops });
        return { revision };
      });
    },
  };
}
