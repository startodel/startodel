import { expect, test } from "vite-plus/test";
import {
  boardFootprint,
  boardRoute,
  boardRoutes,
  displayContent,
} from "../app/ui-types/board-scene";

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

test("each edge between two cards has a stable lane and its own arrow and hit area", () => {
  const positions = new Map([
    ["goal", { x: 24, y: 24 }],
    ["commit", { x: 316, y: 24 }],
  ]);
  const edges = [
    { id: "scope", from: "goal", to: "commit" },
    { id: "release", from: "goal", to: "commit" },
    { id: "update", from: "commit", to: "goal" },
  ];
  const routes = boardRoutes(edges, positions);
  const forward = routes.get("scope")!,
    other = routes.get("release")!,
    back = routes.get("update")!;
  expect(forward.angle).toBe(0);
  expect(other.angle).toBe(0);
  expect(back.angle).toBe(180);
  expect(back.start.x).toBe(forward.end.x);
  expect(back.end.x).toBe(forward.start.x);
  for (const a of routes.values()) {
    expect(a.start.y).toBe(a.end.y);
    for (const b of routes.values()) {
      if (a !== b)
        expect(Math.abs(a.start.y - b.start.y)).toBeGreaterThanOrEqual(
          (a.hitWidth + b.hitWidth) / 2,
        );
    }
  }
  positions.set("plan", { x: 316, y: 188 });
  const added = boardRoutes(
    [{ id: "draft", from: "commit", to: "plan" }, ...edges.slice().reverse()],
    positions,
  );
  for (const [id, route] of routes) expect(added.get(id)).toEqual(route);
  positions.set("commit", { x: 24, y: 188 });
  const vertical = boardRoutes(edges, positions);
  expect(new Set([...vertical.values()].map((route) => route.start.x)).size).toBe(3);
  expect(vertical.get("update")!.angle).toBe(-90);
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

test("two interior cards can connect through perpendicular gutters in a dense grid", () => {
  const grid = Array.from({ length: 25 }, (_, i) => ({
    x: (i % 5) * 296,
    y: Math.floor(i / 5) * 304,
    width: 256,
    height: 130,
  }));
  const start = grid[6]!,
    end = grid[18]!;
  const route = boardRoute(start, end, grid);
  expect(route.start.x).toBe(start.x + start.width);
  expect(route.end.y).toBe(end.y);
  // The straight portions between the bends stay outside both rows and columns.
  const turns = Array.from(route.path.matchAll(/Q([\d.]+) ([\d.]+)/g), (m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
  }));
  expect(turns).toHaveLength(3);
  const middle = turns[1]!;
  expect(middle.x).toBeGreaterThan(start.x + start.width);
  expect(middle.x).toBeLessThan(grid[7]!.x);
  expect(middle.y).toBeGreaterThan(grid[13]!.y + grid[13]!.height);
  expect(middle.y).toBeLessThan(end.y);
});
