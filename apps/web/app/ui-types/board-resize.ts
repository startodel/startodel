import { boardCoordinateLimit, boardSizeLimits, type BoardSize } from "@startodel/core";
import type { BoardPoint } from "./board-scene";

export const resizeHandles = ["n", "s", "e", "w", "ne", "se", "sw", "nw"] as const;
export type ResizeHandle = (typeof resizeHandles)[number];
export type BoardResize = { id: string; size: BoardSize; position: BoardPoint };

// Always measure from pointer-down, even after hitting a limit. Moving a north or
// west edge shifts the origin just enough to keep the opposite edge stationary.
export function resizeCard(
  start: BoardResize,
  handle: ResizeHandle,
  delta: BoardPoint,
): BoardResize {
  const {
    id,
    position: { x, y },
    size: { width, height },
  } = start;
  const { minWidth, maxWidth, minHeight, maxHeight } = boardSizeLimits;
  function stretch(
    value: number,
    at: number,
    change: number,
    min: number,
    max: number,
    reverse: boolean,
  ) {
    if (reverse) {
      min = Math.max(min, at + value - boardCoordinateLimit);
      max = Math.min(max, at + value + boardCoordinateLimit);
    }
    return Math.max(min, Math.min(max, value + Math.round(reverse ? -change : change)));
  }
  const west = handle.includes("w");
  const north = handle.includes("n");
  const w =
    west || handle.includes("e") ? stretch(width, x, delta.x, minWidth, maxWidth, west) : width;
  const h =
    north || handle.includes("s")
      ? stretch(height, y, delta.y, minHeight, maxHeight, north)
      : height;
  return {
    id,
    size: { width: w, height: h },
    position: { x: west ? x + width - w : x, y: north ? y + height - h : y },
  };
}
