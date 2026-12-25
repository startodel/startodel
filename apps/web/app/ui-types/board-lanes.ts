import { attach, bottom, right, type Box } from "./board-ports.ts";
import type { BoardPoint } from "./board-scene.ts";

export function intersects(a: BoardPoint, b: BoardPoint, p: Box, pad: number) {
  return (
    Math.max(a.x, b.x) > p.x - pad &&
    Math.min(a.x, b.x) < right(p) + pad &&
    Math.max(a.y, b.y) > p.y - pad &&
    Math.min(a.y, b.y) < bottom(p) + pad
  );
}

export type Lane = {
  id: string;
  pair: string;
  bundled: boolean;
  a: Box;
  b: Box;
  points: BoardPoint[];
  hitWidth: number;
  levelSpan: number;
};

// A segment reserves just its run, not the rectangle containing the route.
type Run = { axis: number; lo: number; hi: number; pair: string };
const clearance = 16;
const padding = 5;
const band = (axis: number) => Math.floor(axis / 128);

// The arrays stay sorted during reservation. Parallel checks only inspect the
// clearance band, and a crossing is possible only inside the segment's span.
function firstAt(runs: Run[], lower: number, afterEqual = false) {
  let lo = 0,
    hi = runs.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const axis = runs[mid]!.axis;
    if (axis < lower || (afterEqual && axis === lower)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function insert(runs: Run[], run: Run) {
  // Preserve reservation order when several runs occupy the same axis.
  runs.splice(firstAt(runs, run.axis, true), 0, run);
}

// Index the paper extents once per scene. A long connector still probes just
// one band per leg, regardless of the distance between its endpoints.
function bands(boxes: readonly Box[], row: boolean) {
  const index = new Map<number, Box[]>();
  for (const box of boxes) {
    const from = band((row ? box.y : box.x) - padding);
    const to = band((row ? bottom(box) : right(box)) + padding);
    for (let n = from; n <= to; n++) {
      const bucket = index.get(n);
      if (bucket) bucket.push(box);
      else index.set(n, [box]);
    }
  }
  return index;
}

class Occupied {
  rows: Run[] = [];
  columns: Run[] = [];
  ports: Run[] = [];
  horizontal: Map<number, Box[]>;
  vertical: Map<number, Box[]>;

  constructor(boxes: readonly Box[]) {
    this.horizontal = bands(boxes, true);
    this.vertical = bands(boxes, false);
  }

  reserve({ pair, points }: Lane) {
    for (const p of [points[0]!, points.at(-1)!])
      insert(this.ports, { axis: p.y, lo: p.x, hi: p.x, pair });
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!,
        q = points[i]!;
      const row = p.y === q.y;
      const u = row ? p.x : p.y,
        v = row ? q.x : q.y;
      insert(row ? this.rows : this.columns, {
        axis: row ? p.y : p.x,
        lo: Math.min(u, v),
        hi: Math.max(u, v),
        pair,
      });
    }
  }

  // Preserve deliberate spacing inside an existing multi-link bundle, but
  // compare every path in the bundle against all other endpoint pairs.
  overlap(points: BoardPoint[], limit = Infinity, pair?: string) {
    let penalty = 0;
    for (const p of [points[0]!, points.at(-1)!]) {
      for (let i = firstAt(this.ports, p.y - clearance); i < this.ports.length; i++) {
        const port = this.ports[i]!;
        if (port.axis >= p.y + clearance) break;
        if (
          port.pair !== pair &&
          Math.abs(port.axis - p.y) < clearance &&
          Math.abs(port.lo - p.x) < clearance
        ) {
          penalty += 1000;
          if (penalty > limit) return penalty;
        }
      }
    }
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!,
        q = points[i]!;
      const row = p.y === q.y;
      const axis = row ? p.y : p.x,
        u = row ? p.x : p.y,
        v = row ? q.x : q.y;
      const lo = Math.min(u, v),
        hi = Math.max(u, v);
      const runs = row ? this.rows : this.columns;
      for (let j = firstAt(runs, axis - clearance); j < runs.length; j++) {
        const run = runs[j]!;
        if (run.axis >= axis + clearance) break;
        if (run.pair === pair) continue;
        const shared = Math.min(hi, run.hi) - Math.max(lo, run.lo);
        if (shared > 0) penalty += shared * (clearance - Math.abs(run.axis - axis));
        if (penalty > limit) return penalty;
      }
    }
    return penalty;
  }

  cost(points: BoardPoint[], limit = Infinity) {
    let total = (points.length - 2) * 24;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!,
        q = points[i]!;
      const row = p.y === q.y;
      const axis = row ? p.y : p.x,
        u = row ? p.x : p.y,
        v = row ? q.x : q.y;
      const lo = Math.min(u, v),
        hi = Math.max(u, v);
      total += hi - lo;
      if (total >= limit) return total;
      const runs = row ? this.columns : this.rows;
      for (let j = firstAt(runs, lo); j < runs.length; j++) {
        const run = runs[j]!;
        if (run.axis > hi) break;
        if (run.lo <= axis && run.hi >= axis) {
          total += 80;
          if (total >= limit) return total;
        }
      }
    }
    return total;
  }
}

