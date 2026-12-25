import { boardFootprint } from "@startodel/core";
import type { BoardPoint, BoardRoute } from "./board-scene.ts";

export type Box = BoardPoint & { width?: number; height?: number; role?: string };
export const right = (p: Box) => p.x + (p.width ?? boardFootprint.width);
export const bottom = (p: Box) => p.y + (p.height ?? boardFootprint.height);

// Intersect a horizontal or vertical approach with BoardNode's paper, not its
// bounding box. The SVG faces stretch independently along the two axes.
function inset(box: Box, vertical: boolean, far: boolean, along: number) {
  const w = right(box) - box.x,
    h = bottom(box) - box.y;
  const u = along / (vertical ? w : h);
  switch (box.role) {
    case "decision": {
      if (vertical) return h / 132;
      const d = Math.abs(u * 132 - 66);
      // Quadratic tip between y=59 and 73, then a straight sloping side.
      const x = d < 7 ? 0.5 + 1.5 * (d / 7) ** 2 : 2 + (19 * (d - 7)) / 50;
      return (x * w) / 206;
    }
    case "folder": {
      if (!vertical) return w / 244;
      if (far) return 0;
      const x = u * 244;
      // The front page starts at 12. The raised tab and its shoulder sit above it.
      if (x <= 77) return (-6 * h) / 126;
      if (x >= 89) return (Math.min(12, x - 89) * h) / 126;
      const t = (x - 77) / (7 + Math.sqrt(49 - 2 * (x - 77)));
      return ((-6 + 6 * t * t) * h) / 126;
    }
    case "list": {
      if (!vertical) return w / 224;
      if (!far) return h / 132;
      // Invert x(t) = 223 - 216t - 6t² on the wavy lower edge.
      const dx = 223 - u * 224;
      const t = dx / (108 + Math.sqrt(108 ** 2 + 6 * dx));
      const y = 118 + t * (-72 + t * (252 - 179 * t));
      return ((132 - y) * h) / 132;
    }
    case "example":
      return vertical ? h / 156 : w / 264;
    default: {
      const pill = ["goal", "outcome", "repair", "parallel"].includes(box.role ?? "");
      const radius = Math.min(w / 2, h / 2, pill ? Infinity : 16);
      const offset = Math.max(0, radius - Math.min(along, (vertical ? w : h) - along));
      return radius - Math.sqrt(Math.max(0, radius * radius - offset * offset));
    }
  }
}

// BoardNode's .as-pages paints the backing papers diagonally up and right.
// Intersect only papers crossed by this tangent, including their rounded corners.
export function pageOverhang(box: Box, end: BoardPoint, outward: BoardPoint) {
  const vertical = outward.x === 0;
  const direction = vertical ? outward.y : outward.x;
  const far = direction > 0;
  const span = vertical ? right(box) - box.x : bottom(box) - box.y;
  let distance = 0;
  for (const offset of [0, 5, 6, 11, 12]) {
    const along = vertical ? end.x - box.x - offset : end.y - box.y + offset;
    if (along < 0 || along > span) continue;
    const side = vertical
      ? (far ? bottom(box) : box.y) - offset - end.y
      : (far ? right(box) : box.x) + offset - end.x;
    distance = Math.max(distance, direction * side - inset(box, vertical, far, along));
  }
  return distance;
}

export function attach(points: BoardPoint[], a: Box, b: Box) {
  function meet(p: BoardPoint, next: BoardPoint, box: Box) {
    const vertical = p.x === next.x;
    const far = vertical ? p.y === bottom(box) : p.x === right(box);
    const gap = inset(box, vertical, far, vertical ? p.x - box.x : p.y - box.y);
    if (vertical) p.y += far ? -gap : gap;
    else p.x += far ? -gap : gap;
  }
  meet(points[0]!, points[1]!, a);
  meet(points.at(-1)!, points.at(-2)!, b);
  return points;
}

export const boardMarkSize = 26;
export const markHalfGap = boardMarkSize / 2 + 2;

// Read the final routes, including fanned connections and drag previews. A
// decorative mark may move or yield its slot, but never displaces a port.
export function boardMark(
  box: Box,
  routes: ReadonlyMap<string, BoardRoute> = new Map(),
  captions: ReadonlyMap<string, Box> = new Map(),
) {
  const width = right(box) - box.x;
  const height = bottom(box) - box.y;
  const folder = box.role === "folder";
  const pill = ["goal", "repair", "outcome"].includes(box.role ?? "");
  // Aim at 84% of the width, leaving a short straight rule before the corner.
  const shoulder = 0.34;
  const margin = markHalfGap + 6;
  // On tight bends keep the full gap on the flat top. Broader capsules
  // can carry it into the shoulder. Tall ones follow the rounded crown.
  const radius = height / 2;
  const pillInset = radius < boardMarkSize * 2 ? markHalfGap + 1 : boardMarkSize / 3;
  const limit = pill
    ? Math.max(boardMarkSize / 2 + 12, width / 2 - radius - pillInset)
    : box.role === "decision"
      ? width * (0.5 - 31 / 206) - margin
      : width / 2 - 16 - margin;
  candidate: for (const fraction of [shoulder, -shoulder, 0.18, -0.18, 0.12, -0.12]) {
    if (folder && fraction < 0) continue; // Leave the tab intact.
    const x = width / 2 + Math.max(-limit, Math.min(limit, width * fraction));
    const y = inset(box, true, false, x);
    const cx = box.x + x,
      cy = box.y + y;
    for (const label of captions.values()) {
      if (
        label.x < cx + markHalfGap &&
        right(label) > cx - markHalfGap &&
        label.y < cy + markHalfGap &&
        bottom(label) > cy - markHalfGap
      )
        continue candidate;
    }
    // Allow for the gap, arrow wings and rounded bends, also on unrelated wires.
    const dx = markHalfGap + 10,
      dy = boardMarkSize / 2 + 9;
    for (const { points } of routes.values()) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!,
          b = points[i]!;
        if (
          Math.min(a.x, b.x) < cx + dx &&
          Math.max(a.x, b.x) > cx - dx &&
          Math.min(a.y, b.y) < cy + dy &&
          Math.max(a.y, b.y) > cy - dy
        )
          continue candidate;
      }
    }
    return { x, y };
  }
  return null;
}
