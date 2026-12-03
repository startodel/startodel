export type Point = { x: number; y: number };
type Size = { width: number; height: number };
type View = Point & { scale: number };

export function fitView(viewport: Size, content: Size): View {
  const scale = Math.min(1, viewport.width / content.width, viewport.height / content.height);
  return {
    x: (viewport.width - content.width * scale) / 2,
    y: (viewport.height - content.height * scale) / 2,
    scale,
  };
}

/** Keep the content under the anchor attached to the cursor or the midpoint of a pinch. */
export function zoomAt(
  view: View,
  scale: number,
  fitScale: number,
  anchor: Point,
  target = anchor,
): View {
  const clamped = Math.max(Math.min(fitScale, 0.25), Math.min(scale, 4));
  const ratio = clamped / view.scale;
  return {
    x: target.x - (anchor.x - view.x) * ratio,
    y: target.y - (anchor.y - view.y) * ratio,
    scale: clamped,
  };
}