function detour(edge: Lane, occupied: Occupied) {
  const { a, b } = edge;
  let best = edge.points;
  let overlap = occupied.overlap(best);
  let cost = occupied.cost(best);
  function consider(points: BoardPoint[]) {
    attach(points, a, b);
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!,
        q = points[i]!;
      if (Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 12) return;
      const local =
        p.y === q.y ? occupied.horizontal.get(band(p.y)) : occupied.vertical.get(band(p.x));
      if (!local) continue;
      for (const box of local) {
        if ((box === a && i === 1) || (box === b && i === points.length - 1)) continue;
        if (intersects(p, q, box, padding)) return;
      }
    }
    const shared = occupied.overlap(points, overlap);
    if (shared > overlap) return;
    const score = occupied.cost(points, shared === overlap ? cost : Infinity);
    if (shared === overlap && score >= cost) return;
    best = points;
    overlap = shared;
    cost = score;
  }

  // Try the two axes in a fixed order. Along each axis use facing ports
  // across a gap, and both outside gutters when the gap is occupied.
  for (const row of [true, false]) {
    const point = (u: number, v: number) => (row ? { x: u, y: v } : { x: v, y: u });
    const a0 = row ? a.x : a.y,
      a1 = row ? right(a) : bottom(a);
    const b0 = row ? b.x : b.y,
      b1 = row ? right(b) : bottom(b);
    const spanA = row ? bottom(a) - a.y : right(a) - a.x;
    const spanB = row ? bottom(b) - b.y : right(b) - b.x;
    const ca = (row ? a.y : a.x) + spanA / 2,
      cb = (row ? b.y : b.x) + spanB / 2;
    const low = Math.min(a1, b1),
      high = Math.max(a0, b0);
    const mid = (low + high) / 2;
    let gutters = [Math.min(a0, b0) - 20, Math.max(a1, b1) + 20];
    if (high - low >= 28) gutters.push(mid);
    if (high - low >= 72) gutters.push(mid - 22, mid + 22);
    const pitchA = Math.min(22, spanA * 0.16),
      pitchB = Math.min(22, spanB * 0.16);
    // A neighbour covering every port on a face cuts off all gutters
    // beyond it. Use the common part of the legs, even on curved cards.
    let left = -Infinity,
      rightmost = Infinity;
    const limit = (box: Box, near: number, far: number, c: number, pitch: number) => {
      const local = (row ? occupied.horizontal : occupied.vertical).get(band(c))!;
      for (const other of local) {
        if (other === box) continue;
        const start = row ? other.y : other.x,
          end = row ? bottom(other) : right(other);
        if (start - padding >= c - pitch * 2 || end + padding <= c + pitch * 2) continue;
        const lo = row ? other.x : other.y,
          hi = row ? right(other) : bottom(other);
        // A folder tab can project above its nominal top edge.
        if (hi <= near && (row || box.role !== "folder")) left = Math.max(left, hi + padding);
        if (lo >= far) rightmost = Math.min(rightmost, lo - padding);
      }
    };
    limit(a, a0, a1, ca, pitchA);
    limit(b, b0, b1, cb, pitchB);
    gutters = gutters.filter((lane) => lane >= left && lane <= rightmost);
    for (const slot of [0, 1, -1, 2, -2]) {
      const start = ca + slot * pitchA;
      const end = cb + (ca === cb ? slot : -slot) * pitchB;
      if (start === end && high - low >= 12)
        consider([point(a1 < b0 ? a1 : a0, start), point(a1 < b0 ? b0 : b1, end)]);
      if (Math.abs(start - end) < 12) continue;
      for (const lane of gutters) {
        consider([
          point(lane < a0 ? a0 : a1, start),
          point(lane, start),
          point(lane, end),
          point(lane < b0 ? b0 : b1, end),
        ]);
      }
    }
  }
  return best;
}

export function separateLanes(lanes: Lane[], boxes: readonly Box[]) {
  // Reserve existing pair bundles and straight connections first. Finish
  // reserving all clear paths before a detour can take one of their lanes.
  lanes.sort(
    (a, b) =>
      Number(b.bundled) - Number(a.bundled) ||
      a.points.length - b.points.length ||
      (a.id < b.id ? -1 : 1),
  );
  const occupied = new Occupied(boxes);
  const conflicts: Lane[] = [];
  for (const lane of lanes) {
    if (occupied.overlap(lane.points, 0, lane.pair)) conflicts.push(lane);
    else occupied.reserve(lane);
  }
  for (const lane of conflicts) {
    lane.points = detour(lane, occupied);
    occupied.reserve(lane);
  }
}
