/** Display inputs only. A source stays with the caller, which owns the inspector. */
export type BoardPoint = { x: number; y: number };
export type BoardContent = {
  label: string;
  explanation: string;
  evidence: { kind: "instruction" | "observation" | "editorial" };
};
export type BoardItem = {
  id: string;
  position: BoardPoint;
  content: BoardContent;
  kind: "question" | "step" | "decision" | "source" | "finding" | "outcome" | "note";
};
export type BoardLink = {
  id: string;
  from: string;
  to: string;
  content: BoardContent;
  kind: "sequence" | "conditional" | "parallel" | "repair";
};
/** Explicit allowlist for Vue Flow data, including when the caller supplies a richer object. */
export function displayContent({ label, explanation, evidence }: BoardContent): BoardContent {
  return { label, explanation, evidence: { kind: evidence.kind } };
}

export const boardFootprint = { width: 228, height: 108 } as const;
export type BoardRoute = {
  path: string;
  start: BoardPoint;
  end: BoardPoint;
  angle: number;
  hitWidth: number;
};

const { width, height } = boardFootprint;
const right = (p: BoardPoint) => p.x + width;
const bottom = (p: BoardPoint) => p.y + height;
const length = (a: BoardPoint, b: BoardPoint) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
function intersects(a: BoardPoint, b: BoardPoint, p: BoardPoint, pad: number) {
  return (
    Math.max(a.x, b.x) > p.x - pad &&
    Math.min(a.x, b.x) < right(p) + pad &&
    Math.max(a.y, b.y) > p.y - pad &&
    Math.min(a.y, b.y) < bottom(p) + pad
  );
}
function rounded(points: BoardPoint[], hitWidth = 24): BoardRoute {
  const start = points[0]!,
    end = points.at(-1)!,
    prev = points.at(-2)!;
  const xy = (p: BoardPoint) => p.x + " " + p.y;
  function trim(a: BoardPoint, b: BoardPoint) {
    const t = Math.min(0.48, 16 / length(a, b));
    return xy({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  }
  let path = "M" + xy(start);
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    path += " L" + trim(p, points[i - 1]!) + " Q" + xy(p) + " " + trim(p, points[i + 1]!);
  }
  return {
    hitWidth,
    path: path + " L" + xy(end),
    start,
    end,
    angle: (Math.atan2(end.y - prev.y, end.x - prev.x) * 180) / Math.PI,
  };
}

/**
 * Prefer facing ports. A blocked run can leave by either side and return on a
 * clear lane. Only the best local detour is used, never a change to node positions.
 */
function routePoints(a: BoardPoint, b: BoardPoint, boxes: readonly BoardPoint[], radius: number) {
  const gutter = 16 + radius,
    outside = 20 + radius;
  const ax = a.x + width / 2,
    ay = a.y + height / 2,
    bx = b.x + width / 2,
    by = b.y + height / 2;
  let best: BoardPoint[] = [];
  let score = Infinity;
  function consider(path: BoardPoint[]) {
    const points = path.filter((p, i) => !i || length(path[i - 1]!, p) > 0);
    if (points.length < 2) return;
    let cost = 0;
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!,
        q = points[i]!;
      cost += length(p, q);
      if (i > 1) cost += 24;
      if (cost >= score) return;
      for (const box of boxes) {
        if ((box === a && i === 1) || (box === b && i === points.length - 1)) continue;
        if (intersects(p, q, box, box === a || box === b ? 5 : 5 + radius)) cost += 1_000_000;
        if (cost >= score) return;
      }
    }
    best = points;
    score = cost;
  }
  function horizontal(x: number) {
    const start = x < ax ? a.x : right(a),
      end = x < bx ? b.x : right(b);
    if (Math.abs(x - ax) < width / 2 + 8 || Math.abs(x - bx) < width / 2 + 8) return;
    consider([
      { x: start, y: ay },
      { x, y: ay },
      { x, y: by },
      { x: end, y: by },
    ]);
  }
  function vertical(y: number) {
    const start = y < ay ? a.y : bottom(a),
      end = y < by ? b.y : bottom(b);
    if (Math.abs(y - ay) < height / 2 + 8 || Math.abs(y - by) < height / 2 + 8) return;
    consider([
      { x: ax, y: start },
      { x: ax, y },
      { x: bx, y },
      { x: bx, y: end },
    ]);
  }
  if (Math.abs(ax - bx) > width && ay === by)
    consider([
      { x: ax < bx ? right(a) : a.x, y: ay },
      { x: ax < bx ? b.x : right(b), y: by },
    ]);
  else if (Math.abs(ay - by) > height && ax === bx)
    consider([
      { x: ax, y: ay < by ? bottom(a) : a.y },
      { x: bx, y: ay < by ? b.y : bottom(b) },
    ]);
  else {
    horizontal((ax + bx) / 2);
    vertical((ay + by) / 2);
  }
  if (score >= 1_000_000) {
    // A shifted neighbour can use part of the centre lane. Try the gutters on
    // both rectangles before the outside of the group.
    if (ax !== bx)
      for (const y of [a.y - gutter, b.y - gutter, bottom(a) + gutter, bottom(b) + gutter])
        vertical(y);
    if (ay !== by)
      for (const x of [a.x - gutter, b.x - gutter, right(a) + gutter, right(b) + gutter])
        horizontal(x);
  }
  if (score >= 1_000_000) {
    const all = [a, b, ...boxes];
    if (ax !== bx) {
      vertical(Math.min(...all.map((p) => p.y)) - outside);
      vertical(Math.max(...all.map(bottom)) + outside);
    }
    if (ay !== by) {
      horizontal(Math.min(...all.map((p) => p.x)) - outside);
      horizontal(Math.max(...all.map(right)) + outside);
    }
    // Endpoints on opposite corners of a grid can both be boxed in along
    // the same axis. Enter the target on a perpendicular side in that case.
    if (score >= 1_000_000) {
      for (const x of [
        Math.min(...all.map((p) => p.x)) - outside,
        Math.max(...all.map(right)) + outside,
      ]) {
        for (const y of [
          Math.min(...all.map((p) => p.y)) - outside,
          Math.max(...all.map(bottom)) + outside,
        ]) {
          consider([
            { x: x < ax ? a.x : right(a), y: ay },
            { x, y: ay },
            { x, y },
            { x: bx, y },
            { x: bx, y: y < by ? b.y : bottom(b) },
          ]);
          consider([
            { x: ax, y: y < ay ? a.y : bottom(a) },
            { x: ax, y },
            { x, y },
            { x, y: by },
            { x: x < bx ? b.x : right(b), y: by },
          ]);
        }
      }
    }
  }
  return best.length
    ? best
    : [
        { x: right(a), y: ay },
        { x: right(a) + outside, y: ay },
        { x: right(a) + outside, y: a.y - outside },
        { x: bx, y: a.y - outside },
        { x: bx, y: b.y },
      ];
}

