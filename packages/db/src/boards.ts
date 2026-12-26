import { reviewsForCredential } from "./board-reviews.ts";
import { boardDetailBlocker, guardBoardDetails } from "./board-details.ts";
import { publicationsForOwner } from "./board-publications.ts";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import {
  applyBoardBatch,
  boardTextSize,
  BoardAgentBatch,
  BoardCompact,
  compactBoard,
  type BoardCompactResult,
  resolveBoardPlacement,
  BoardBatch,
  BoardConflict,
  BoardCreate,
  BoardList,
  BoardRename,
  type BoardChangeSummary,
  type BoardInverse,
  boardUndoConflict,
  changesFocus,
  nextEditRevisions,
  removedIds,
  undoBoardChange,
  isBoardUndo,
  BoardDocument,
  canonicalHash,
  isBoardRename,
} from "@startodel/core";
import { agentDocument, lockCredential } from "./board-agent.ts";
import type { Connection, McpCredential } from "./index.ts";
import { boards, boardChanges, boardCompactNoops, boardRetiredIds } from "./schema.ts";

type GraphPreview = {
  dryRun: true;
  revision: number;
  writeBlocked: NonNullable<ReturnType<typeof boardDetailBlocker>> | null;
  items: ({ id: string } & ReturnType<typeof boardTextSize>)[];
  pagination: "notMeasured";
  replayed?: never;
};

