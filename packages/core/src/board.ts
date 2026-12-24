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

const stamp = revision.positive();
const name = text(100);
const rename = z.strictObject({ op: z.literal("renameBoard"), name });
const undo = z.strictObject({ op: z.literal("undo"), targetRevision: stamp });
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
// A rename or an undo always occupies its own revision.
export const BoardBatch = BoardGraphBatch.extend({
  ops: z.union([z.tuple([rename]), z.tuple([undo]), BoardGraphBatch.shape.ops]),
});
export type BoardBatch = z.infer<typeof BoardBatch>;
export function isBoardRename(ops: BoardBatch["ops"]): ops is [z.infer<typeof rename>] {
  return ops.length === 1 && ops[0]?.op === "renameBoard";
}

export function isBoardUndo(ops: BoardBatch["ops"]): ops is [z.infer<typeof undo>] {
  return ops.length === 1 && ops[0]?.op === "undo";
}

// One entry per accepted graph operation. Content, sources and prior documents stay out.
export type BoardInverse = {
  nodes: string[];
  edges: string[];
  steps: string[];
  moves: { id: string; x: number; y: number; manual: boolean }[];
};

export type BoardChangeSummary = { revision: number } & (
  | { kind: "legacy"; actor: null }
  | { kind: "rename"; actor: "session" }
  | { kind: "undo"; actor: "session"; targetRevision: number }
  | {
      kind: "graph";
      actor: "session";
      nodes: number;
      edges: number;
      steps: number;
      moves: number;
      firstId: string;
      status: "available" | "undone" | "changed" | "dependent";
    }
);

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

// This is a separate wire and storage schema. Do not spread draft records into it.
const publicContent = z.strictObject({ label: text(64), explanation: text(400) });
const publicNode = z.string().regex(/^n[0-9]+$/);
const publicEdge = z.string().regex(/^e[0-9]+$/);
export const BoardSnapshot = z.strictObject({
  v: z.literal(1),
  name,
  nodes: z
    .array(
      z.strictObject({
        id: publicNode,
        kind: node.kind,
        position: z.strictObject(point),
        content: publicContent,
      }),
    )
    .min(1)
    .max(80),
  edges: z
    .array(
      z.strictObject({
        id: publicEdge,
        kind: edge.kind,
        from: publicNode,
        to: publicNode,
        content: publicContent,
      }),
    )
    .max(160),
  steps: z
    .array(
      z.strictObject({
        id: z.string().regex(/^s[0-9]+$/),
        targetId: z.union([publicNode, publicEdge]),
        label: text(64),
      }),
    )
    .max(32),
});
export type BoardSnapshot = z.infer<typeof BoardSnapshot>;

export function boardSnapshot(name: string, document: BoardDocument): BoardSnapshot {
  // Item IDs are authored strings too. Only graph-local references survive.
  const ids = new Map<string, string>();
  document.nodes.forEach(({ id }, index) => ids.set(id, "n" + index));
  document.edges.forEach(({ id }, index) => ids.set(id, "e" + index));
  const copy = ({ label, explanation }: z.infer<typeof content>) => ({ label, explanation });
  return BoardSnapshot.parse({
    v: 1,
    name,
    nodes: document.nodes.map(({ id, kind, position: { x, y }, content }) => ({
      id: ids.get(id),
      kind,
      position: { x, y },
      content: copy(content),
    })),
    edges: document.edges.map(({ id, kind, from, to, content }) => ({
      id: ids.get(id),
      kind,
      from: ids.get(from),
      to: ids.get(to),
      content: copy(content),
    })),
    steps: document.focusSteps.map(({ label, targetId }, index) => ({
      id: "s" + index,
      label,
      targetId: ids.get(targetId),
    })),
  });
}

export const BoardPublish = z.strictObject({
  review: z.string().regex(/^[0-9a-f]{64}$/),
  confirm: z.literal(true),
  acceptTerms: z.literal(true).optional(),
});
export const BoardVersionId = z.uuidv4().toLowerCase();
export const BoardRevoke = z.strictObject({ versionId: BoardVersionId });

