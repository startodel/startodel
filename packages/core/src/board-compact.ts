import { z } from "zod";
import { boardFitScale, boardShapes, boardExpandedFootprint } from "./board-geometry.ts";
import {
  BoardAgentBatch,
  BoardConflict,
  BoardDocument,
  boardCoordinateLimit,
  type BoardInverse,
  type BoardSize,
} from "./board.ts";

const aspects = { "16:9": [16, 9], "4:3": [4, 3], "9:16": [9, 16] } as const;
export const BoardCompact = z.strictObject({
  requestId: BoardAgentBatch.shape.requestId,
  baseRevision: BoardAgentBatch.shape.baseRevision,
  targetAspect: z.enum(["16:9", "4:3", "9:16"]),
});
export type BoardCompact = z.infer<typeof BoardCompact>;
export type BoardCompactResult = {
  status: "compacted" | "unchanged" | "obstacle_limited";
  moved: number;
  pinned: number;
  estimatedBounds: { before: BoardSize; after: BoardSize };
};

// Follow the presentation within the constraints of the graph. Repair links
// count towards distance, but a return trip isn't a prerequisite.
function readingOrder({ nodes, edges, focusSteps }: BoardDocument) {
  const links = edges.filter((e) => e.kind !== "repair");
  const outgoing = Map.groupBy(links, (e) => e.from);
  const focus = focusSteps.flatMap(({ targetId }) => {
    const link = edges.find((e) => e.id === targetId);
    return link ? [link.from, link.to] : [targetId];
  });
  const ids = [...new Set([...focus, ...nodes.map((n) => n.id)])];
  // At most 80 traversals of 160 edges. Mutually reachable cards form
  // a single component, in focus order with document order as the tie-break.
  const paths = new Map(
    ids.map((id) => {
      const seen = new Set([id]);
      for (const from of seen) for (const { to } of outgoing.get(from) ?? []) seen.add(to);
      return [id, seen];
    }),
  );
  const reaches = (a: string, b: string) => paths.get(a)!.has(b);
  const groups = Map.groupBy(ids, (a) => ids.find((b) => reaches(a, b) && reaches(b, a))!);
  const pending = new Set(groups.keys());
  const order: string[] = [];
  while (pending.size) {
    const roots = [...pending].filter((b) => ![...pending].some((a) => a !== b && reaches(a, b)));
    // Keep an uninterrupted sequence together before starting a side branch.
    const next = outgoing.get(order.at(-1) ?? "") ?? [];
    const root =
      roots.find((id) =>
        next.some((e) => e.kind === "sequence" && groups.get(id)!.includes(e.to)),
      ) ?? roots[0]!;
    order.push(...groups.get(root)!);
    pending.delete(root);
  }
  return order;
}

type Box = BoardSize & { id: string; x: number; y: number };
const gap = 32;
const card = { width: boardExpandedFootprint.width, height: 256 }; // Reserve wrapped height even on short titles.
const pitch = card.width + gap;
const rowGap = 48;
const row = card.height + rowGap;
const span = (b: Box) => Math.ceil((b.width + gap) / pitch);
const origin = (center: number, size: number) =>
  Math.max(
    -boardCoordinateLimit,
    Math.min(boardCoordinateLimit - size, Math.round(center - size / 2)),
  );

function bounds(boxes: Box[]) {
  if (!boxes.length) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

function blocked(a: Box, b: Box) {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

const distance = (a: Box, b: Box) =>
  Math.abs(a.x - b.x + (a.width - b.width) / 2) + Math.abs(a.y - b.y + (a.height - b.height) / 2);

// Keep the sequence in reading order. One bounded pass over pairs of
// equal-size branch slots shortens links without disturbing the spine.
function groupBranches(edges: BoardDocument["edges"], boxes: Box[], fixed: number) {
  const spine = new Set(edges.filter((e) => e.kind === "sequence").flatMap((e) => [e.from, e.to]));
  const placed = new Map(boxes.map((box) => [box.id, box]));
  const free = boxes.slice(fixed).filter((b) => b.width === card.width && !spine.has(b.id));
  const links = (id: string) =>
    edges.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : []));
  const costs = new Map(free.map((b) => [b.id, links(b.id)]));
  const delta = (a: string, b: string) =>
    costs.get(a)!.reduce((sum, id) => {
      if (id === b) return sum;
      const neighbour = placed.get(id)!;
      return sum + distance(placed.get(b)!, neighbour) - distance(placed.get(a)!, neighbour);
    }, 0);
  for (const { id: a } of free) {
    let best = 0;
    let swap = a;
    for (const { id: b } of free) {
      const cost = delta(a, b) + delta(b, a);
      if (cost < best) {
        best = cost;
        swap = b;
      }
    }
    const slot = placed.get(a)!;
    placed.set(a, placed.get(swap)!);
    placed.set(swap, slot);
  }
  const length = edges.reduce(
    (sum, e) => sum + distance(placed.get(e.from)!, placed.get(e.to)!),
    0,
  );
  return { placed, length };
}

