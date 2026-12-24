import {
  boardCoordinateLimit,
  boardSizeLimits,
  BoardConflict,
  type BoardAgentBatch,
  type BoardDocument,
  type BoardSize,
} from "./board.ts";

// Reserve the widest workspace silhouette of each class, including the heading
// that an unconnected question becomes. A later branch may change a card's shape.
type Box = { x: number; y: number; width: number; span: number };
const gap = 64;
const column = 264 + gap;
const row = 156 + gap;

// Vertical pitch includes the clearance to the next card. A wrapped title can
// exceed the nominal 156px face (e.g. 26 wide Cyrillic letters reach 227px).
// Unmeasured cards reserve room for those lines without changing their style.
export const boardShortTitle = 16;
export function boardRowSpan(label: string, size?: BoardSize) {
  if (size) return size.height + gap;
  return label.length > boardShortTitle ? 256 + gap : row;
}

function place(
  boxes: Map<string, Box>,
  { width, span }: Pick<Box, "width" | "span">,
  anchor: Box | undefined,
  head: number,
) {
  const x = anchor?.x ?? 0;
  const y = anchor?.y ?? 0;
  function free(left: number, top: number) {
    if (Math.abs(left) > boardCoordinateLimit || Math.abs(top) > boardCoordinateLimit) return false;
    for (const box of boxes.values()) {
      if (box.y >= top + span || top >= box.y + box.span) continue;
      if (left < box.x + box.width + gap && box.x < left + width + gap) return false;
    }
    return true;
  }
  if (!anchor && free(x, y)) return { x, y };
  // Prefer a new row over a fifth column when a chain would leave the overview.
  const leftmost = Math.min(...Array.from(boxes.values(), (box) => box.x));
  if (anchor && x - leftmost >= 3 * column) {
    if (free(x - column, y)) return { x: x - column, y };
    if (free(x, y + anchor.span)) return { x, y: y + anchor.span };
  }
  // Search successive diamonds, preferring a continuation, then a branch.
  // At a world corner we may need to pass a whole stack of enlarged cards
  // before the first free row. A card can block several grid rows.
  const rowsPerCard = Math.ceil((boardSizeLimits.maxHeight + gap + span) / row);
  for (let distance = 1; distance <= boxes.size * rowsPerCard + 1; distance++) {
    for (let dy = 0; dy <= distance; dy++) {
      const dx = (distance - dy) * column;
      for (const top of [y + dy * row, y - dy * row]) {
        if (free(x + dx, top)) return { x: x + dx, y: top };
        if (free(x - dx, top)) return { x: x - dx, y: top };
      }
    }
  }
  throw new BoardConflict("INVALID_GRAPH_OR_LIMIT", head);
}

export function resolveBoardPlacement(
  current: BoardDocument,
  head: number,
  { baseRevision, ops }: BoardAgentBatch,
) {
  // A reconnection can leave a question unconnected, or link a new card to an
  // existing one. Account for the final silhouettes without moving the originals.
  const links = new Map<string, { from: string; to: string }>(
    current.edges.map(({ id, from, to }) => [id, { from, to }]),
  );
  const kinds = new Map<string, string>();
  const labels = new Map<string, string>();
  for (const op of ops) {
    if (op.op === "addEdge") links.set(op.id, op);
    if (op.op === "removeEdge") links.delete(op.id);
    if (op.op === "editEdge") {
      const edge = links.get(op.id);
      if (edge) links.set(op.id, { from: op.from ?? edge.from, to: op.to ?? edge.to });
    }
    if (op.op === "editNode") {
      if (op.kind) kinds.set(op.id, op.kind);
      if (op.content?.label) labels.set(op.id, op.content.label);
    }
  }
  const edges = [...links.values()];
  const connected = new Set<string>();
  for (const edge of edges) {
    connected.add(edge.from);
    connected.add(edge.to);
  }
  const width = (node: { kind: string; id: string }) =>
    (kinds.get(node.id) ?? node.kind) === "question" && !connected.has(node.id) ? 815 : 264;
  const boxes = new Map<string, Box>(
    current.nodes.map((node) => [
      node.id,
      {
        ...node.position,
        width: node.size?.width ?? width(node),
        span: boardRowSpan(labels.get(node.id) ?? node.content.label, node.size),
      },
    ]),
  );
  return ops.map((op) => {
    if (op.op === "removeNode") boxes.delete(op.id);
    if (op.op !== "addNode") return op;
    const { near, ...node } = op;
    // With no explicit hint, prefer a linked node already present at this point.
    // The normal ordered graph validation still checks every endpoint.
    const linked = edges.find(
      (edge) =>
        (edge.to === node.id && boxes.has(edge.from)) ||
        (edge.from === node.id && boxes.has(edge.to)),
    );
    const target = near ?? (linked?.to === node.id ? linked.from : linked?.to);
    const anchor = target ? boxes.get(target) : undefined;
    if (target && !anchor) throw new BoardConflict("MISSING_TARGET", head, target);
    if (target && (current.nodes.find((item) => item.id === target)?.created ?? 0) > baseRevision)
      throw new BoardConflict("STALE", head, target);
    const footprint = { width: width(node), span: boardRowSpan(node.content.label) };
    const position = place(boxes, footprint, anchor, head);
    boxes.set(node.id, { ...position, ...footprint });
    return { ...node, ...position };
  });
}
