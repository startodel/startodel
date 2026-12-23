import { expect, test } from "vite-plus/test";
import { boardScene, notePosition } from "../app/ui-types/board-workspace";

test("the Board projection keeps stable IDs and display data without Owner-only fields", () => {
  const content = {
    label: "Original",
    explanation: "Текст",
    presenterNote: "private",
    evidence: {
      kind: "instruction",
      source: { kind: "web", url: "https://example.org/private", date: "2026-01-02" },
    },
  } as const;
  const position = { x: -12, y: 14, manual: true, changed: 2 };
  const scene = boardScene({
    id: "board",
    name: "Draft",
    revision: 2,
    document: {
      v: 1,
      nodes: [
        { id: "start", kind: "question", position, content, created: 1 },
        { id: "answer", kind: "outcome", position: { ...position, x: 300 }, content, created: 1 },
      ],
      edges: [{ id: "next", kind: "sequence", from: "start", to: "answer", content, created: 1 }],
      focusSteps: [{ id: "one", label: "Step", targetId: "next", created: 2 }],
    },
  });
  expect(JSON.stringify(scene)).not.toMatch(/private|presenterNote|source|changed|manual/);
  expect(scene.steps).toEqual([{ id: "one", label: "Step", targetId: "next" }]);
  expect(scene.nodes[0]?.position).toEqual({ x: -12, y: 14 });
  expect(scene.edges[0]?.content).toEqual({
    label: "Original",
    explanation: "Текст",
    evidence: { kind: "instruction" },
  });
  const centre = { x: 102, y: 68 };
  expect(notePosition([], centre)).toEqual({ x: -12, y: 14 });
  expect(notePosition(scene.nodes, centre)).not.toEqual(scene.nodes[0]?.position);
  expect(notePosition([], { x: 100000, y: 100000 })).toBeUndefined();
});
