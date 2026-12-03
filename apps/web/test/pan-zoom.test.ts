import { expect, test } from "vite-plus/test";
import { fitView, zoomAt } from "../app/utils/pan-zoom";

const viewport = { width: 400, height: 300 };

test("Fit centers a small diagram without enlarging it", () => {
  expect(fitView(viewport, { width: 80, height: 200 })).toEqual({ x: 160, y: 50, scale: 1 });
});

test("Fit uses the limiting dimension, even below 25%", () => {
  expect(fitView(viewport, { width: 800, height: 100 })).toEqual({ x: 0, y: 125, scale: 0.5 });
  expect(fitView(viewport, { width: 100, height: 3000 })).toEqual({ x: 195, y: 0, scale: 0.1 });
});

test("zoom keeps the same point of the drawing under the cursor or moving pinch center", () => {
  const view = { x: 10, y: 20, scale: 0.5 };
  const cursor = { x: 40, y: 70 };
  expect(zoomAt(view, 1, 0.5, cursor)).toEqual({ x: -20, y: -30, scale: 1 });
  expect(zoomAt(view, 1, 0.5, cursor, { x: 55, y: 60 })).toEqual({ x: -5, y: -40, scale: 1 });
});

test("zoom stops at 400% and can always reach the Fit scale", () => {
  const view = { x: 0, y: 0, scale: 1 };
  const cursor = { x: 10, y: 10 };
  expect(zoomAt(view, 8, 1, cursor)).toEqual({ x: -30, y: -30, scale: 4 });
  expect(zoomAt(view, 0.01, 1, cursor).scale).toBe(0.25);
  expect(zoomAt(view, 0.01, 0.1, cursor).scale).toBe(0.1);
});
