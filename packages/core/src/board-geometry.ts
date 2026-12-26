import type { BoardDocument, BoardSize } from "./board.ts";
import { boardShortTitle } from "./board-placement.ts";

type Card = BoardDocument["nodes"][number];
type Link = BoardDocument["edges"][number];
type Caption = Pick<Card["content"], "label" | "explanation">;
type ShapeCard = Pick<Card, "id" | "kind" | "size"> & { content: Caption };
type ShapeLink = Pick<Link, "kind" | "from" | "to"> & { content: Pick<Caption, "label"> };

export function boardWorkspacePadding(width: number) {
  return width < 700 ? { pad: 16, clear: 110 } : { pad: 54, clear: 92 };
}

// The explicit Fit action uses measured bounds. Layout planning can only
// approximate them with the same native silhouettes and Owner-set sizes.
export function boardFitScale(
  room: BoardSize,
  area: BoardSize,
  { pad, clear } = boardWorkspacePadding(room.width),
) {
  return Math.max(
    0.15,
    Math.min(1, (room.width - 2 * pad) / area.width, (room.height - 2 * clear) / area.height),
  );
}

export const boardExpandedFootprint = { width: 264, height: 156 } as const;
export const boardFootprint = { width: 228, height: 108 } as const;

// Keep short captions at their original size. For prose or a longer title, use
// the full space already reserved by resolveBoardPlacement. Heights are minima:
// the browser wraps the actual glyphs, including long unbroken words.
export function boardCardSize({ label, explanation }: Caption) {
  if (label.length > boardShortTitle || explanation.split(/\r?\n/, 1)[0]!.length > 26)
    return { ...boardExpandedFootprint, expanded: true };
}

// Only native kinds and saved connections determine the silhouette.
export function boardShapes(nodes: readonly ShapeCard[], edges: readonly ShapeLink[]) {
  const sources = new Map(nodes.map((n) => [n.id, n.kind]));
  const incoming = Map.groupBy(edges, (e) => e.to);
  const outgoing = Map.groupBy(edges, (e) => e.from);
  function shape(item: ShapeCard): BoardShape {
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

export function boardBoxBounds(boxes: readonly (BoardSize & { x: number; y: number })[]) {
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

// Follow only an explicit connection between consecutive targets. An edge
// step always frames its own two endpoints, including reverse and repair edges.
export function boardFocusConnection(
  steps: readonly { targetId: string }[],
  edges: readonly Pick<Link, "id" | "from" | "to">[],
  step: number,
) {
  const id = steps[step]?.targetId;
  if (!id) return;
  const edge = edges.find((e) => e.id === id);
  if (edge) return { edge, frameBoth: true };
  // Repeated steps on one target share the same frame and related edge.
  for (const direction of [-1, 1]) {
    let index = step + direction;
    while (steps[index]?.targetId === id) index += direction;
    const other = steps[index]?.targetId;
    const adjacent = edges.find(
      (e) =>
        (e.from === id && (e.id === other || e.to === other)) ||
        (e.to === id && (e.id === other || e.from === other)),
    );
    // A neighbouring connection step shares this frame so both endpoints
    // stay reachable. Two card steps each centre their own card.
    if (adjacent) return { edge: adjacent, frameBoth: adjacent.id === other };
  }
}
