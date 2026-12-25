import { boardVisibleContent, type BoardSize, type BoardVisibleContent } from "@startodel/core";
import { attach, right, bottom, pageOverhang, type Box } from "./board-ports.ts";
import { intersects, separateLanes, type Lane } from "./board-lanes.ts";
export {
  boardCardSize,
  boardExpandedFootprint,
  boardFootprint,
  boardShapes,
  type BoardShape,
} from "@startodel/core";

/** Display inputs only. A source stays with the caller, which owns the inspector. */
export type BoardPoint = { x: number; y: number };
export type BoardCameraRequest =
  | { targetId: string; bottom: number; left: number; right: number }
  | { restore?: BoardPoint & { zoom: number } };
export type BoardContent = BoardVisibleContent & {
  evidence: { kind: "instruction" | "observation" | "editorial" };
};
export type BoardItem = {
  id: string;
  position: BoardPoint;
  size?: BoardSize;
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
export function displayContent(content: BoardContent): BoardContent {
  return { ...boardVisibleContent(content), evidence: { kind: content.evidence.kind } };
}

export type BoardRoute = {
  readonly points: readonly Readonly<BoardPoint>[];
  readonly levelSpan: number;
  path: string;
  start: BoardPoint;
  end: BoardPoint;
  angle: number;
  hitWidth: number;
};

const length = (a: BoardPoint, b: BoardPoint) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
// Preserve the original same-row span used for outcome captions. Projecting a
// port onto a sloping face can change its y even on perfectly aligned cards.
function levelSpan(points: BoardPoint[]) {
  const a = points[0]!,
    b = points.at(-1)!;
  return a.y === b.y ? Math.abs(b.x - a.x) : 0;
}
const cornerFraction = (distance: number) => Math.min(0.48, 16 / distance);
function roundedPath(points: BoardRoute["points"], end: BoardPoint) {
  const xy = (p: BoardPoint) => p.x + " " + p.y;
  function trim(a: BoardPoint, b: BoardPoint) {
    const t = cornerFraction(length(a, b));
    return xy({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
  }
  let path = "M" + xy(points[0]!);
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    path += " L" + trim(p, points[i - 1]!) + " Q" + xy(p) + " " + trim(p, points[i + 1]!);
  }
  return path + " L" + xy(end);
}

// Only trim the paint. The canonical path still owns picking, captions and Fit.
// Keep the last bend identical even when a drag leaves no room for a head.
export function parallelArrow({ points, end }: BoardRoute, target?: Box) {
  const prev = points.at(-2)!;
  const outward = { x: Math.sign(prev.x - end.x), y: Math.sign(prev.y - end.y) };
  const back = (d: number) => ({ x: end.x + outward.x * d, y: end.y + outward.y * d });
  const run = length(prev, end);
  const straight = points.length > 2 ? run - run * cornerFraction(run) : run;
  const cover = target?.role === "pages" ? pageOverhang(target, end, outward) : 0;
  // On a single run leave the source circle uncovered.
  const room = straight - cover - (points.length === 2 ? 4.5 : 0);
  const depth = room < 6 ? 0 : Math.min(12, room);
  return {
    tip: back(cover),
    depth,
    path: roundedPath(points, back(Math.min(straight, cover + depth))),
  };
}

function rounded(points: BoardPoint[], hitWidth = 24, span = levelSpan(points)): BoardRoute {
  // A collapsed bend during drag has no tangent. Retain only real turns.
  points = points.filter((point, i) => !i || length(points[i - 1]!, point) > 0);
  points = points.filter((point, i) => {
    const prev = points[i - 1],
      next = points[i + 1];
    return (
      !prev ||
      !next ||
      !((prev.x === point.x && point.x === next.x) || (prev.y === point.y && point.y === next.y))
    );
  });
  const start = points[0]!,
    end = points.at(-1)!,
    prev = points.at(-2)!;
  return {
    points: Object.freeze(points.map((point) => Object.freeze(point))),
    levelSpan: span,
    hitWidth,
    path: roundedPath(points, end),
    start,
    end,
    angle: (Math.atan2(end.y - prev.y, end.x - prev.x) * 180) / Math.PI,
  };
}

/**
 * Prefer facing ports. A blocked run can leave by either side and return on a
 * clear lane. Only the best local detour is used, never a change to node positions.
 */
function routePoints(
  a: Box,
  b: Box,
  boxes: readonly Box[],
  radius: number,
  branch = false,
  horizontalPorts?: ReadonlySet<Box>,
) {
  const gutter = 16 + radius,
    outside = 20 + radius;
  const ax = (a.x + right(a)) / 2,
    ay = (a.y + bottom(a)) / 2,
    bx = (b.x + right(b)) / 2,
    by = (b.y + bottom(b)) / 2;
  // During drag the two centres can coincide. Keep a visible turn outside
  // both papers instead of drawing a line out and back on itself.
  if (ax === bx && ay === by) {
    const x = Math.max(right(a), right(b)) + outside;
    const y = Math.min(a.y, b.y) - outside;
    return [
      { x: right(a), y: ay },
      { x, y: ay },
      { x, y },
      { x: bx, y },
      { x: bx, y: b.y },
    ];
  }
  const sideA = (x: number) => (x < ax ? a.x : right(a));
  const sideB = (x: number) => (x < bx ? b.x : right(b));
  const inputX = branch && b.width && ax !== bx ? bx + Math.sign(ax - bx) * b.width * 0.32 : bx;
  let best: BoardPoint[] = [];
  let score = Infinity;
  function consider(path: BoardPoint[]) {
    const points = path.filter((p, i) => !i || length(path[i - 1]!, p) > 0);
    if (points.length < 2) return;
    // A branch rejoining the main path should avoid its incoming side port.
    let cost = 0;
    // Keep a repair loop clear of the row it leaves and rejoins.
    if (horizontalPorts && ay !== by) {
      if (horizontalPorts.has(a) && points[0]!.y === ay) cost += 220;
      if (horizontalPorts.has(b) && points.at(-1)!.y === by) cost += 220;
    }
    if (branch && ay !== by) {
      if (points.at(-1)!.y === by) cost += 160;
      if (points[0]!.x === ax) cost += 120;
    }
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
    if (ay === by) return; // A same-row U-turn would retrace itself.
    const start = sideA(x),
      end = sideB(x);
    if (Math.abs(x - ax) < ax - a.x + 8 || Math.abs(x - bx) < bx - b.x + 8) return;
    consider([
      { x: start, y: ay },
      { x, y: ay },
      { x, y: by },
      { x: end, y: by },
    ]);
  }
  function vertical(y: number) {
    if (ax === inputX) return;
    const start = y < ay ? a.y : bottom(a),
      end = y < by ? b.y : bottom(b);
    if ((y > a.y - 8 && y < bottom(a) + 8) || (y > b.y - 8 && y < bottom(b) + 8)) return;
    consider([
      { x: ax, y: start },
      { x: ax, y },
      { x: inputX, y },
      { x: inputX, y: end },
    ]);
  }
  if (Math.abs(ax - bx) > ax - a.x + bx - b.x && ay === by)
    consider([
      { x: sideA(bx), y: ay },
      { x: sideB(ax), y: by },
    ]);
  else if ((bottom(a) < b.y || bottom(b) < a.y) && ax === bx)
    consider([
      { x: ax, y: ay < by ? bottom(a) : a.y },
      { x: bx, y: ay < by ? b.y : bottom(b) },
    ]);
  else {
    const x = ax < bx ? (right(a) + b.x) / 2 : (right(b) + a.x) / 2;
    const y = ay < by ? (bottom(a) + b.y) / 2 : (bottom(b) + a.y) / 2;
    horizontal(x);
    vertical(y);
    // When the source already has a vertical incoming connection, a return
    // can use the gutter between the two columns before approaching the target.
    if (
      branch &&
      Math.abs(x - ax) > ax - a.x + 8 &&
      Math.abs(x - bx) > bx - b.x + 8 &&
      (bottom(a) + 16 < b.y || bottom(b) + 16 < a.y)
    )
      consider([
        { x: sideA(bx), y: ay },
        { x, y: ay },
        { x, y },
        { x: inputX, y },
        { x: inputX, y: by < ay ? bottom(b) : b.y },
      ]);
  }
  // For a diagonal connection, a single elbow can reach the side of
  // a symbol while keeping the route clear of the caption below it.
  if (
    a.width &&
    b.width &&
    (ax < b.x - 8 || ax > right(b) + 8) &&
    (by < a.y - 8 || by > bottom(a) + 8)
  )
    consider([
      { x: ax, y: ay < by ? bottom(a) : a.y },
      { x: ax, y: by },
      { x: sideB(ax), y: by },
    ]);
  if (
    a.width &&
    b.width &&
    (inputX < a.x - 8 || inputX > right(a) + 8) &&
    (ay < b.y - 8 || ay > bottom(b) + 8)
  )
    consider([
      { x: sideA(bx), y: ay },
      { x: inputX, y: ay },
      { x: inputX, y: by < ay ? bottom(b) : b.y },
    ]);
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
            { x: sideA(x), y: ay },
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
            { x: sideB(x), y: by },
          ]);
        }
      }
    }
  }
  if (score >= 1_000_000) {
    // Inside a dense grid neither endpoint may have a clear run to the
    // perimeter. Join two local gutters, or pass a slightly taller pin.
    for (const y of [
      a.y - 2 * gutter,
      b.y - 2 * gutter,
      bottom(a) + 2 * gutter,
      bottom(b) + 2 * gutter,
    ])
      vertical(y);
    for (const x of [a.x - gutter, right(a) + gutter])
      for (const y of [b.y - gutter, bottom(b) + gutter])
        consider([
          { x: sideA(x), y: ay },
          { x, y: ay },
          { x, y },
          { x: bx, y },
          { x: bx, y: y < by ? b.y : bottom(b) },
        ]);
    for (const y of [a.y - gutter, bottom(a) + gutter])
      for (const x of [b.x - gutter, right(b) + gutter])
        consider([
          { x: ax, y: y < ay ? a.y : bottom(a) },
          { x: ax, y },
          { x, y },
          { x, y: by },
          { x: sideB(x), y: by },
        ]);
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

export function boardRoute(a: Box, b: Box, boxes: readonly Box[]): BoardRoute {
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
  links: readonly (Pick<BoardLink, "id" | "from" | "to"> & Partial<Pick<BoardLink, "kind">>)[],
  positions: ReadonlyMap<string, Box>,
  previous?: ReadonlyMap<string, BoardRoute>,
) {
  const lanes: Lane[] = [];
  const boxes = [...positions.values()];
  const horizontalPorts = new Set<Box>();
  for (const link of links) {
    const a = positions.get(link.from),
      b = positions.get(link.to);
    if (link.kind === "sequence" && a?.width && b?.width && a.y + bottom(a) === b.y + bottom(b)) {
      horizontalPorts.add(a);
      horizontalPorts.add(b);
    }
  }
  const pairs = Map.groupBy(links, (e) => JSON.stringify([e.from, e.to].sort()));
  for (const group of pairs.values()) {
    // Only IDs within this pair determine lane order, including return paths.
    group.sort((a, b) => (a.id < b.id ? -1 : 1));
    const first = group[0]!;
    const a = positions.get(first.from),
      b = positions.get(first.to);
    if (!a || !b) continue;
    function plan(id: string, start: Box, end: Box, points: BoardPoint[], hitWidth = 24) {
      lanes.push({
        id,
        pair: first.id,
        bundled: group.length > 1,
        a: start,
        b: end,
        levelSpan: levelSpan(points),
        points: attach(points, start, end),
        hitWidth,
      });
    }
    if (group.length === 1) {
      const branch =
        !!b.width &&
        first.kind === "conditional" &&
        links.some((e) => e.to === first.to && e.kind === "sequence");
      plan(
        first.id,
        a,
        b,
        routePoints(a, b, boxes, 0, branch, first.kind === "repair" ? horizontalPorts : undefined),
      );
      continue;
    }
    const gaps = group.length - 1;
    const span = Math.min(
      72,
      (right(a) - a.x) * (2 / 3),
      (right(b) - b.x) * (2 / 3),
      (bottom(a) - a.y) * (2 / 3),
      (bottom(b) - b.y) * (2 / 3),
    );
    const spacing = Math.min(30, span / gaps);
    const points = routePoints(a, b, boxes, (spacing * gaps) / 2);
    // In a narrow gap, compress only the bends. Leave room for the arrow at each end.
    const start = points[0]!,
      turn = points[1]!;
    const room = Math.min(length(start, turn), length(points.at(-2)!, points.at(-1)!));
    const bend =
      points.length === 2 ? spacing : Math.max(0, Math.min(spacing, (2 * (room - 6)) / gaps));
    group.forEach((edge, i) => {
      const slot = i - gaps / 2;
      const row = lane(
        points,
        slot * (start.x === turn.x ? spacing : bend),
        slot * (start.y === turn.y ? spacing : bend),
      );
      const hitWidth = Math.max(1, Math.min(24, bend));
      if (edge.from === first.from) plan(edge.id, a, b, row, hitWidth);
      else plan(edge.id, b, a, row.reverse(), hitWidth);
    });
  }
  separateLanes(lanes, boxes);
  // Reuse only after rerouting against all current obstacles and reservations.
  // A live drag then patches the changed SVGs without invalidating every edge.
  const routes = new Map<string, BoardRoute>();
  for (const { id, points, hitWidth, levelSpan } of lanes) {
    const old = previous?.get(id);
    const same =
      old &&
      old.hitWidth === hitWidth &&
      old.levelSpan === levelSpan &&
      old.points.length === points.length &&
      points.every((p, i) => p.x === old.points[i]!.x && p.y === old.points[i]!.y);
    routes.set(id, same ? old : rounded(points, hitWidth, levelSpan));
  }
  return routes;
}

// Rounded corners never leave the envelope of their orthogonal waypoints.
// Include outside turns in both explicit Fit and the Lesson miniature.
export function boardBounds(boxes: readonly Box[], routes: Iterable<BoardRoute>) {
  let x = Math.min(...boxes.map((p) => p.x)),
    y = Math.min(...boxes.map((p) => p.y));
  let maxX = Math.max(...boxes.map(right)),
    maxY = Math.max(...boxes.map(bottom));
  for (const { points } of routes)
    for (const p of points) {
      x = Math.min(x, p.x);
      y = Math.min(y, p.y);
      maxX = Math.max(maxX, p.x);
      maxY = Math.max(maxY, p.y);
    }
  return { x, y, width: maxX - x, height: maxY - y };
}
