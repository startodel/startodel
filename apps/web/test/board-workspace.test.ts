import { BoardBatch } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { boardShapes, boardRoute, boardRoutes } from "../app/ui-types/board-scene";
import {
  boardScene,
  draftNode,
  elementDraft,
  elementOperation,
  cardPosition,
  freeCardPosition,
  reconcileBoardView,
  type BoardView,
} from "../app/ui-types/board-workspace";

test("the Board projection keeps stable IDs and display data without Owner-only fields", () => {
  const details = [{ type: "paragraph" as const, text: "Объяснение" }];
  const content = {
    label: "Original",
    explanation: "Текст",
    details,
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
  expect(scene.nodes[0]?.content.details).toEqual(details);
  const plain = structuredClone(scene);
  for (const item of [...plain.nodes, ...plain.edges]) delete item.content.details;
  expect(boardShapes(scene.nodes, scene.edges)).toEqual(boardShapes(plain.nodes, plain.edges));
  expect(scene.edges[0]?.content).toEqual({
    label: "Original",
    explanation: "Текст",
    details,
    evidence: { kind: "instruction" },
  });
  const draft = elementDraft(scene, "edge", "next")!;
  draft.label = "Revised";
  expect(elementOperation(draft)).toEqual({
    op: "editEdge",
    id: "next",
    from: "start",
    to: "answer",
    kind: "sequence",
    content: { label: "Revised", explanation: "Текст" },
  });
  const viewport = { x: 5, y: 10, zoom: 1 };
  const active: BoardView = { focus: { stepId: "one" }, selected: "start", viewport };
  reconcileBoardView(active, scene);
  expect(active).toEqual({ focus: { stepId: "one" }, selected: "next", viewport });
  active.focus!.inspecting = true;
  active.selected = "answer";
  reconcileBoardView(active, scene);
  expect(active.selected).toBe("answer");
  const centre = { x: 102, y: 68 };
  expect(cardPosition([], centre)).toEqual({ x: -30, y: -10 });
  expect(cardPosition(scene.nodes, centre)).not.toEqual(scene.nodes[0]?.position);
  expect(cardPosition([], { x: 100000, y: 100000 })).toBeUndefined();
});

test("new cards keep free coordinates or move the shortest distance around measured boxes", () => {
  const point = { x: 508, y: 322 };
  const size = { width: 264, height: 156 };
  const row = [328, 656].map((x) => ({ x, y: 220, ...size }));
  expect(freeCardPosition(point, size, [])).toEqual(point);
  expect(freeCardPosition(point, size, row)).toEqual({ x: 508, y: 392 });
  // A wrapped title grows below the nominal height of the left neighbour.
  row[0]!.height = 190;
  expect(freeCardPosition(point, size, row)).toEqual({ x: 508, y: 426 });
  const lower = [{ x: 508, y: 500, ...size }];
  expect(freeCardPosition(point, size, lower)).toEqual(point);
  expect(freeCardPosition(point, { ...size, height: 200 }, lower)).toEqual({ x: 508, y: 284 });
});

test("card drafts reserve the chosen footprint and only persist typed, complete content", () => {
  const centre = { x: 200, y: 200 };
  const draft = {
    kind: "node" as const,
    role: "question" as const,
    position: cardPosition([], centre, [], "question")!,
    label: "",
    explanation: "",
  };
  const preview = draftNode(draft);
  expect(preview.position).toEqual({ x: -207, y: 152 });
  const batch = () =>
    BoardBatch.safeParse({
      requestId: crypto.randomUUID(),
      baseRevision: 0,
      ops: [elementOperation(draft)],
    });
  expect(batch().success).toBe(false);
  draft.label = "  Вопрос ";
  expect(batch().success).toBe(false);
  draft.explanation = " Line one\nLine two ";
  const added = batch().data!.ops[0]!;
  expect(added).toMatchObject({
    op: "addNode",
    kind: "question",
    ...draft.position,
    content: {
      label: "Вопрос",
      explanation: "Line one\nLine two",
      evidence: { kind: "editorial" },
    },
  });
  expect(elementOperation({ ...draft, id: "original" })).toEqual({
    op: "editNode",
    id: "original",
    kind: "question",
    content: { label: "Вопрос", explanation: "Line one\nLine two" },
  });
});

test("losing a selection or step keeps unrelated focus and the local camera", () => {
  const viewport = { x: 25, y: 30, zoom: 1.1 };
  const scene = boardScene({
    id: "board",
    name: "Draft",
    revision: 3,
    document: {
      v: 1,
      nodes: [
        {
          id: "kept",
          kind: "note",
          created: 1,
          content: { label: "Kept", explanation: "Text", evidence: { kind: "editorial" } },
          position: { x: 12, y: 23, manual: false, changed: 1 },
        },
      ],
      edges: [],
      focusSteps: [{ id: "one", label: "Step", targetId: "kept", created: 1 }],
    },
  });
  const view: BoardView = {
    selected: "gone",
    focus: { stepId: "one", inspecting: true },
    viewport,
  };
  reconcileBoardView(view, scene);
  expect(view).toEqual({ selected: "kept", focus: { stepId: "one", inspecting: false }, viewport });
  view.focus = { stepId: "removed", inspecting: true };
  reconcileBoardView(view, scene);
  expect(view).toEqual({ selected: "kept", viewport });
  view.selected = "gone";
  reconcileBoardView(view, scene);
  expect(view).toEqual({ viewport });
});

test("owner layouts distinguish free questions and reserve their full world footprint", () => {
  const content = {
    label: "Any title",
    explanation: "Any caption",
    evidence: { kind: "editorial" as const },
  };
  const question = { id: "opaque", kind: "question" as const, position: { x: 0, y: 0 }, content };
  const note = { id: "x", kind: "note" as const, position: { x: 430, y: 310 }, content };
  const nodes = [question, note];
  const edge = { id: "path", from: question.id, to: note.id, kind: "parallel" as const, content };
  const free = boardShapes(nodes, []);
  expect(free.get(question.id)?.role).toBe("heading");
  const point = cardPosition([question], { x: 530, y: 55 })!;
  expect(point.x >= free.get(question.id)!.width || point.y >= 96 || point.y + 108 <= 0).toBe(true);
  const connected = boardShapes(nodes, [edge]);
  expect(connected.get(question.id)?.role).toBe("goal");
  expect(connected.get(note.id)).toMatchObject({ role: "parallel", caption: edge.content.label });
  expect(question.position).toEqual({ x: 0, y: 0 });
});

test("connections meet the edges of different card silhouettes and separate a returning branch", () => {
  const start = { x: 400, y: 550, width: 206, height: 132 };
  const end = { x: 140, y: 558, width: 214, height: 116 };
  const pass = boardRoute(start, end, [start, end]);
  expect(pass.start).toEqual({ x: 400, y: 616 });
  expect(pass.end).toEqual({ x: 354, y: 616 });
  const fix = { x: 660, y: 760, width: 246, height: 102 };
  const loop = boardRoutes(
    [
      { id: "done", from: "review", to: "pass", kind: "sequence" },
      { id: "loop", from: "review", to: "fix", kind: "repair" },
    ],
    new Map([
      ["review", start],
      ["pass", end],
      ["fix", fix],
    ]),
  );
  expect(loop.get("loop")!.start.y).toBe(start.y + start.height);
  expect(loop.get("loop")!.end.x).toBe(fix.x);
  const positions = new Map([
    ["a", { x: 354, y: 136, width: 246, height: 140 }],
    ["b", { x: 353, y: 361, width: 248, height: 112 }],
    ["c", { x: 683, y: 140, width: 248, height: 132 }],
    ["d", { x: 683, y: 361, width: 248, height: 112 }],
  ]);
  const paths = boardRoutes(
    [
      { id: "direct", from: "a", to: "c", kind: "sequence" },
      { id: "return", from: "b", to: "c", kind: "conditional" },
    ],
    positions,
  );
  expect(paths.get("direct")!.end.x).toBe(683);
  expect(paths.get("return")!.start).toEqual({ x: 601, y: 417 });
  expect(paths.get("return")!.end.y).toBe(272);
  expect(paths.get("return")!.end.x).toBeLessThan(807);
});

test("long copy uses the reserved Board space without moving the card or rewriting its content", () => {
  const content = {
    label: "Готовый учебный маршрут",
    explanation: "Ученик видит, с чего начать и что он сможет сделать в конце.",
    evidence: { kind: "editorial" as const },
  };
  const position = { x: 656, y: 220 };
  const result = { id: "result", kind: "outcome" as const, position, content };
  const short = {
    ...result,
    id: "short",
    content: {
      ...content,
      label: "Трек готов",
      explanation: "Только для автора\n" + content.explanation,
    },
  };
  const shapes = boardShapes([short, result], []);
  expect(shapes.get("short")).toEqual({ role: "outcome", width: 214, height: 116 });
  expect(shapes.get("result")).toMatchObject({ role: "outcome", width: 264, height: 156 });
  expect(cardPosition([], { x: 788, y: 298 }, [], "outcome")).toEqual(position);
  expect(result.position).toEqual({ x: 656, y: 220 });
  expect(result.content.label).toBe("Готовый учебный маршрут");
});
