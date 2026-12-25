import { bottom, right, type Box } from "./board-ports.ts";
import type { BoardLink, BoardRoute } from "./board-scene.ts";

type Copy = { lines: string[]; width: number; height: number };
export type BoardCaption = Copy & { x: number; y: number };

// One cache per canvas and font load. Measure before zoom, never from a
// transformed SVG. Keep both alternatives intact, even for joined emoji.
export function captionMetrics(width: (text: string) => number) {
  const cache = new Map<string, Copy[]>();
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  function size(lines: string[]) {
    return {
      lines,
      width: Math.ceil(Math.max(...lines.map(width))) + 16,
      height: 8 + lines.length * 18,
    };
  }
  return (text: string) => {
    const known = cache.get(text);
    if (known) return known;
    const forms = [size([text])];
    const breaks = Array.from(text.matchAll(/\s+/gu), (m) => m.index + m[0].length);
    if (!breaks.length) {
      const parts = [...graphemes.segment(text)];
      if (parts.length > 1) breaks.push(parts[Math.floor(parts.length / 2)]!.index);
    }
    // Prefer a word boundary near the middle. Retain its whitespace so
    // concatenating the rendered lines still gives the original label.
    const split = breaks.sort(
      (a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2),
    )[0];
    if (split && split < text.length) forms.push(size([text.slice(0, split), text.slice(split)]));
    if (cache.size >= 320) cache.clear();
    cache.set(text, forms);
    return forms;
  };
}

type Obstacle = { left: number; top: number; right: number; bottom: number };
type Run = { horizontal: boolean; start: number; end: number; axis: number };

// Project obstacles onto a run. The sorted gaps give the closest free position
// to its centre in one sweep, even when a crossing splits the available space.
function place(
  run: Run,
  copy: Copy,
  side: number,
  obstacles: Obstacle[],
): BoardCaption | undefined {
  const { horizontal, start, end, axis } = run;
  const length = horizontal ? copy.width : copy.height;
  const depth = horizontal ? copy.height : copy.width;
  if (end - start < length) return;
  const near = axis + (side > 0 ? 14 : -14 - depth);
  const ideal = (start + end - length) / 2;
  let cursor = start;
  let best: number | undefined;
  for (const box of obstacles) {
    const lo = horizontal ? box.left : box.top;
    if (lo >= end) break;
    if (
      near >= (horizontal ? box.bottom : box.right) ||
      near + depth <= (horizontal ? box.top : box.left)
    )
      continue;
    const hi = horizontal ? box.right : box.bottom;
    if (hi <= cursor) continue;
    if (lo >= cursor + length) {
      if (lo >= ideal + length) break;
      best = lo - length;
    }
    cursor = hi;
    if (cursor + length > end) break;
  }
  if (cursor + length <= end) {
    const after = Math.max(cursor, ideal);
    if (best === undefined || after - ideal < ideal - best) best = after;
  }
  if (best === undefined) return;
  return { ...copy, x: horizontal ? best : near, y: horizontal ? near : best };
}

function locate(route: BoardRoute, forms: Copy[], rows: Obstacle[], columns: Obstacle[]) {
  const runs: Run[] = [];
  for (let i = 1; i < route.points.length; i++) {
    const p = route.points[i - 1]!,
      q = route.points[i]!;
    const horizontal = p.y === q.y;
    const u = horizontal ? p.x : p.y,
      v = horizontal ? q.x : q.y;
    // Keep the entire caption alongside a straight run, clear of the
    // rounded bends (at most 16 units) and the terminal symbols.
    runs.push({
      horizontal,
      start: Math.min(u, v) + 16,
      end: Math.max(u, v) - 16,
      axis: horizontal ? p.y : p.x,
    });
  }
  runs.sort(
    (a, b) => Number(b.horizontal) - Number(a.horizontal) || b.end - b.start - (a.end - a.start),
  );
  for (const form of forms) {
    for (const run of runs) {
      const obstacles = run.horizontal ? rows : columns;
      const side = run.horizontal ? -1 : 1;
      const match = place(run, form, side, obstacles) ?? place(run, form, -side, obstacles);
      if (match) return match;
    }
  }
}

export function boardCaptions(
  edges: readonly BoardLink[],
  boxes: ReadonlyMap<string, Box>,
  routes: ReadonlyMap<string, BoardRoute>,
  measure: ReturnType<typeof captionMetrics>,
  previous?: ReadonlyMap<string, BoardCaption>,
) {
  const labels = new Map<string, BoardCaption>();
  // Keep inline copy selective. Every edge retains its accessible title
  // and inspector, including those for which neither text layout fits.
  const candidates = edges.filter((edge) => {
    const route = routes.get(edge.id);
    if (!route) return false;
    return (
      (boxes.get(edge.to)?.role === "outcome" && route.levelSpan > 142) ||
      (edge.kind === "repair" &&
        edge.content.label.length <= 14 &&
        boxes.get(edge.from)?.role === "decision" &&
        Math.abs(route.start.y - route.end.y) > 62)
    );
  });
  if (!candidates.length) return labels;
  const rows: Obstacle[] = [];
  for (const box of boxes.values()) {
    const pages = box.role === "pages" ? 12 : 0;
    const tab = box.role === "folder" ? ((bottom(box) - box.y) * 6) / 126 : 0;
    rows.push({
      left: box.x - 8,
      top: box.y - 8 - pages - tab,
      right: right(box) + 8 + pages,
      bottom: bottom(box) + 8,
    });
  }
  // Reserve even unlabelled wires. A 13-unit envelope covers the 24-unit
  // hit stroke, arrowheads and the visible inside cut of a rounded corner.
  for (const { points } of routes.values()) {
    for (let i = 1; i < points.length; i++) {
      const p = points[i - 1]!,
        q = points[i]!;
      rows.push({
        left: Math.min(p.x, q.x) - 13,
        top: Math.min(p.y, q.y) - 13,
        right: Math.max(p.x, q.x) + 13,
        bottom: Math.max(p.y, q.y) + 13,
      });
    }
  }
  const columns = rows.slice().sort((a, b) => a.top - b.top);
  rows.sort((a, b) => a.left - b.left);
  for (const edge of candidates.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const label = locate(routes.get(edge.id)!, measure(edge.content.label), rows, columns);
    if (!label) continue;
    const { x, y, width, height, lines } = label;
    const old = previous?.get(edge.id);
    labels.set(edge.id, old && old.lines === lines && old.x === x && old.y === y ? old : label);
    const box = { left: x - 8, top: y - 8, right: x + width + 8, bottom: y + height + 8 };
    const across = rows.findIndex((b) => b.left >= box.left);
    const down = columns.findIndex((b) => b.top >= box.top);
    rows.splice(across < 0 ? rows.length : across, 0, box);
    columns.splice(down < 0 ? columns.length : down, 0, box);
  }
  return labels;
}
