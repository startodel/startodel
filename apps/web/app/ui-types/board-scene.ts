import { boardShortTitle, type BoardSize } from "@startodel/core";
/** Display inputs only. A source stays with the caller, which owns the inspector. */
export type BoardPoint = { x: number; y: number };
export type BoardCameraRequest =
  | { targetId: string; bottom: number; left: number; right: number }
  | { restore?: BoardPoint & { zoom: number } };
export type BoardContent = {
  label: string;
  explanation: string;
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
export function displayContent({ label, explanation, evidence }: BoardContent): BoardContent {
  return { label, explanation, evidence: { kind: evidence.kind } };
}

export const boardExpandedFootprint = { width: 264, height: 156 } as const;
export const boardFootprint = { width: 228, height: 108 } as const;
export type BoardRoute = {
  path: string;
  start: BoardPoint;
  end: BoardPoint;
  angle: number;
  hitWidth: number;
};

type Box = BoardPoint & { width?: number; height?: number };
const right = (p: Box) => p.x + (p.width ?? boardFootprint.width);
const bottom = (p: Box) => p.y + (p.height ?? boardFootprint.height);
const length = (a: BoardPoint, b: BoardPoint) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
function intersects(a: BoardPoint, b: BoardPoint, p: Box, pad: number) {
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
) {
  const routes = new Map<string, BoardRoute>();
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
    if (group.length === 1) {
      const branch =
        !!b.width &&
        first.kind === "conditional" &&
        links.some((e) => e.to === first.to && e.kind === "sequence");
      routes.set(
        first.id,
        rounded(
          routePoints(
            a,
            b,
            boxes,
            0,
            branch,
            first.kind === "repair" ? horizontalPorts : undefined,
          ),
        ),
      );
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

// Keep short captions at their original size. For prose or a longer title, use
// the full space already reserved by resolveBoardPlacement. Heights are minima:
// the browser wraps the actual glyphs, including long unbroken words.
export function boardCardSize({ label, explanation }: Pick<BoardContent, "label" | "explanation">) {
  if (label.length > boardShortTitle || explanation.split(/\r?\n/, 1)[0]!.length > 26)
    return { ...boardExpandedFootprint, expanded: true };
}

// Only native kinds and saved connections determine the silhouette.
export function boardShapes(nodes: readonly BoardItem[], edges: readonly BoardLink[]) {
  const sources = new Map(nodes.map((n) => [n.id, n.kind]));
  const incoming = Map.groupBy(edges, (e) => e.to);
  const outgoing = Map.groupBy(edges, (e) => e.from);
  function shape(item: BoardItem): BoardShape {
    const into = incoming.get(item.id) ?? [];
    const out = outgoing.get(item.id) ?? [];
    switch (item.kind) {
      case "question":
        return !into.length && !out.length
          ? { role: "heading", width: 815, height: 96 }
          : { role: "goal", width: 250, height: 124 };
      case "source":
        return { role: "folder", width: 244, height: 126 };
      case "finding":
        return { role: "pages", width: 249, height: 128 };
      case "step":
        if (into.some((e) => e.kind === "repair"))
          return { role: "review", width: 220, height: 132 };
        if (out.some((e) => sources.get(e.to) === "decision"))
          return { role: "assessment", width: 210, height: 132 };
        if (into.some((e) => sources.get(e.from) === "finding"))
          return { role: "list", width: 224, height: 132 };
        return { role: "plan", width: 256, height: 130 };
      case "decision":
        return { role: item.kind, width: 206, height: 132 };
      case "outcome":
        return { role: item.kind, width: 214, height: 116 };
      case "note": {
        if (into.some((e) => e.kind === "repair"))
          return { role: "repair", width: 246, height: 102 };
        const branch = into.find((e) => e.kind === "conditional" || e.kind === "parallel");
        if (branch) {
          const returning = out.some((e) => e.kind === "conditional");
          return {
            role: branch.kind,
            caption: branch.content.label,
            returning,
            width: branch.kind === "parallel" ? 260 : returning ? 258 : 238,
            height: 116,
          };
        }
        if (into.length) return { role: "example", width: 264, height: 156 };
        return { role: "note", ...boardFootprint };
      }
    }
  }
  return new Map(
    nodes.map((n) => {
      const result = shape(n);
      // A manual footprint stays fixed as connections and content evolve.
      if (n.size) Object.assign(result, n.size, { manual: true });
      else if (result.role !== "heading") Object.assign(result, boardCardSize(n.content));
      return [n.id, result];
    }),
  );
}
export type BoardShape = {
  role: string;
  width: number;
  height: number;
  manual?: boolean;
  expanded?: boolean;
  caption?: string;
  returning?: boolean;
};
