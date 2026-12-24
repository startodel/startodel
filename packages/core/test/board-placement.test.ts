import { randomUUID } from "node:crypto";
import { expect, test } from "vite-plus/test";
import { BoardAgentBatch, BoardDocument, resolveBoardPlacement } from "@startodel/core";

const content = { label: "Plan", explanation: "Choose a route", evidence: { kind: "editorial" } };
const node = (id: string, near?: string) => ({ op: "addNode", kind: "step", id, content, near });
const batch = (...ops: unknown[]) =>
  BoardAgentBatch.parse({ requestId: randomUUID(), baseRevision: 1, ops });
const board = BoardDocument.parse({
  v: 1,
  edges: [],
  focusSteps: [],
  nodes: [
    {
      id: "human",
      kind: "step",
      content,
      created: 1,
      position: { x: 50_000, y: 50_000, manual: true, changed: 2 },
    },
    {
      id: "later",
      kind: "step",
      content,
      created: 2,
      position: { x: 49_672, y: 50_000, manual: false, changed: 2 },
    },
  ],
});

test("placement follows a moved anchor, considers occupied footprints and stays within bounds", () => {
  const snapshot = structuredClone(board);
  const input = batch(node("a", "human"), node("b", "a"), node("c", "human"));
  const placed = resolveBoardPlacement(board, 2, input);
  expect(placed[0]).toMatchObject({ x: 50_000, y: 49_780 });
  const linked = batch(node("a"), {
    op: "addEdge",
    id: "link",
    kind: "sequence",
    from: "human",
    to: "a",
    content,
  });
  expect(resolveBoardPlacement(board, 2, linked)[0]).toEqual(placed[0]);
  expect(new Set(placed.map((op) => op.op === "addNode" && [op.x, op.y].join(","))).size).toBe(3);
  expect(resolveBoardPlacement(board, 2, input)).toEqual(placed);
  expect(board).toEqual(snapshot);
  expect(() => resolveBoardPlacement(board, 2, batch(node("a", "later")))).toThrow("STALE");
  expect(() => resolveBoardPlacement(board, 2, batch(node("a", "b"), node("b")))).toThrow(
    "MISSING_TARGET",
  );
});

test("a standalone question reserves the wide heading and placement never adds an edge", () => {
  const input = batch({ ...node("why"), kind: "question" }, node("near", "why"));
  const placed = resolveBoardPlacement(board, 2, input);
  expect(placed).toHaveLength(2);
  expect(placed[0]).toMatchObject({ x: 0, y: 0 });
  expect(placed[1]).toMatchObject({ x: -328, y: 0 });
});

test("agent batches reject private fields, position changes and oversized edits", () => {
  for (const op of [
    { ...node("a"), x: 0, y: 0 },
    { ...node("a"), content: { ...content, presenterNote: "secret" } },
    { op: "editNode", id: "a", content: { presenterNote: "hidden" } },
    { op: "editEdge", id: "edge", content: { label: "Edit", presenterNote: "hidden" } },
    { op: "editNode", id: "a", x: 10, y: 10 },
    { op: "editFocusStep", id: "show", index: 32 },
    { op: "removeNode", id: "a", cascade: true },
    { op: "moveNode", id: "a", x: 0, y: 0 },
    { op: "resizeNode", id: "a", width: 300, height: 200 },
    { op: "editNode", id: "a", content, size: { width: 300, height: 200 } },
    { ...node("a"), size: { width: 300, height: 200 } },
    { op: "renameBoard", name: "Other" },
    { op: "undo", targetRevision: 1 },
  ])
    expect(() => batch(op)).toThrow();
  expect(() => batch()).toThrow();
  expect(() => batch(...Array(33).fill(node("a")))).toThrow();
  const evidence = {
    kind: "instruction",
    source: { kind: "web", url: "https://example.com/" + "x".repeat(2000), date: "2026-03-14" },
  };
  expect(() =>
    batch(...Array(32).fill({ ...node("a"), content: { ...content, evidence } })),
  ).toThrow();
});

test("new Agent cards clear both dimensions of an enlarged card", () => {
  const current = structuredClone(board);
  current.nodes = [
    {
      ...board.nodes[0]!,
      position: { x: 0, y: 0, changed: 1, manual: false },
      size: { width: 960, height: 550 },
      sizeChanged: 2,
    },
  ];
  const placed = resolveBoardPlacement(
    current,
    2,
    batch(...Array.from({ length: 10 }, (_, i) => node("n" + i, "human"))),
  );
  for (const op of placed) {
    if (op.op !== "addNode") throw new Error("Missing placement");
    expect(op.x + 264 + 64 <= 0 || op.y + 156 + 64 <= 0 || op.x >= 1024 || op.y >= 614).toBe(true);
  }
});

test("a single large anchor at the world corner still has room for a neighbor", () => {
  const corner = {
    ...board,
    nodes: [
      {
        ...board.nodes[0]!,
        size: { width: 1024, height: 768 },
        sizeChanged: 2,
        position: { x: -50000, y: -50000, manual: true, changed: 2 },
      },
    ],
  };
  expect(resolveBoardPlacement(corner, 2, batch(node("a", "human")))[0]).toMatchObject({
    x: -48688,
    y: -50000,
  });
});

test("placement reserves the final title in both directions and keeps an explicit height", () => {
  const long = "Ж".repeat(26);
  const current = {
    ...board,
    nodes: [0, 1, 2, 3].map((i) => ({
      ...board.nodes[0]!,
      id: "n" + i,
      position: { x: 328 * i, y: 0, manual: false, changed: 1 },
    })),
  };
  const ops = batch(node("next", "n3"), { op: "editNode", id: "n3", content: { label: long } });
  expect(resolveBoardPlacement(current, 2, ops)[0]).toMatchObject({ x: 984, y: 320 });
  Object.assign(current.nodes[3]!, { size: { width: 264, height: 410 }, sizeChanged: 2 });
  expect(resolveBoardPlacement(current, 2, ops)[0]).toMatchObject({ x: 984, y: 474 });
  // At the world limit the tempting row above the anchor is too short for the new card.
  const [placed] = resolveBoardPlacement(
    board,
    2,
    batch({ ...node("tall", "human"), content: { ...content, label: long } }),
  );
  expect(placed).not.toMatchObject({ x: 50_000, y: 49_780 });
});
