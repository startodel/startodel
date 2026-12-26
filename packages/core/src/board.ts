import { BoardVisual, isBoardVisual } from "./board-visual.ts";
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
export const boardCoordinateLimit = 50_000;
const coordinate = z.int().min(-boardCoordinateLimit).max(boardCoordinateLimit);
// In Board coordinates. Every original silhouette, including a heading, fits these bounds.
export const boardSizeLimits = {
  minWidth: 192,
  maxWidth: 1024,
  minHeight: 96,
  maxHeight: 768,
} as const;
const dimensions = z.strictObject({
  width: z.int().min(boardSizeLimits.minWidth).max(boardSizeLimits.maxWidth),
  height: z.int().min(boardSizeLimits.minHeight).max(boardSizeLimits.maxHeight),
});
export type BoardSize = z.infer<typeof dimensions>;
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
const detail = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("paragraph"), text: text(1000) }),
  z.strictObject({
    type: z.literal("list"),
    ordered: z.boolean(),
    items: z.array(text(200)).min(1).max(8),
  }),
  z.strictObject({
    type: z.literal("code"),
    language: text(32)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_+#.-]*$/)
      .optional(),
    // Keep indentation and trailing whitespace. Count the final empty line too.
    text: z
      .string()
      .overwrite((s) => s.replace(/\r\n?/g, "\n"))
      .min(1)
      .max(1600)
      .refine((s) => !!s.trim() && !s.includes("\0") && s.isWellFormed())
      .refine((s) => s.split(/[\n\u2028\u2029]/u, 25).length <= 24),
  }),
  BoardVisual,
]);
export type BoardDetail = z.infer<typeof detail>;
const details = z
  .array(detail)
  .min(1)
  .max(8)
  .refine((blocks) => blocks.filter(isBoardVisual).length <= 2, "Use at most two visuals per item")
  .refine((blocks) => new TextEncoder().encode(JSON.stringify(blocks)).length <= 6 * 1024);