type ConflictCode =
  | "TERMS_REQUIRED"
  | "FUTURE_BASE"
  | "STALE"
  | "DUPLICATE_ID"
  | "MISSING_TARGET"
  | "REQUEST_REUSED"
  | "UNDO_UNAVAILABLE"
  | "ALREADY_UNDONE"
  | "DEPENDENT"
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
  const inverse: BoardInverse = { nodes: [], edges: [], steps: [], moves: [] };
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
      const { x, y, manual } = n.position;
      inverse.moves.push({ id, x, y, manual });
      n.position = { x: action.x, y: action.y, manual: true, changed: created };
      continue;
    }
    if (ids.has(id)) throw new BoardConflict("DUPLICATE_ID", head, id);
    ids.add(id);
    switch (action.op) {
      case "addNode": {
        const { x, y, kind, content } = action;
        inverse.nodes.push(id);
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
        inverse.edges.push(id);
        edges.push({ id, from, to, kind, content, created });
        break;
      }
      case "addFocusStep": {
        const { targetId, label } = action;
        requireTarget([...nodes, ...edges], targetId);
        const last = focusSteps.at(-1);
        if (last && last.created > baseRevision && last.created !== created)
          throw new BoardConflict("STALE", head, "focusSteps");
        inverse.steps.push(id);
        focusSteps.push({ id, targetId, label, created });
        break;
      }
    }
  }
  return { document: validated({ v: current.v, nodes, edges, focusSteps }, head), inverse };
}

function validated(document: BoardDocument, head: number) {
  const result = BoardDocument.safeParse(document);
  if (!result.success) throw new BoardConflict("INVALID_GRAPH_OR_LIMIT", head);
  return result.data;
}

// Creation stamps identify immutable additions. A position is the only mutable field.
// Even moving back to the same coordinates is a later edit and must be preserved.
export function boardUndoConflict(current: BoardDocument, target: number, inverse: BoardInverse) {
  const added = new Set([...inverse.nodes, ...inverse.edges, ...inverse.steps]);
  for (const id of inverse.nodes) {
    const node = current.nodes.find((n) => n.id === id);
    if (node?.created !== target || node.position.changed !== target)
      return { code: "STALE", field: id + ".position" } as const;
  }
  for (const { id } of inverse.moves) {
    if (current.nodes.find((n) => n.id === id)?.position.changed !== target)
      return { code: "STALE", field: id + ".position" } as const;
  }
  for (const id of inverse.edges)
    if (current.edges.find((e) => e.id === id)?.created !== target)
      return { code: "STALE", field: id } as const;
  for (const id of inverse.steps)
    if (current.focusSteps.find((s) => s.id === id)?.created !== target)
      return { code: "STALE", field: id } as const;
  for (const edge of current.edges)
    if (!added.has(edge.id) && (added.has(edge.from) || added.has(edge.to)))
      return { code: "DEPENDENT", field: edge.id } as const;
  for (const step of current.focusSteps)
    if (!added.has(step.id) && added.has(step.targetId))
      return { code: "DEPENDENT", field: step.id } as const;
}

export function undoBoardChange(
  current: BoardDocument,
  head: number,
  target: number,
  inverse: BoardInverse,
) {
  const conflict = boardUndoConflict(current, target, inverse);
  if (conflict) throw new BoardConflict(conflict.code, head, conflict.field);
  const nodes = current.nodes
    .filter((n) => !inverse.nodes.includes(n.id))
    .map((node) => {
      const move = inverse.moves.find((m) => m.id === node.id);
      if (!move) return node;
      const { x, y, manual } = move;
      return { ...node, position: { x, y, manual, changed: head + 1 } };
    });
  return validated(
    {
      v: current.v,
      nodes,
      edges: current.edges.filter((e) => !inverse.edges.includes(e.id)),
      focusSteps: current.focusSteps.filter((s) => !inverse.steps.includes(s.id)),
    },
    head,
  );
}