export function boardsForOwner(db: Connection, userId: string, appSecret?: string) {
  const own = eq(boards.userId, userId);
  const byId = (id: string) => and(own, eq(boards.id, id));
  const changes = (id: string) =>
    and(eq(boardChanges.userId, userId), eq(boardChanges.boardId, id));
  const fields = { id: boards.id, name: boards.name, revision: boards.revision };
  return {
    ...publicationsForOwner(db, userId),

    // Keep review receipts separate from graph and layout changes.
    reviewsForCredential(credential: McpCredential) {
      return reviewsForCredential(db, userId, credential, appSecret);
    },

    // Keep Session-only reads, undo and publication out of the MCP context.
    forCredential(credential: McpCredential) {
      return {
        async list(input: unknown) {
          const { query, before } = BoardList.parse(input);
          const size = 20;
          return db.transaction(async (tx) => {
            if (!(await lockCredential(tx, userId, credential))) return;
            const rows = await tx
              .select({ boardId: boards.id, title: boards.name, revision: boards.revision })
              .from(boards)
              .where(
                and(
                  own,
                  before ? lt(boards.id, before) : undefined,
                  query
                    ? sql`strpos(lower(${boards.name} collate pg_catalog.pg_unicode_fast), lower(${query}::text collate pg_catalog.pg_unicode_fast)) > 0`
                    : undefined,
                ),
              )
              .orderBy(desc(boards.id))
              .limit(size + 1);
            const items = rows.slice(0, size);
            return { items, nextCursor: rows.length > size ? items[size - 1]!.boardId : null };
          });
        },
        async create(input: unknown) {
          return db.transaction(async (tx) => {
            if (!(await lockCredential(tx, userId, credential))) return;
            return create(tx, input, canonicalHash(credential));
          });
        },
        async read(id: string) {
          return db.transaction(async (tx) => {
            const [head] = await tx
              .select({ ...fields, document: boards.document })
              .from(boards)
              .where(byId(id))
              .for("share");
            if (!head || !(await lockCredential(tx, userId, credential))) return;
            return {
              boardId: head.id,
              name: head.name,
              revision: head.revision,
              document: agentDocument(BoardDocument.parse(head.document)),
            };
          });
        },
        async compact(id: string, input: unknown) {
          return commit(id, {
            actor: "mcp",
            credential,
            kind: "compact",
            batch: BoardCompact.parse(input),
          });
        },
        async apply(id: string, input: unknown) {
          return commit(id, {
            actor: "mcp",
            credential,
            kind: "graph",
            batch: BoardAgentBatch.parse(input),
          });
        },
        async rename(id: string, input: unknown) {
          const { title, ...receipt } = BoardRename.parse(input);
          return commit(id, {
            actor: "mcp",
            credential,
            kind: "rename",
            batch: { ...receipt, ops: [{ op: "renameBoard", name: title }] },
          });
        },
      };
    },

    async create(input: unknown) {
      return create(db, input, null);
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
            .select({
              revision: boards.revision,
              document: boards.document,
              editRevisions: boards.editRevisions,
              focusRevision: boards.focusRevision,
            })
            .from(boards)
            .where(byId(id));
          if (!head) return undefined;
          const rows = await tx
            .select({
              revision: boardChanges.revision,
              actor: boardChanges.actor,
              inverse: boardChanges.inverse,
              editInverse: boardChanges.editInverse,
              undoOf: boardChanges.undoOf,
              rename: sql<boolean>`${boardChanges.ops}->0->>'op' = 'renameBoard'`,
            })
            .from(boardChanges)
            .where(changes(id))
            .orderBy(desc(boardChanges.revision))
            .limit(20);
          const undone = new Set(rows.map((row) => row.undoOf));
          const items = rows.map(
            ({
              revision,
              actor,
              inverse: basic,
              editInverse,
              undoOf,
              rename,
            }): BoardChangeSummary => {
              const inverse = editInverse ?? basic;
              if (!actor) return { revision, actor, kind: "legacy" };
              if (undoOf && actor === "session")
                return { revision, actor, kind: "undo", targetRevision: undoOf };
              if (!inverse) {
                if (actor === "mcp" && !rename) throw new Error("Missing Board graph inverse");
                return { revision, actor, kind: "rename" };
              }
              const { nodes, edges, steps, moves } = inverse;
              const removals = removedIds(inverse).length;
              const resizes = inverse.before?.filter((p) => p.op === "resizeNode").length ?? 0;
              const conflict = boardUndoConflict(
                head.document,
                head.revision,
                revision,
                inverse,
                head,
              );
              return {
                revision,
                actor,
                kind: "graph",
                nodes: nodes.length,
                edges: edges.length,
                steps: steps.length,
                moves: moves.length,
                ...(resizes && { resizes }),
                ...(inverse.before && {
                  edits: inverse.before.length - removals - resizes,
                  removals,
                }),
                firstId:
                  nodes[0] ?? edges[0] ?? steps[0] ?? moves[0]?.id ?? inverse.before![0]!.item.id,
                status: undone.has(revision)
                  ? "undone"
                  : conflict?.code === "DEPENDENT"
                    ? "dependent"
                    : conflict
                      ? "changed"
                      : "available",
              };
            },
          );
          return { revision: head.revision, items };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },

    async apply(
      id: string,
      input: unknown,
      actor: "session",
      options?: { requireCurrentRevision: boolean },
    ) {
      const receipt = await commit(id, {
        actor,
        batch: BoardBatch.parse(input),
        requireCurrentRevision: options?.requireCurrentRevision,
      });
      return receipt && { revision: receipt.revision };
    },
  };

  // The existing Owner/request key is the creation receipt. A Session (null)
  // and each MCP credential can replay only their own original title.
  async function create(tx: Connection, input: unknown, creationAgent: string | null) {
    const { requestId, name } = BoardCreate.parse(input);
    const document = BoardDocument.parse({ v: 1, nodes: [], edges: [], focusSteps: [] });
    const [created] = await tx
      .insert(boards)
      .values({ userId, requestId, name, document, creationAgent })
      .onConflictDoNothing({ target: [boards.userId, boards.requestId] })
      .returning(fields);
    if (created) return created;

    const [prior] = await tx
      .select({
        ...fields,
        creationAgent: boards.creationAgent,
        name: sql<string>`coalesce(${boards.creationName}, ${boards.name})`,
      })
      .from(boards)
      .where(and(own, eq(boards.requestId, requestId)));
    if (!prior) throw new Error("Missing Board creation receipt");
    if (prior.creationAgent !== creationAgent || prior.name !== name)
      throw new BoardConflict("REQUEST_REUSED", prior.revision);
    return { id: prior.id, name, revision: 0 };
  }

  function commit(
    id: string,
    request:
      | { actor: "session"; batch: BoardBatch; requireCurrentRevision?: boolean }
      | { actor: "mcp"; credential: McpCredential; kind: "compact"; batch: BoardCompact }
      | { actor: "mcp"; credential: McpCredential; kind: "graph"; batch: BoardAgentBatch }
      | {
          actor: "mcp";
          credential: McpCredential;
          kind: "rename";
          batch: BoardBatch & { ops: [{ op: "renameBoard"; name: string }] };
        },
  ) {
    const { actor, batch } = request;
    const dryRun = request.actor === "mcp" && request.kind === "graph" && request.batch.dryRun;
    const { requestId, baseRevision } = batch;
    const intent = "ops" in batch ? batch.ops : { targetAspect: batch.targetAspect };
    const binding = actor === "mcp" ? canonicalHash(request.credential) : undefined;
    return db.transaction(async (tx) => {
      const [head] = await tx
        .select({
          revision: boards.revision,
          nameRevision: boards.nameRevision,
          editRevisions: boards.editRevisions,
          focusRevision: boards.focusRevision,
          document: boards.document,
        })
        .from(boards)
        .where(byId(id))
        .for("update");
      if (!head) return undefined;

      if (actor === "mcp" && !(await lockCredential(tx, userId, request.credential))) return;

      // The first writer may have committed while this request waited for the lock.
      const [prior] = await tx
        .select({
          revision: boardChanges.revision,
          baseRevision: boardChanges.baseRevision,
          ops: boardChanges.ops,
          agent: boardChanges.agent,
        })
        .from(boardChanges)
        .where(and(changes(id), eq(boardChanges.requestId, requestId)));
      if (prior) {
        if (
          dryRun ||
          prior.agent?.binding !== binding ||
          prior.baseRevision !== baseRevision ||
          canonicalHash(prior.ops) !== canonicalHash(intent)
        )
          throw new BoardConflict("REQUEST_REUSED", head.revision);
        return { revision: prior.revision, replayed: true, ...prior.agent?.compact };
      }
      const [noop] = await tx
        .select()
        .from(boardCompactNoops)
        .where(
          and(
            eq(boardCompactNoops.userId, userId),
            eq(boardCompactNoops.boardId, id),
            eq(boardCompactNoops.requestId, requestId),
          ),
        );
      if (noop) {
        if (
          noop.binding !== binding ||
          noop.baseRevision !== baseRevision ||
          !("targetAspect" in batch) ||
          noop.targetAspect !== batch.targetAspect
        )
          throw new BoardConflict("REQUEST_REUSED", head.revision);
        return { revision: noop.baseRevision, replayed: true, ...noop.result };
      }

      if (baseRevision > head.revision) throw new BoardConflict("FUTURE_BASE", head.revision);
      // Automatic placement is measured against one scene. Check under the Board lock,
      // after receipt replay, without changing how explicitly placed additions merge.
      if (
        request.actor === "session" &&
        request.requireCurrentRevision &&
        baseRevision !== head.revision
      )
        throw new BoardConflict("STALE", head.revision, "placement");
      const revision = head.revision + 1;
      const ops =
        request.actor === "mcp" && request.kind === "graph"
          ? resolveBoardPlacement(head.document, head.revision, request.batch)
          : "ops" in request.batch
            ? request.batch.ops
            : undefined;
      let compact: BoardCompactResult | undefined;
      let positions: { id: string; x: number; y: number }[] = [];
      let inverse: BoardInverse | undefined;
      let undoOf: number | undefined;
      if (!ops) {
        if (!binding || !("targetAspect" in batch)) throw new Error("Missing Board layout request");
        const layout = compactBoard(head.document, head.revision, batch);
        compact = layout.result;
        if (!compact.moved) {
          await tx.insert(boardCompactNoops).values({
            userId,
            boardId: id,
            requestId,
            binding,
            baseRevision,
            targetAspect: batch.targetAspect,
            result: compact,
          });
          return { revision: head.revision, replayed: false, ...compact };
        }
        inverse = layout.inverse;
        positions = layout.document.nodes.flatMap(({ id, position: { x, y, changed } }) =>
          changed === revision ? [{ id, x, y }] : [],
        );
        await tx
          .update(boards)
          .set({ document: layout.document, revision, updatedAt: new Date() })
          .where(byId(id));
      } else if (isBoardRename(ops)) {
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
        let effect: BoardInverse;
        let retire: string[];
        const reserved = (ids: string[]) =>
          and(
            eq(boardRetiredIds.userId, userId),
            eq(boardRetiredIds.boardId, id),
            inArray(boardRetiredIds.itemId, ids),
          );
        if (isBoardUndo(ops)) {
          undoOf = ops[0].targetRevision;
          if (undoOf > baseRevision)
            throw new BoardConflict("STALE", head.revision, "targetRevision");
          const [target] = await tx
            .select({ inverse: boardChanges.inverse, editInverse: boardChanges.editInverse })
            .from(boardChanges)
            .where(and(changes(id), eq(boardChanges.revision, undoOf)));
          const previous = target?.editInverse ?? target?.inverse;
          if (!previous) throw new BoardConflict("UNDO_UNAVAILABLE", head.revision);
          const [reversal] = await tx
            .select({ revision: boardChanges.revision })
            .from(boardChanges)
            .where(and(changes(id), eq(boardChanges.undoOf, undoOf)));
          if (reversal) throw new BoardConflict("ALREADY_UNDONE", head.revision);
          document = undoBoardChange(head.document, head.revision, undoOf, previous, head);
          effect = previous;
          retire = [...previous.nodes, ...previous.edges, ...previous.steps];
          // Only the inverse of this explicit removal can consume its reservations.
          // IDs retired by undoing an addition have no such inverse.
          const restore = removedIds(previous);
          if (restore.length) {
            const restored = await tx
              .delete(boardRetiredIds)
              .where(reserved(restore))
              .returning({ id: boardRetiredIds.itemId });
            if (restored.length !== restore.length)
              throw new BoardConflict("UNDO_UNAVAILABLE", head.revision);
          }
        } else {
          positions = ops.flatMap((op) =>
            op.op === "addNode" ? [{ id: op.id, x: op.x, y: op.y }] : [],
          );
          const result = applyBoardBatch(
            head.document,
            head.revision,
            {
              requestId,
              baseRevision,
              ops,
            },
            head,
          );
          document = result.document;
          effect = inverse = result.inverse;
          retire = removedIds(inverse);
          const added = [...inverse.nodes, ...inverse.edges, ...inverse.steps];
          if (added.length) {
            const [retired] = await tx
              .select({ id: boardRetiredIds.itemId })
              .from(boardRetiredIds)
              .where(reserved(added))
              .limit(1);
            if (retired) throw new BoardConflict("DUPLICATE_ID", head.revision, retired.id);
          }
        }
        const edit = { previous: head.document, ops };
        // Graph previews reach the same placement, conflict, inverse and size
        // checks as a write. Never reserve an ID, persist a receipt or notify.
        if (dryRun) {
          const touched = new Set(
            ops.flatMap((op) => ("content" in op && op.content ? [op.id] : [])),
          );
          const preview: GraphPreview = {
            dryRun: true,
            revision: head.revision,
            writeBlocked: boardDetailBlocker(document, edit) ?? null,
            items: [...document.nodes, ...document.edges]
              .filter((item) => touched.has(item.id))
              .map(({ id, content }) => ({ id, ...boardTextSize(content) })),
            pagination: "notMeasured",
          };
          return preview;
        }
        guardBoardDetails(head.revision, document, edit);
        if (retire.length)
          await tx
            .insert(boardRetiredIds)
            .values(retire.map((itemId) => ({ userId, boardId: id, itemId })));
        const focusRevision = changesFocus(effect) ? revision : undefined;
        const editRevisions = effect.before ? nextEditRevisions(head, revision, effect) : undefined;
        await tx
          .update(boards)
          .set({ document, revision, focusRevision, editRevisions, updatedAt: new Date() })
          .where(byId(id));
      }
      await tx.insert(boardChanges).values({
        userId,
        boardId: id,
        revision,
        requestId,
        baseRevision,
        ops: intent,
        actor,
        agent: binding ? { binding, positions, compact } : undefined,
        // A reflow can move all 80 cards. Never truncate an inverse or
        // expose a partial one to writers with the original 4 KiB limit.
        inverse: compact || inverse?.before ? undefined : inverse,
        editInverse: compact || inverse?.before ? inverse : undefined,
        undoOf,
      });
      // PostgreSQL delivers the wake-up only after this transaction commits.
      await tx.execute(
        sql`select pg_notify('board_revision', ${id.toLowerCase()} || ':' || ${revision}::text)`,
      );
      return { revision, replayed: false, ...compact };
    });
  }
}
