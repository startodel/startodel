import { expect, test } from "vite-plus/test";
import { resizeCard, resizeHandles } from "../app/ui-types/board-resize";
import { boardShapes, boardRoute } from "../app/ui-types/board-scene";
import { notePosition, publishedScene } from "../app/ui-types/board-workspace";

const start = { id: "n0", position: { x: 10, y: 30 }, size: { width: 312, height: 222 } };

test("each handle follows the pointer in world coordinates and keeps the opposite edge fixed", () => {
  for (const handle of resizeHandles) {
    const { position, size } = resizeCard(start, handle, { x: -18.2, y: 30.9 });
    expect(position.x).toBe(handle.includes("w") ? -8 : 10);
    expect(position.y).toBe(handle.includes("n") ? 61 : 30);
    expect(position.x + size.width).toBe(handle.includes("e") ? 304 : 322);
    expect(position.y + size.height).toBe(handle.includes("s") ? 283 : 252);
  }
  expect(resizeCard(start, "nw", { x: 800, y: -900 })).toMatchObject({
    position: { x: 130, y: -516 },
    size: { width: 192, height: 768 },
  });
  const limit = { ...start, position: { x: -50000, y: 50000 } };
  expect(resizeCard(limit, "nw", { x: -400, y: 300 })).toEqual(limit);
});

test("a Lesson version uses the saved box and ports even when its native role changes", () => {
  const content = { label: "Goal", explanation: "Choose an example" };
  const { nodes, edges } = publishedScene("version", {
    name: "Graph",
    v: 1,
    steps: [],
    nodes: [
      { ...start, kind: "question", content },
      { id: "n1", position: { x: 590, y: 30 }, size: start.size, kind: "decision", content },
    ],
    edges: [{ id: "e0", kind: "sequence", from: "n0", to: "n1", content }],
  });
  expect(boardShapes(nodes, []).get("n0")).toMatchObject({ role: "heading", ...start.size });
  const shapes = boardShapes(nodes, edges);
  expect(shapes.get("n0")).toMatchObject({ role: "goal", ...start.size });
  const [a, b] = nodes.map((node) => ({ ...node.position, ...shapes.get(node.id)! }));
  expect(boardRoute(a!, b!, [a!, b!])).toMatchObject({
    start: { x: 322, y: 141 },
    end: { x: 590, y: 141 },
  });
});

test("notes clear a measured tall card, a manual box and an unmeasured draft", () => {
  const content = {
    label: "Short",
    explanation: "Simple",
    evidence: { kind: "editorial" as const },
  };
  const node = { id: "a", kind: "step" as const, position: { x: 0, y: 0 }, content };
  const below = { x: 114, y: 274 };
  const occupied = { width: 264, height: 252 };
  expect(notePosition([node], below, [], content, () => occupied)).not.toEqual({ x: 0, y: 220 });
  expect(notePosition([{ ...node, size: occupied }], below, [], content)).not.toEqual({
    x: 0,
    y: 220,
  });
  const next = { ...node, position: { x: 0, y: 220 } };
  expect(
    notePosition([next], { x: 132, y: 78 }, [], { ...content, label: "Ж".repeat(26) }),
  ).not.toEqual({ x: 0, y: 0 });
});
