import { expect, test } from "vite-plus/test";
import { boardFootprint, boardRoute, displayContent } from "../app/ui-types/board-scene";

test("board routes meet the facing edges and reverse their arrows", () => {
  const a = { x: 24, y: -124 },
    b = { x: 316, y: -124 };
  const forward = boardRoute(a, b, [a, b]);
  const reverse = boardRoute(b, a, [a, b]);
  expect(forward.start).toEqual({ x: a.x + boardFootprint.width, y: -70 });
  expect(forward.end).toEqual({ x: b.x, y: -70 });
  expect(forward.angle).toBe(0);
  expect(reverse.angle).toBe(180);
  expect(reverse.end).toEqual(forward.start);
});

test("dragging an unrelated card into a lane reroutes without moving its endpoints", () => {
  const a = Object.freeze({ x: 24, y: 24 }),
    b = Object.freeze({ x: 608, y: 24 });
  const box = { x: 316, y: 172 };
  const direct = boardRoute(a, b, [a, b, box]);
  box.y = 24;
  const around = boardRoute(a, b, [a, b, box]);
  expect(direct.path).not.toContain("Q");
  expect(around.path).toContain("Q");
  expect(around.start.x).toBe(a.x + boardFootprint.width / 2);
  expect(around.end.x).toBe(b.x + boardFootprint.width / 2);
  expect(Math.abs(around.angle)).toBe(90);
  box.y = 172;
  expect(boardRoute(a, b, [a, b, box])).toEqual(direct);
});

test("vertical returns, diagonal detours and a temporarily coincident drag stay finite", () => {
  const a = { x: 44, y: 40 };
  for (const b of [
    { x: 44, y: -124 },
    { x: 900, y: 172 },
    { x: 44, y: 40 },
  ]) {
    const route = boardRoute(a, b, [a, b]);
    expect(route.path).not.toMatch(/NaN|Infinity/);
    expect(Number.isFinite(route.angle)).toBe(true);
  }
});

test("a diagonal return on a full grid avoids both rows of intermediate captions", () => {
  const boxes = [-124, 24, 172].flatMap((y) => [24, 316, 608, 900].map((x) => ({ x, y })));
  const start = boxes[11]!,
    end = boxes[0]!;
  const viewport = boardRoute(start, end, boxes);
  // The source is in the bottom-right corner. The target is in the top-left.
  // A centre elbow would run through the labels in both rows.
  expect(
    viewport.start.x === start.x + boardFootprint.width ||
      viewport.start.y === start.y + boardFootprint.height,
  ).toBe(true);
  expect(viewport.end.x === end.x || viewport.end.y === end.y).toBe(true);
  const moved = boxes.map((p) => (p.x === 24 && p.y === 24 ? { x: 44, y: 40 } : p));
  const detour = boardRoute(moved[7]!, moved[8]!, moved);
  expect(detour.start.y).toBe(132);
  expect(detour.end.y).toBe(172);
  expect(detour.path).not.toMatch(/NaN|Infinity/);
});

test("flow data carries the explanation without presenter notes or source metadata", () => {
  const content = {
    label: "A",
    explanation: "B",
    presenterNote: "private note",
    evidence: { kind: "instruction" as const, source: { kind: "web", url: "https://example.com" } },
  };
  expect(displayContent(content)).toStrictEqual({
    label: "A",
    explanation: "B",
    evidence: { kind: "instruction" },
  });
});
