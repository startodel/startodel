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
class Occupied {
  rows: Run[] = [];
  columns: Run[] = [];
  ports: { point: BoardPoint; pair: string }[] = [];

  reserve({ pair, points }: Lane) {
    this.ports.push({ point: points[0]!, pair }, { point: points.at(-1)!, pair });
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!,
        q = points[i]!;
      const row = p.y === q.y;
      const u = row ? p.x : p.y,
        v = row ? q.x : q.y;
      (row ? this.rows : this.columns).push({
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
      for (const { point, pair: owner } of this.ports) {
        if (pair === owner) continue;
        if (Math.abs(point.x - p.x) < clearance && Math.abs(point.y - p.y) < clearance)
          penalty += 1000;
        if (penalty > limit) return penalty;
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
      for (const run of row ? this.rows : this.columns) {
        const gap = Math.abs(run.axis - axis);
        if (gap >= clearance || run.pair === pair) continue;
        const shared = Math.min(hi, run.hi) - Math.max(lo, run.lo);
        if (shared > 0) penalty += shared * (clearance - gap);
        if (penalty > limit) return penalty;
      }
    }
    return penalty;
  }

  cost(points: BoardPoint[]) {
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
      for (const run of row ? this.columns : this.rows)
        if (run.axis >= lo && run.axis <= hi && run.lo <= axis && run.hi >= axis) total += 80;
    }
    return total;
  }
}

function detour(edge: Lane, boxes: readonly Box[], occupied: Occupied) {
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
      for (const box of boxes) {
        if ((box === a && i === 1) || (box === b && i === points.length - 1)) continue;
        if (intersects(p, q, box, 5)) return;
      }
    }
    const shared = occupied.overlap(points, overlap);
    if (shared > overlap) return;
    const score = occupied.cost(points);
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
    const gutters = [Math.min(a0, b0) - 20, Math.max(a1, b1) + 20];
    if (high - low >= 28) gutters.push(mid);
    if (high - low >= 72) gutters.push(mid - 22, mid + 22);
    for (const slot of [0, 1, -1, 2, -2]) {
      const start = ca + slot * Math.min(22, spanA * 0.16);
      const end = cb + (ca === cb ? slot : -slot) * Math.min(22, spanB * 0.16);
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
  const occupied = new Occupied();
  const conflicts: Lane[] = [];
  for (const lane of lanes) {
    if (occupied.overlap(lane.points, 0, lane.pair)) conflicts.push(lane);
    else occupied.reserve(lane);
  }
  for (const lane of conflicts) {
    lane.points = detour(lane, boxes, occupied);
    occupied.reserve(lane);
  }
}