const content = z.strictObject({
  label: text(64),
  explanation: text(400),
  details: details.optional(),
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

// Patches leave omitted fields intact. Presenter notes never enter an edit request.
const patch = content
  .omit({ presenterNote: true })
  .extend({ details: details.nullable() })
  .partial()
  .refine((value) => Object.values(value).some((field) => field !== undefined));
// insertStep checks the current length after earlier operations in the batch.
const index = z.int().min(0);
const stamp = revision.positive();
const name = text(100);
const rename = z.strictObject({ op: z.literal("renameBoard"), name });
const undo = z.strictObject({ op: z.literal("undo"), targetRevision: stamp });
export const BoardCreate = z.strictObject({ name, requestId });
export const BoardList = z.strictObject({
  query: name.optional(),
  before: z.uuid().toLowerCase().optional(),
});
export const BoardRename = z.strictObject({ title: name, baseRevision: revision, requestId });
// Session and MCP use the same patches, step ordering and explicit removals.
const sharedGraphOps = [
  z.strictObject({ op: z.literal("addFocusStep"), ...step, index: index.optional() }),
  z
    .strictObject({
      op: z.literal("editNode"),
      id: key,
      content: patch.optional(),
      kind: node.kind.optional(),
    })
    .refine((a) => !!(a.content || a.kind)),
  z
    .strictObject({
      op: z.literal("editEdge"),
      id: key,
      content: patch.optional(),
      kind: edge.kind.optional(),
      from: key.optional(),
      to: key.optional(),
    })
    .refine((a) => !!(a.content || a.kind || a.from || a.to)),
  z
    .strictObject({
      op: z.literal("editFocusStep"),
      id: key,
      label: step.label.optional(),
      targetId: key.optional(),
      index: index.optional(),
    })
    .refine((a) => !!(a.label || a.targetId) || a.index !== undefined),
  z.strictObject({ op: z.literal("removeNode"), id: key }),
  z.strictObject({ op: z.literal("removeEdge"), id: key }),
  z.strictObject({ op: z.literal("removeFocusStep"), id: key }),
] as const;

// Only the Session can supply geometry or private presenter notes.
const agentContent = content.omit({ presenterNote: true });
export const BoardAgentBatch = z
  .strictObject({
    dryRun: z.boolean().optional(),
    requestId,
    baseRevision: revision,
    ops: z
      .array(
        z.discriminatedUnion("op", [
          z.strictObject({
            op: z.literal("addNode"),
            ...node,
            content: agentContent,
            near: key.optional(),
          }),
          z.strictObject({ op: z.literal("addEdge"), ...edge, content: agentContent }),
          ...sharedGraphOps,
        ]),
      )
      .min(1)
      .max(32),
  })
  .refine((batch) => new TextEncoder().encode(JSON.stringify(batch)).length <= 64 * 1024);
export type BoardAgentBatch = z.infer<typeof BoardAgentBatch>;

export const BoardGraphBatch = z.strictObject({
  requestId,
  baseRevision: revision,
  ops: z
    .array(
      z.discriminatedUnion("op", [
        z.strictObject({ op: z.literal("addNode"), ...node, ...point }),
        z.strictObject({ op: z.literal("addEdge"), ...edge }),
        z.strictObject({ op: z.literal("moveNode"), id: key, ...point }),
        z.strictObject({ op: z.literal("resizeNode"), id: key, ...dimensions.shape }),
        ...sharedGraphOps,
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

export type BoardGraphBatch = z.infer<typeof BoardGraphBatch>;
export type BoardOperation = BoardGraphBatch["ops"][number];
type Node = BoardDocument["nodes"][number];
type Edge = BoardDocument["edges"][number];
type Step = BoardDocument["focusSteps"][number];
// Only explicit removals need a complete previous element, including private cues.
type Previous =
  | { op: "removeNode"; item: Node; index: number }
  | { op: "removeEdge"; item: Edge; index: number }
  | { op: "removeFocusStep" | "editFocusStep"; item: Step; index: number }
  | { op: "resizeNode"; item: Pick<Node, "id" | "size"> }
  | { op: "editNode"; item: Omit<Node, "position" | "size" | "sizeChanged"> }
  | { op: "editEdge"; item: Edge };

export type BoardStamps = { editRevisions: Record<string, number>; focusRevision: number };

export type BoardInverse = {
  nodes: string[];
  edges: string[];
  steps: string[];
  before?: Previous[];
  moves: { id: string; x: number; y: number; manual: boolean }[];
};

export type BoardChangeSummary = { revision: number } & (
  | { kind: "legacy"; actor: null }
  | { kind: "rename"; actor: "session" | "mcp" }
  | { kind: "undo"; actor: "session"; targetRevision: number }
  | {
      kind: "graph";
      actor: "session" | "mcp";
      nodes: number;
      edges: number;
      steps: number;
      moves: number;
      resizes?: number;
      edits?: number;
      removals?: number;
      firstId: string;
      status: "available" | "undone" | "changed" | "dependent";
    }
);

function withinBoardBudget(value: object) {
  return new TextEncoder().encode(JSON.stringify(value)).length <= 128 * 1024;
}

export const BoardDocument = z
  .strictObject({
    v: z.literal(1),
    nodes: z
      .array(
        z
          .strictObject({
            ...node,
            created: stamp,
            position: z.strictObject({ ...point, manual: z.boolean(), changed: stamp }),
            size: dimensions.optional(),
            // Keep the clock even when undo restores automatic sizing.
            sizeChanged: stamp.optional(),
          })
          .refine((item) => !item.size || !!item.sizeChanged),
      )
      .max(80),
    edges: z.array(z.strictObject({ ...edge, created: stamp })).max(160),
    focusSteps: z.array(z.strictObject({ ...step, created: stamp })),
  })
  .refine(({ nodes, edges, focusSteps }) => {
    const ids = new Set(nodes.map((n) => n.id));
    if (edges.some((e) => e.from === e.to || !ids.has(e.from) || !ids.has(e.to))) return false;
    for (const e of edges) ids.add(e.id);
    if (focusSteps.some((s) => !ids.has(s.targetId))) return false;
    for (const s of focusSteps) ids.add(s.id);
    return ids.size === nodes.length + edges.length + focusSteps.length;
  })
  .refine(withinBoardBudget);
export type BoardDocument = z.infer<typeof BoardDocument>;

// This is a separate wire and storage schema. Do not spread draft records into it.
const publicContent = z.strictObject({
  label: text(64),
  explanation: text(400),
  details: details.optional(),
});
export type BoardVisibleContent = z.infer<typeof publicContent>;

function visibleDetail(block: BoardDetail): BoardDetail {
  const { type } = block;
  switch (type) {
    case "sequence":
    case "relation":
    case "compare":
    case "tabular": {
      const { variant } = block;
      switch (variant) {
        case "steps":
          return {
            type: block.type,
            variant,
            items: block.items.map(({ label, text }) => ({ label, ...(text && { text }) })),
          };
        case "timeline":
          return {
            type: block.type,
            variant,
            spacing: block.spacing,
            events: block.events.map(({ at, label }) => ({ at, label })),
          };
        case "decision":
          return {
            type: block.type,
            variant,
            question: block.question,
            branches: block.branches.map(({ label, text }) => ({ label, text })),
          };
        case "pipeline":
          return {
            type: block.type,
            variant,
            input: block.input,
            change: block.change,
            output: block.output,
          };
        case "group":
          return {
            type: block.type,
            variant,
            category: block.category,
            members: [...block.members],
          };
        case "hierarchy":
          return { type: block.type, variant, parent: block.parent, children: [...block.children] };
        case "before-after":
          return { type: block.type, variant, before: block.before, after: block.after };
        case "tradeoff":
          return {
            type: block.type,
            variant,
            benefit: block.benefit,
            limitation: block.limitation,
          };
        case "options":
          return {
            type: block.type,
            variant,
            items: block.items.map(({ label, text }) => ({ label, text })),
          };
        case "key-value":
          return {
            type: block.type,
            variant,
            items: block.items.map(({ label, text }) => ({ label, text })),
          };
        case "matrix":
          return {
            type: block.type,
            variant,
            heading: block.heading,
            columns: [...block.columns],
            rows: block.rows.map(({ label, cells }) => ({
              label,
              cells: cells.map(({ text, tone }) => ({ text, ...(tone && { tone }) })),
            })),
          };
        case "table":
          return {
            type: block.type,
            variant,
            heading: block.heading,
            columns: block.columns.map(({ label, unit }) => ({ label, ...(unit && { unit }) })),
            rows: block.rows.map(({ label, values }) => ({ label, values: [...values] })),
          };
      }
    }
    case "accent":
      if (block.variant === "callout") {
        const { intent, text, variant } = block;
        return { type, variant, ...(intent && { intent }), text };
      }
      return {
        type,
        variant: block.variant,
        items: block.items.map(({ label, status }) => ({ label, status })),
      };
    case "measure": {
      const { variant } = block;
      if (variant === "range") {
        const { min, max, unit, band, marker } = block;
        return {
          type,
          variant,
          min,
          max,
          unit,
          ...(band && { band: { min: band.min, max: band.max } }),
          ...(marker !== undefined && { marker }),
        };
      }
      if (variant === "share")
        return {
          type,
          variant,
          total: block.total,
          unit: block.unit,
          items: block.items.map(({ label, value }) => ({ label, value })),
        };
      if (variant === "bars")
        return {
          type,
          variant,
          unit: block.unit,
          items: block.items.map(({ label, value }) => ({ label, value })),
        };
      const visible = ({
        label,
        value,
        unit,
        context,
      }: Extract<BoardVisual, { variant: "pair" }>["items"][number]) => ({
        label,
        value,
        unit,
        ...(context && { context }),
      });
      return variant === "fact"
        ? { type, variant, ...visible(block) }
        : { type, variant, items: block.items.map(visible) };
    }
    case "paragraph":
      return { type, text: block.text };
    case "list":
      return { type, ordered: block.ordered, items: [...block.items] };
    case "code":
      return { type, ...(block.language && { language: block.language }), text: block.text };
  }
}

export function boardVisibleContent({ label, explanation, details }: BoardVisibleContent) {
  return { label, explanation, ...(details && { details: details.map(visibleDetail) }) };
}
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
        size: dimensions.optional(),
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
    // The public path drops creation stamps and remaps IDs to short aliases.
    .refine(withinBoardBudget),
});
export type BoardSnapshot = z.infer<typeof BoardSnapshot>;

export function boardSnapshot(name: string, document: BoardDocument): BoardSnapshot {
  // Item IDs are authored strings too. Only graph-local references survive.
  const ids = new Map<string, string>();
  document.nodes.forEach(({ id }, index) => ids.set(id, "n" + index));
  document.edges.forEach(({ id }, index) => ids.set(id, "e" + index));
  return BoardSnapshot.parse({
    v: 1,
    name,
    nodes: document.nodes.map(({ id, kind, position: { x, y }, size, content }) => ({
      id: ids.get(id),
      kind,
      position: { x, y },
      ...(size && { size: { width: size.width, height: size.height } }),
      content: boardVisibleContent(content),
    })),
    edges: document.edges.map(({ id, kind, from, to, content }) => ({
      id: ids.get(id),
      kind,
      from: ids.get(from),
      to: ids.get(to),
      content: boardVisibleContent(content),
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
  | "VISUALS_DISABLED"
  | "DETAILS_DISABLED"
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

const emptyStamps: BoardStamps = { editRevisions: {}, focusRevision: 0 };
function edited(stamps: BoardStamps, id: string) {
  return Object.hasOwn(stamps.editRevisions, id) ? stamps.editRevisions[id]! : 0;
}
function focusHead(document: BoardDocument, stamps: BoardStamps) {
  // Writers before selective undo only stamped the new step.
  return Math.max(stamps.focusRevision, ...document.focusSteps.map((s) => s.created));
}
export function changesFocus(inverse: BoardInverse) {
  return (
    !!inverse.steps.length ||
    !!inverse.before?.some((p) => p.op === "editFocusStep" || p.op === "removeFocusStep")
  );
}

export function removedIds(inverse: BoardInverse) {
  return (inverse.before ?? []).filter((p) => p.op.startsWith("remove")).map((p) => p.item.id);
}

export function nextEditRevisions(stamps: BoardStamps, revision: number, inverse: BoardInverse) {
  const result = { ...stamps.editRevisions };
  for (const { op, item } of inverse.before ?? []) {
    if (op === "resizeNode") continue;
    if (op.startsWith("remove")) delete result[item.id];
    else result[item.id] = revision;
  }
  return result;
}

function editableContent({ label, explanation, details, evidence }: Node["content"]) {
  return { label, explanation, ...(details && { details }), evidence };
}

function patchContent(
  { details: previous, ...current }: Node["content"],
  { details = previous, ...fields }: z.infer<typeof patch> = {},
) {
  return { ...current, ...fields, ...(details && { details }) };
}

// Edit inverses (including legacy ones) contain the entire previous editable
// content. Absence restores absence, while the private cue stays independent.
function restoreContent({ presenterNote }: Node["content"], previous: Node["content"]) {
  return { ...editableContent(previous), ...(presenterNote && { presenterNote }) };
}

// The caller holds the Board lock. Content, position and size have independent clocks.
// Each may be changed once per item. A removal consumes all three.
export function applyBoardBatch(
  current: BoardDocument,
  head: number,
  { baseRevision, ops }: BoardGraphBatch,
  stamps: BoardStamps = emptyStamps,
) {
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
  function change<T extends Node | Edge | Step>(items: T[], id: string) {
    const target = requireTarget(items, id);
    if (
      target.created === created ||
      edited(stamps, id) > baseRevision ||
      inverse.before?.some((p) => p.op !== "resizeNode" && p.item.id === id)
    )
      throw new BoardConflict("STALE", head, id + ".content");
    return target;
  }
  function insertStep(item: Step, at: number) {
    if (at > focusSteps.length)
      throw new BoardConflict("INVALID_GRAPH_OR_LIMIT", head, "focusSteps");
    focusSteps.splice(at, 0, item);
  }
  const focus = focusHead(current, stamps);
  for (const action of ops) {
    const { id, op } = action;
    if (op === "addNode" || op === "addEdge" || op === "addFocusStep") {
      if (ids.has(id)) throw new BoardConflict("DUPLICATE_ID", head, id);
      ids.add(id);
    }
    if (
      (op === "addFocusStep" || op === "editFocusStep" || op === "removeFocusStep") &&
      focus > baseRevision
    )
      throw new BoardConflict("STALE", head, "focusSteps");
    switch (op) {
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
        inverse.steps.push(id);
        insertStep({ id, targetId, label, created }, action.index ?? focusSteps.length);
        break;
      }
      case "moveNode": {
        const n = requireTarget(nodes, id);
        if (n.position.changed > baseRevision)
          throw new BoardConflict("STALE", head, id + ".position");
        const { x, y, manual } = n.position;
        inverse.moves.push({ id, x, y, manual });
        n.position = { x: action.x, y: action.y, manual: true, changed: created };
        break;
      }
      case "resizeNode": {
        const n = requireTarget(nodes, id);
        if ((n.sizeChanged ?? n.created) > baseRevision)
          throw new BoardConflict("STALE", head, id + ".size");
        (inverse.before ??= []).push({ op, item: { id, size: n.size } });
        n.size = { width: action.width, height: action.height };
        n.sizeChanged = created;
        break;
      }
      case "editNode": {
        const n = change(nodes, id);
        (inverse.before ??= []).push({
          op,
          item: { id, created: n.created, kind: n.kind, content: editableContent(n.content) },
        });
        n.content = patchContent(n.content, action.content);
        n.kind = action.kind ?? n.kind;
        break;
      }
      case "editEdge": {
        const e = change(edges, id);
        (inverse.before ??= []).push({ op, item: { ...e, content: editableContent(e.content) } });
        if (action.from) e.from = requireTarget(nodes, action.from).id;
        if (action.to) e.to = requireTarget(nodes, action.to).id;
        e.kind = action.kind ?? e.kind;
        e.content = patchContent(e.content, action.content);
        break;
      }
      case "removeNode": {
        const n = change(nodes, id);
        if (n.position.changed > baseRevision)
          throw new BoardConflict("STALE", head, id + ".position");
        if ((n.sizeChanged ?? n.created) > baseRevision)
          throw new BoardConflict("STALE", head, id + ".size");
        (inverse.before ??= []).push({
          op,
          item: n,
          index: current.nodes.findIndex((v) => v.id === id),
        });
        nodes.splice(nodes.indexOf(n), 1);
        break;
      }
      case "removeEdge": {
        const e = change(edges, id);
        (inverse.before ??= []).push({
          op,
          item: e,
          index: current.edges.findIndex((v) => v.id === id),
        });
        edges.splice(edges.indexOf(e), 1);
        break;
      }
      case "editFocusStep":
      case "removeFocusStep": {
        const s = change(focusSteps, id);
        const at = focusSteps.indexOf(s);
        (inverse.before ??= []).push({
          op,
          item: s,
          index: current.focusSteps.findIndex((v) => v.id === id),
        });
        focusSteps.splice(at, 1);
        if (op === "editFocusStep") {
          const targetId = action.targetId ?? s.targetId;
          requireTarget([...nodes, ...edges], targetId);
          insertStep({ ...s, label: action.label ?? s.label, targetId }, action.index ?? at);
        }
        break;
      }
    }
  }
  const document = { v: current.v, nodes, edges, focusSteps };
  checkDependencies(document, head);
  return { document: validated(document, head), inverse };
}

function checkDependencies({ nodes, edges, focusSteps }: BoardDocument, head: number) {
  const ids = new Set(nodes.map((n) => n.id));
  for (const e of edges)
    if (!ids.has(e.from) || !ids.has(e.to)) throw new BoardConflict("DEPENDENT", head, e.id);
  for (const e of edges) ids.add(e.id);
  for (const s of focusSteps)
    if (!ids.has(s.targetId)) throw new BoardConflict("DEPENDENT", head, s.id);
}
function validated(document: BoardDocument, head: number) {
  const result = BoardDocument.safeParse(document);
  if (!result.success) throw new BoardConflict("INVALID_GRAPH_OR_LIMIT", head);
  return result.data;
}

// History and commit check the same candidate, including its references and size.
export function boardUndoConflict(
  current: BoardDocument,
  head: number,
  target: number,
  inverse: BoardInverse,
  stamps: BoardStamps,
) {
  try {
    undoBoardChange(current, head, target, inverse, stamps);
  } catch (error) {
    if (error instanceof BoardConflict) return error;
    throw error;
  }
}

export function undoBoardChange(
  current: BoardDocument,
  head: number,
  target: number,
  inverse: BoardInverse,
  stamps: BoardStamps = emptyStamps,
) {
  const revision = head + 1;
  const before = inverse.before ?? [];
  function stale(field: string): never {
    throw new BoardConflict("STALE", head, field);
  }
  // Never undo an addition through a later content edit or a restored identity.
  function withoutAdded<T extends Node | Edge | Step>(items: T[], added: string[]) {
    for (const id of added) {
      const item = items.find((n) => n.id === id);
      if (!item || item.created !== target || edited(stamps, id) > target) stale(id);
      if ("position" in item && item.position.changed !== target) stale(id + ".position");
      if ("sizeChanged" in item && item.sizeChanged && item.sizeChanged > target)
        stale(id + ".size");
    }
    return items.filter((n) => !added.includes(n.id));
  }
  const nodes = withoutAdded(current.nodes, inverse.nodes);
  const edges = withoutAdded(current.edges, inverse.edges);
  const focusSteps = withoutAdded(current.focusSteps, inverse.steps);
  for (const { id, x, y, manual } of inverse.moves) {
    const i = nodes.findIndex((n) => n.id === id);
    const n = nodes[i];
    if (!n || n.position.changed !== target) stale(id + ".position");
    nodes[i] = { ...n, position: { x, y, manual, changed: revision } };
  }
  const restoring = new Set(removedIds(inverse));
  const live = new Map(
    [...current.nodes, ...current.edges, ...current.focusSteps].map((item) => [
      item.id,
      item.created,
    ]),
  );
  function checkReference(id: string) {
    if (!restoring.has(id) && (live.get(id) ?? Infinity) > target)
      throw new BoardConflict("DEPENDENT", head, id);
  }
  // Recover the original slots in ascending order, after taking out any reordered steps.
  const slots = before.filter((p) => "index" in p).sort((a, b) => a.index - b.index);
  for (const p of before) {
    const id = p.item.id;
    if (p.op === "resizeNode") {
      const i = nodes.findIndex((n) => n.id === id);
      const n = nodes[i];
      if (!n || n.sizeChanged !== target) stale(id + ".size");
      nodes[i] = { ...n, size: p.item.size, sizeChanged: revision };
      continue;
    }
    if (restoring.has(id)) {
      if (live.has(id)) stale(id);
    } else if (edited(stamps, id) !== target) stale(id + ".content");
    if (p.op === "editNode") {
      const i = nodes.findIndex((n) => n.id === id);
      const n = nodes[i];
      if (!n) stale(id);
      nodes[i] = { ...n, kind: p.item.kind, content: restoreContent(n.content, p.item.content) };
    } else if (p.op === "editEdge") {
      const i = edges.findIndex((e) => e.id === id);
      const e = edges[i];
      if (!e) stale(id);
      checkReference(p.item.from);
      checkReference(p.item.to);
      edges[i] = { ...p.item, content: restoreContent(e.content, p.item.content) };
    } else if (p.op === "editFocusStep") {
      const i = focusSteps.findIndex((s) => s.id === id);
      if (i < 0) stale(id);
      focusSteps.splice(i, 1);
    }
  }
  for (const p of slots) {
    if (p.op === "removeNode") {
      nodes.splice(p.index, 0, {
        ...p.item,
        created: revision,
        position: { ...p.item.position, changed: revision },
        ...(p.item.sizeChanged && { sizeChanged: revision }),
      });
    } else if (p.op === "removeEdge") {
      checkReference(p.item.from);
      checkReference(p.item.to);
      edges.splice(p.index, 0, { ...p.item, created: revision });
    } else {
      if (focusHead(current, stamps) > target) stale("focusSteps");
      checkReference(p.item.targetId);
      focusSteps.splice(
        p.index,
        0,
        p.op === "editFocusStep" ? p.item : { ...p.item, created: revision },
      );
    }
  }
  const document = { v: current.v, nodes, edges, focusSteps };
  checkDependencies(document, head);
  return validated(document, head);
}
