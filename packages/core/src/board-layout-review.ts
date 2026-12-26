import { boardVisualText, isBoardVisual } from "./board-visual.ts";
import type { BoardDocument, BoardSize, BoardVisibleContent } from "./board.ts";
import {
  boardBoxBounds,
  boardFitScale,
  boardFocusConnection,
  boardShapes,
  boardWorkspacePadding,
} from "./board-geometry.ts";

type Box = BoardSize & { id: string; x: number; y: number };
const chars = (s: string) => Array.from(s).length;

function overview(boxes: Box[], room: BoardSize) {
  if (!boxes.length) return null;
  const bounds = boardBoxBounds(boxes);
  const { pad, clear } = boardWorkspacePadding(room.width);
  const zoom = boardFitScale(room, bounds);
  // At the minimum zoom the padded workspace can still be too small.
  return {
    bounds,
    aspect: Number((bounds.width / bounds.height).toFixed(3)),
    fitZoom: Number(zoom.toFixed(4)),
    reference16pxAtFit: Number((16 * zoom).toFixed(2)),
    exceedsPaddedWidth: zoom > (room.width - 2 * pad) / bounds.width,
    exceedsPaddedHeight: zoom > (room.height - 2 * clear) / bounds.height,
  };
}

function overlaps(boxes: Box[]) {
  const pairs = [];
  for (const [index, a] of boxes.entries()) {
    for (const b of boxes.slice(index + 1)) {
      const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (width > 0 && height > 0) pairs.push({ a: a.id, b: b.id, width, height });
    }
  }
  pairs.sort((a, b) => b.width * b.height - a.width * a.height);
  return { count: pairs.length, largest: pairs.slice(0, 3) };
}

export function boardTextSize({ label, explanation, details = [] }: BoardVisibleContent) {
  let bodyChars = chars(explanation);
  for (const block of details) {
    if (block.type === "list") {
      for (const item of block.items) bodyChars += chars(item);
    } else bodyChars += chars(isBoardVisual(block) ? boardVisualText(block) : block.text);
  }
  return { titleChars: chars(label), bodyChars, detailBlocks: details.length };
}

// All distances are in Board coordinates. The actual camera also depends on
// the measured explanation panel. Never project raw draft content into MCP.
export function boardLayoutReview(
  { nodes, edges, focusSteps }: BoardDocument,
  viewport: BoardSize,
) {
  const shapes = boardShapes(nodes, edges);
  const boxes = nodes.map(({ id, position: { x, y } }) => {
    const { width, height } = shapes.get(id)!;
    return { id, x, y, width, height };
  });
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const targets = new Map(
    [...nodes, ...edges].map(({ id, content }) => [id, boardTextSize(content)]),
  );
  // Consecutive visits share a frame. Scan past each repeated run only once.
  let frame: BoardSize & { x: number; y: number };
  const steps = focusSteps.map(({ id, targetId }, index) => {
    if (focusSteps[index - 1]?.targetId !== targetId) {
      const connection = boardFocusConnection(focusSteps, edges, index);
      frame = connection?.frameBoth
        ? boardBoxBounds([byId.get(connection.edge.from)!, byId.get(connection.edge.to)!])
        : byId.get(targetId)!;
    }
    return {
      id,
      x: frame.x + frame.width / 2,
      y: frame.y + frame.height / 2,
      text: { step: index + 1, targetId, ...targets.get(targetId)! },
    };
  });
  const jumps = steps.slice(1).map((to, i) => {
    const from = steps[i]!;
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    return { fromStep: i + 1, toStep: i + 2, distance: Number(distance.toFixed(1)) };
  });
  const sizes = steps.map((step) => step.text);
  return {
    viewport: { width: viewport.width, height: viewport.height },
    basis:
      "Workspace Fit estimate using saved top-left positions and native minimum or saved sizes. Frame distances in Board units. Steps start at 1.",
    notMeasured: [
      "opening camera",
      "wrapping",
      "arrow routes",
      "captions",
      "readability",
      "camera motion",
      "focus pagination",
      "duration",
    ],
    cardCount: boxes.length,
    overview: overview(boxes, viewport),
    cardOverlaps: overlaps(boxes),
    longestCardTitles: nodes
      .map(({ id, content }) => ({ id, chars: chars(content.label) }))
      .sort((a, b) => b.chars - a.chars)
      .slice(0, 3),
    focus: {
      stepCount: steps.length,
      stepIds: steps.map((step) => step.id),
      largestFrameJumps: jumps
        .filter((j) => j.distance > 0)
        .sort((a, b) => b.distance - a.distance)
        .slice(0, 3),
      totalBodyChars: sizes.reduce((n, step) => n + step.bodyChars, 0),
      longestBodies: sizes.sort((a, b) => b.bodyChars - a.bodyChars).slice(0, 3),
    },
  };
}