// A heading occupies three consecutive cells. Skip blocked cells, never
// displacing or trying to separate two already overlapping Owner boxes.
function grid(
  columns: number,
  cells: number,
  cards: Box[],
  pins: Box[],
  old: ReturnType<typeof bounds>,
) {
  const rows = Math.ceil(cells / columns);
  const left = origin(old.x + old.width / 2, columns * pitch - gap);
  const top = origin(old.y + old.height / 2, rows * row - rowGap);
  const placed: Box[] = [];
  // Allow extra rows for skipped cells and wide headings. A crowded or
  // boundary-blocked grid can fail without forcing a move.
  for (let r = 0; r < rows + cards.length + 4; r++) {
    const y = top + r * row;
    if (y > boardCoordinateLimit) break;
    for (let c = 0; c < columns;) {
      const item = cards[placed.length]!;
      const width = span(item);
      if (c + width > columns) break;
      const x = left + (r % 2 ? columns - c - width : c) * pitch;
      const box = { ...item, x, y };
      if (pins.some((pin) => blocked(box, pin))) {
        c++;
        continue;
      }
      placed.push(box);
      if (placed.length === cards.length) {
        if (pins.length) return [...pins, ...placed];
        // Wide headings and partially filled rows may leave unused cells.
        const area = bounds(placed);
        const dx = origin(old.x + old.width / 2, area.width) - area.x;
        const dy = origin(old.y + old.height / 2, area.height) - area.y;
        for (const b of placed) {
          b.x += dx;
          b.y += dy;
        }
        return placed;
      }
      c += width;
    }
  }
}

export function compactBoard(current: BoardDocument, head: number, request: BoardCompact) {
  if (request.baseRevision !== head)
    throw new BoardConflict(request.baseRevision > head ? "FUTURE_BASE" : "STALE", head);
  const { nodes, edges } = current;
  const shapes = boardShapes(nodes, edges);
  const pins: Box[] = [];
  const automatic = new Map<string, Box>();
  const original = nodes.map(({ id, position, size }) => {
    const shape = shapes.get(id)!;
    const box = {
      id,
      x: position.x,
      y: position.y,
      ...(size ?? (shape.role === "heading" ? { ...card, width: shape.width } : card)),
    };
    if (position.manual || size) pins.push(box);
    else automatic.set(id, box);
    return box;
  });
  const cards = readingOrder(current).flatMap((id) => automatic.get(id) ?? []);
  const old = bounds(original);
  const [w, h] = aspects[request.targetAspect];
  // Keep collision reserves for placement and the receipt. A short card
  // can be much shorter than its reserve, so check Fit independently on
  // both reference screens, after the final branch swaps.
  const rooms = [720, 1080].map((short) => ({
    width: (short * w) / Math.min(w, h),
    height: (short * h) / Math.min(w, h),
  }));
  const scales = (placed: Map<string, Box>) => {
    const area = bounds(
      nodes.map(({ id }) => {
        const { x, y } = placed.get(id)!;
        const { width, height } = shapes.get(id)!;
        return { id, x, y, width, height };
      }),
    );
    return rooms.map((room) => boardFitScale(room, area));
  };
  const before = scales(new Map(original.map((b) => [b.id, b])));
  const extent = (b: BoardSize) => Math.max(b.width * h, b.height * w);
  const cells = cards.reduce((n, b) => n + span(b), pins.length);
  const candidates: { boxes: Box[]; area: BoardSize }[] = [];
  for (let columns = 1; cards.length && columns <= Math.min(80, cells); columns++) {
    const boxes = grid(columns, cells, cards, pins, old);
    if (!boxes) continue;
    const area = bounds(boxes);
    if (extent(area) < extent(old)) candidates.push({ boxes, area });
  }
  // Check the most compact grids first. If a grid would reduce Fit,
  // continue to the next one before concluding that there is no gain.
  candidates.sort((a, b) => extent(a.area) - extent(b.area));
  let winner: (ReturnType<typeof groupBranches> & { area: BoardSize }) | undefined;
  for (const { boxes, area } of candidates) {
    if (winner && extent(area) > extent(winner.area)) break;
    const layout = groupBranches(edges, boxes, pins.length);
    if (winner && layout.length >= winner.length) continue;
    const gains = scales(layout.placed).map((scale, i) => scale - before[i]!);
    // Never trade a loss on one screen for a gain on the other. Require
    // at least one percentage point, including at the zoom limits.
    if (Math.min(...gains) < 0 || Math.max(...gains) < 0.01) continue;
    winner = { area, ...layout };
  }

  const inverse: BoardInverse = { nodes: [], edges: [], steps: [], moves: [] };
  const moved = nodes.map((n) => {
    const next = winner?.placed.get(n.id);
    const { x, y, manual } = n.position;
    if (!next || (next.x === x && next.y === y)) return n;
    inverse.moves.push({ id: n.id, x, y, manual });
    return { ...n, position: { x: next.x, y: next.y, manual: false, changed: head + 1 } };
  });
  const size = ({ width, height }: BoardSize) => ({ width, height });
  const result: BoardCompactResult = {
    status: inverse.moves.length ? "compacted" : pins.length ? "obstacle_limited" : "unchanged",
    moved: inverse.moves.length,
    pinned: pins.length,
    estimatedBounds: { before: size(old), after: size(winner?.area ?? old) },
  };
  if (!result.moved) return { result, document: current, inverse };
  const document = BoardDocument.safeParse({ ...current, nodes: moved });
  if (!document.success) throw new BoardConflict("INVALID_GRAPH_OR_LIMIT", head);
  return { result, document: document.data, inverse };
}
