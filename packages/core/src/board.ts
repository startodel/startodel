import { z } from "zod";

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((s) => !s.includes("\0") && s.isWellFormed());
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,39}$/);
const revision = z.int().min(0).max(2_147_483_647);
const requestId = z.uuid().toLowerCase();
const coordinate = z.int().min(-50_000).max(50_000);
const point = { x: coordinate, y: coordinate };
const gitSource = z.strictObject({
  kind: z.literal("git"),
  repository: z
    .string()
    .max(160)
    .regex(/^[\w-]+\/[\w-][\w.-]*$/),
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  path: text(240).refine(
    (s) =>
      !/[:\\\p{Cc}]/u.test(s) &&
      s.split("/").every((part) => part && part !== "." && part !== ".."),
  ),
  line: z.int().positive().max(10_000_000),
});
// References are inert metadata. Validating a citation never dereferences its URL.
const webSource = z.strictObject({
  kind: z.literal("web"),
  url: text(2048).refine((value) => {
    if (
      !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/i.test(value) ||
      /[\s\\\p{Cc}]/u.test(value) ||
      !URL.canParse(value)
    )
      return false;
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  }),
  date: z.iso.date(),
  locator: text(160).optional(),
});
const source = z.discriminatedUnion("kind", [gitSource, webSource]);
const content = z.strictObject({
  label: text(64),
  explanation: text(400),
  presenterNote: text(400).optional(),
  evidence: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.enum(["observation", "instruction"]), source }),
    z.strictObject({ kind: z.literal("editorial") }),
  ]),
});

const node = {
  id: key,
  kind: z.enum(["question", "step", "decision", "source", "finding", "outcome", "note"]),
  content,
};
const edge = {
  id: key,
  content,
  from: key,
  to: key,
  kind: z.enum(["sequence", "conditional", "parallel", "repair"]),
};
const step = { id: key, label: text(64), targetId: key };

const name = text(100);
const rename = z.strictObject({ op: z.literal("renameBoard"), name });
export const BoardCreate = z.strictObject({ name, requestId });
export const BoardGraphBatch = z.strictObject({
  requestId,
  baseRevision: revision,
  ops: z
    .array(
      z.discriminatedUnion("op", [
        z.strictObject({ op: z.literal("addNode"), ...node, ...point }),
        z.strictObject({ op: z.literal("addEdge"), ...edge }),
        z.strictObject({ op: z.literal("moveNode"), id: key, ...point }),
        z.strictObject({ op: z.literal("addFocusStep"), ...step }),
      ]),
    )
    .min(1)
    .max(32),
});
// A title is Board metadata. Do not mix it with edits to the versioned graph.
export const BoardBatch = BoardGraphBatch.extend({
  ops: z.union([z.tuple([rename]), BoardGraphBatch.shape.ops]),
});
export type BoardBatch = z.infer<typeof BoardBatch>;
export function isBoardRename(ops: BoardBatch["ops"]): ops is [z.infer<typeof rename>] {
  return ops.length === 1 && ops[0]?.op === "renameBoard";
}

const stamp = revision.positive();
export const BoardDocument = z
  .strictObject({
    v: z.literal(1),
    nodes: z
      .array(
        z.strictObject({
          ...node,
          created: stamp,
          position: z.strictObject({ ...point, manual: z.boolean(), changed: stamp }),
        }),
      )
      .max(80),
    edges: z.array(z.strictObject({ ...edge, created: stamp })).max(160),
    focusSteps: z.array(z.strictObject({ ...step, created: stamp })).max(32),
  })
  .refine(({ nodes, edges, focusSteps }) => {
    const ids = new Set(nodes.map((n) => n.id));
    if (edges.some((e) => e.from === e.to || !ids.has(e.from) || !ids.has(e.to))) return false;
    for (const e of edges) ids.add(e.id);
    if (focusSteps.some((s) => !ids.has(s.targetId))) return false;
    for (const s of focusSteps) ids.add(s.id);
    return ids.size === nodes.length + edges.length + focusSteps.length;
  })
  .refine((doc) => new TextEncoder().encode(JSON.stringify(doc)).length <= 128 * 1024);
export type BoardDocument = z.infer<typeof BoardDocument>;

type ConflictCode =
  | "FUTURE_BASE"
  | "STALE"
  | "DUPLICATE_ID"
  | "MISSING_TARGET"
  | "REQUEST_REUSED"
  | "INVALID_GRAPH_OR_LIMIT";

export class BoardConflict extends Error {
  readonly code: ConflictCode;
  readonly currentRevision: number;
  readonly field?: string;
  constructor(code: ConflictCode, currentRevision: number, field?: string) {
    super(code);
    this.code = code;
    this.currentRevision = currentRevision;
    this.field = field;
  }
}

// Additions depend on the identity of their endpoints, never their positions.
// Only a move touches an existing position. The caller holds the Board row lock.
export function applyBoardBatch(
  current: BoardDocument,
  head: number,
  batch: z.infer<typeof BoardGraphBatch>,
) {
  const { baseRevision, ops } = batch;
  if (baseRevision > head) throw new BoardConflict("FUTURE_BASE", head);
  const created = head + 1;
  const { nodes, edges, focusSteps } = structuredClone(current);
  const ids = new Set([...nodes, ...edges, ...focusSteps].map((item) => item.id));
  function requireTarget<T extends { id: string; created: number }>(items: T[], id: string) {
    const target = items.find((item) => item.id === id);
    if (!target) throw new BoardConflict("MISSING_TARGET", head, id);
    if (target.created > baseRevision && target.created !== created)
      throw new BoardConflict("STALE", head, id);
    return target;
  }
  for (const action of ops) {
    const { id } = action;
    if (action.op === "moveNode") {
      const n = requireTarget(nodes, id);
      if (n.position.changed > baseRevision)
        throw new BoardConflict("STALE", head, id + ".position");
      n.position = { x: action.x, y: action.y, manual: true, changed: created };
      continue;
    }
    if (ids.has(id)) throw new BoardConflict("DUPLICATE_ID", head, id);
    ids.add(id);
    switch (action.op) {
      case "addNode": {
        const { x, y, kind, content } = action;
        nodes.push({
          id,
          kind,
          content,
          created,
          position: { x, y, manual: false, changed: created },
        });
        break;
      }
      case "addEdge": {
        const { from, to, kind, content } = action;
        requireTarget(nodes, from);
        requireTarget(nodes, to);
        edges.push({ id, from, to, kind, content, created });
        break;
      }
      case "addFocusStep": {
        const { targetId, label } = action;
        requireTarget([...nodes, ...edges], targetId);
        const last = focusSteps.at(-1);
        if (last && last.created > baseRevision && last.created !== created)
          throw new BoardConflict("STALE", head, "focusSteps");
        focusSteps.push({ id, targetId, label, created });
        break;
      }
    }
  }
  const result = BoardDocument.safeParse({ v: current.v, nodes, edges, focusSteps });
  if (!result.success) throw new BoardConflict("INVALID_GRAPH_OR_LIMIT", head);
  return result.data;
}
