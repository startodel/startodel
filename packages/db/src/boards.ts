import { publicationsForOwner } from "./board-publications.ts";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import {
  applyBoardBatch,
  BoardBatch,
  BoardConflict,
  BoardCreate,
  type BoardChangeSummary,
  type BoardInverse,
  boardUndoConflict,
  undoBoardChange,
  isBoardUndo,
  BoardDocument,
  canonicalHash,
  isBoardRename,
} from "@startodel/core";
import type { Connection } from "./index.ts";
import { boards, boardChanges, boardRetiredIds } from "./schema.ts";

export function boardsForOwner(db: Connection, userId: string) {
  const own = eq(boards.userId, userId);
  const byId = (id: string) => and(own, eq(boards.id, id));
  const changes = (id: string) =>
    and(eq(boardChanges.userId, userId), eq(boardChanges.boardId, id));
  const fields = { id: boards.id, name: boards.name, revision: boards.revision };
  return {
    ...publicationsForOwner(db, userId),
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
        .select({ ...fields, name: sql<string>`coalesce(${boards.creationName}, ${boards.name})` })
        .from(boards)
        .where(and(own, eq(boards.requestId, requestId)));
      if (!prior) throw new Error("Missing Board creation receipt");
      if (prior.name !== name) throw new BoardConflict("REQUEST_REUSED", prior.revision);
      return { ...prior, revision: 0 };
    },

    async list(before?: string) {
      // UUIDv7 keeps this cursor stable when a Board receives another edit.
      const size = 20;
      const rows = await db
        .select({ ...fields, updatedAt: boards.updatedAt })
        .from(boards)
        .where(and(own, before ? lt(boards.id, before) : undefined))
        .orderBy(desc(boards.id))
        .limit(size + 1);
      const items = rows.slice(0, size);
      return { items, nextCursor: rows.length > size ? items[size - 1]!.id : null };
    },

    async revision(id: string) {
      const [row] = await db.select({ revision: boards.revision }).from(boards).where(byId(id));
      return row;
    },

    async read(id: string) {
      const [row] = await db
        .select({ ...fields, document: boards.document })
        .from(boards)
        .where(byId(id));
      return row && { ...row, document: BoardDocument.parse(row.document) };
    },

    async history(id: string) {
      // Read the head and its latest receipts in the same snapshot. A reversal of
      // any item in this window must also be in the window, ahead of that item.
      return db.transaction(
        async (tx) => {
          const [head] = await tx
            .select({ revision: boards.revision, document: boards.document })
            .from(boards)
            .where(byId(id));
          if (!head) return undefined;
          const rows = await tx
            .select({
              revision: boardChanges.revision,
              actor: boardChanges.actor,
              inverse: boardChanges.inverse,
              undoOf: boardChanges.undoOf,
            })
            .from(boardChanges)
            .where(changes(id))
            .orderBy(desc(boardChanges.revision))
            .limit(20);
          const undone = new Set(rows.map((row) => row.undoOf));
          const items = rows.map(({ revision, actor, inverse, undoOf }): BoardChangeSummary => {
            if (!actor) return { revision, actor, kind: "legacy" };
            if (undoOf) return { revision, actor, kind: "undo", targetRevision: undoOf };
            if (!inverse) return { revision, actor, kind: "rename" };
            const { nodes, edges, steps, moves } = inverse;
            const conflict = boardUndoConflict(head.document, revision, inverse);
            return {
              revision,
              actor,
              kind: "graph",
              nodes: nodes.length,
              edges: edges.length,
              steps: steps.length,
              moves: moves.length,
              firstId: nodes[0] ?? edges[0] ?? steps[0] ?? moves[0]!.id,
              status: undone.has(revision)
                ? "undone"
                : conflict?.code === "DEPENDENT"
                  ? "dependent"
                  : conflict
                    ? "changed"
                    : "available",
            };
          });
          return { revision: head.revision, items };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },

    // Actor identity is the authenticated userId. Only the Session handler supplies
    // the authentication kind, never the request body or a credential identifier.
    async apply(id: string, input: unknown, actor: "session") {
      const { requestId, baseRevision, ops } = BoardBatch.parse(input);
      return db.transaction(async (tx) => {
        const [head] = await tx
          .select({
            revision: boards.revision,
            nameRevision: boards.nameRevision,
            focusRevision: boards.focusRevision,
            document: boards.document,
          })
          .from(boards)
          .where(byId(id))
          .for("update");
        if (!head) return undefined;

        // The first writer may have committed while this request waited for the lock.
        const [prior] = await tx
          .select({
            revision: boardChanges.revision,
            baseRevision: boardChanges.baseRevision,
            ops: boardChanges.ops,
          })
          .from(boardChanges)
          .where(and(changes(id), eq(boardChanges.requestId, requestId)));
        if (prior) {
          if (
            prior.baseRevision !== baseRevision ||
            canonicalHash(prior.ops) !== canonicalHash(ops)
          )
            throw new BoardConflict("REQUEST_REUSED", head.revision);
          return { revision: prior.revision };
        }

        if (baseRevision > head.revision) throw new BoardConflict("FUTURE_BASE", head.revision);
        const revision = head.revision + 1;
        let inverse: BoardInverse | undefined;
        let undoOf: number | undefined;
        if (isBoardRename(ops)) {
          if (head.nameRevision > baseRevision)
            throw new BoardConflict("STALE", head.revision, "name");
          await tx
            .update(boards)
            .set({
              name: ops[0].name,
              creationName: sql`coalesce(${boards.creationName}, ${boards.name})`,
              nameRevision: revision,
              revision,
              updatedAt: new Date(),
            })
            .where(byId(id));
        } else {
          let document: BoardDocument;
          let focusRevision: number | undefined;
          if (isBoardUndo(ops)) {
            undoOf = ops[0].targetRevision;
            if (undoOf > baseRevision)
              throw new BoardConflict("STALE", head.revision, "targetRevision");
            const [target] = await tx
              .select({ inverse: boardChanges.inverse })
              .from(boardChanges)
              .where(and(changes(id), eq(boardChanges.revision, undoOf)));
            if (!target?.inverse) throw new BoardConflict("UNDO_UNAVAILABLE", head.revision);
            const [reversal] = await tx
              .select({ revision: boardChanges.revision })
              .from(boardChanges)
              .where(and(changes(id), eq(boardChanges.undoOf, undoOf)));
            if (reversal) throw new BoardConflict("ALREADY_UNDONE", head.revision);
            document = undoBoardChange(head.document, head.revision, undoOf, target.inverse);
            const { nodes, edges, steps } = target.inverse;
            if (steps.length) focusRevision = revision;
            const retired = [...nodes, ...edges, ...steps];
            if (retired.length)
              await tx
                .insert(boardRetiredIds)
                .values(retired.map((itemId) => ({ userId, boardId: id, itemId })));
          } else {
            const result = applyBoardBatch(head.document, head.revision, {
              requestId,
              baseRevision,
              ops,
            });
            document = result.document;
            inverse = result.inverse;
            // A removal can make the last surviving step older than the writer's base.
            if (inverse.steps.length) {
              if (head.focusRevision > baseRevision)
                throw new BoardConflict("STALE", head.revision, "focusSteps");
              focusRevision = revision;
            }
            const added = [...inverse.nodes, ...inverse.edges, ...inverse.steps];
            if (added.length) {
              const [retired] = await tx
                .select({ id: boardRetiredIds.itemId })
                .from(boardRetiredIds)
                .where(
                  and(
                    eq(boardRetiredIds.userId, userId),
                    eq(boardRetiredIds.boardId, id),
                    inArray(boardRetiredIds.itemId, added),
                  ),
                )
                .limit(1);
              if (retired) throw new BoardConflict("DUPLICATE_ID", head.revision, retired.id);
            }
          }
          await tx
            .update(boards)
            .set({ document, revision, focusRevision, updatedAt: new Date() })
            .where(byId(id));
        }
        await tx.insert(boardChanges).values({
          userId,
          boardId: id,
          revision,
          requestId,
          baseRevision,
          ops,
          actor,
          inverse,
          undoOf,
        });
        // PostgreSQL delivers the wake-up only after this transaction commits.
        await tx.execute(
          sql`select pg_notify('board_revision', ${id.toLowerCase()} || ':' || ${revision}::text)`,
        );
        return { revision };
      });
    },
  };
}