export function boardRoute(a: BoardPoint, b: BoardPoint, boxes: readonly BoardPoint[]): BoardRoute {
  return rounded(routePoints(a, b, boxes, 0));
}

/** Offset each orthogonal run along its normal. At a bend use both adjoining normals. */
function lane(points: BoardPoint[], dx: number, dy: number) {
  return points.map((p, i) => {
    const prev = points[i - 1] ?? p,
      next = points[i + 1] ?? p;
    return {
      x: p.x + dx * Math.sign(prev.y - next.y),
      y: p.y + dy * Math.sign(next.x - prev.x),
    };
  });
}

export function boardRoutes(
  links: readonly Pick<BoardLink, "id" | "from" | "to">[],
  positions: ReadonlyMap<string, BoardPoint>,
) {
  const routes = new Map<string, BoardRoute>();
  const boxes = [...positions.values()];
  const pairs = Map.groupBy(links, (e) => JSON.stringify([e.from, e.to].sort()));
  for (const group of pairs.values()) {
    // Only IDs within this pair determine lane order, including return paths.
    group.sort((a, b) => (a.id < b.id ? -1 : 1));
    const first = group[0]!;
    const a = positions.get(first.from),
      b = positions.get(first.to);
    if (!a || !b) continue;
    if (group.length === 1) {
      routes.set(first.id, boardRoute(a, b, boxes));
      continue;
    }
    const gaps = group.length - 1;
    const spacing = Math.min(30, 72 / gaps);
    const points = routePoints(a, b, boxes, (spacing * gaps) / 2);
    // In a narrow gap, compress only the bends. Leave room for the arrow at each end.
    const start = points[0]!,
      turn = points[1]!;
    const room = Math.min(length(start, turn), length(points.at(-2)!, points.at(-1)!));
    const bend = points.length === 2 ? spacing : Math.min(spacing, (2 * (room - 6)) / gaps);
    group.forEach((edge, i) => {
      const slot = i - gaps / 2;
      const row = lane(
        points,
        slot * (start.x === turn.x ? spacing : bend),
        slot * (start.y === turn.y ? spacing : bend),
      );
      if (edge.from !== first.from) row.reverse();
      routes.set(edge.id, rounded(row, Math.min(24, bend)));
    });
  }
  return routes;
}
