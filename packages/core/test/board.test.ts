import { randomUUID } from "node:crypto";
import { expect, test } from "vite-plus/test";
import {
  applyBoardBatch,
  BoardBatch,
  BoardCreate,
  BoardDocument,
  BoardGraphBatch,
  boardSnapshot,
  BoardSnapshot,
} from "@startodel/core";

const empty = BoardDocument.parse({ v: 1, nodes: [], edges: [], focusSteps: [] });
const content = {
  label: "Read code",
  explanation: "Follow the entry point",
  evidence: { kind: "editorial" },
};
const node = (id: string) => ({ op: "addNode", kind: "step", id, x: 10, y: 0, content });
const edge = { op: "addEdge", id: "ab", from: "a", to: "b", kind: "parallel", content };
const step = { op: "addFocusStep", id: "step", targetId: "ab", label: "Check the link" };
const batch = (baseRevision: number, ...ops: unknown[]) =>
  BoardGraphBatch.parse({ requestId: randomUUID(), baseRevision, ops });

test("Board evidence distinguishes sourced claims from editorial notes on both nodes and edges", () => {
  const source = {
    kind: "git",
    repository: "startodel/startodel",
    path: "docs/CONTEXT.md",
    commit: "a".repeat(40),
    line: 1,
  };
  for (const action of [node("a"), edge]) {
    const write = (evidence: unknown) => batch(0, { ...action, content: { ...content, evidence } });
    for (const kind of ["observation", "instruction"]) {
      expect(() => write({ kind, source })).not.toThrow();
      expect(() => write({ kind })).toThrow();
      for (const path of ["../secret", "/absolute", "dir\\file", "a//b"])
        expect(() => write({ kind, source: { ...source, path } })).toThrow();
    }
    expect(() => write({ kind: "editorial", source })).toThrow();
  }
});

test("Board web citations accept dated research without any repository reference", () => {
  const citation = {
    kind: "web",
    date: "2026-02-28",
    url: "https://example.org/jobs?area=dev#data",
    locator: "Table 2",
  };
  for (const action of [node("a"), edge]) {
    const write = (source: unknown) =>
      batch(0, {
        ...action,
        content: {
          ...content,
          presenterNote: "Ask for another example",
          evidence: { kind: "observation", source },
        },
      });
    expect(() => write(citation)).not.toThrow();
    for (const change of [
      { date: undefined },
      { date: "2026-02-29" },
      { locator: "x".repeat(161) },
      { url: "javascript:alert(1)" },
      { url: "data:text/plain,x" },
      { url: "file:///tmp/source" },
      { url: "//example.org" },
      { url: "https://bad host" },
      { url: "https://user:secret@example.org/" },
      { url: "https://example.org/" + "x".repeat(2048) },
      { repository: "org/name" },
    ])
      expect(() => write({ ...citation, ...change })).toThrow();
  }
});

test("Board writes reject unsupported versions, forged state and out-of-bounds input", () => {
  expect(BoardDocument.safeParse({ ...empty, v: 2 }).success).toBe(false);
  for (const name of [" ", "a".repeat(101), "a\0b", "\udfff"])
    expect(BoardCreate.safeParse({ name, requestId: randomUUID() }).success).toBe(false);
  for (const invalid of [
    { manual: true },
    { created: 1 },
    { y: -50001 },
    { id: "__proto__" },
    { userId: randomUUID() },
  ])
    expect(() => batch(0, { ...node("a"), ...invalid })).toThrow();
  expect(() => batch(0, { op: "replace", document: empty })).toThrow();
  expect(() => batch(0, { op: "setCamera", x: 1 })).toThrow();
  expect(() => batch(0, ...Array(33).fill(node("a")))).toThrow();
  const nodes = Array.from({ length: 80 }, (_, i) => ({
    id: "n" + i,
    kind: "step",
    content,
    position: { x: 0, y: 0, manual: false, changed: 1 },
    created: 1,
  }));
  const full = BoardDocument.parse({ ...empty, nodes });
  expect(() => applyBoardBatch(full, 1, batch(1, node("overflow")))).toThrow(
    "INVALID_GRAPH_OR_LIMIT",
  );
  const long = { ...content, explanation: "界".repeat(400) };
  const edges = Array.from({ length: 160 }, (_, i) => ({
    id: "e" + i,
    from: "n0",
    to: "n1",
    kind: "sequence",
    content: long,
    created: 1,
  }));
  expect(BoardDocument.safeParse({ ...full, edges }).success).toBe(false);
});

test("rename is the sole operation and shares normalized Board creation names", () => {
  const write = (...ops: unknown[]) =>
    BoardBatch.parse({ requestId: randomUUID(), baseRevision: 0, ops });
  const rename = (name: string) => ({ op: "renameBoard", name });
  expect(write(rename("  Схема  ")).ops).toEqual([rename("Схема")]);
  for (const name of [" ", "a".repeat(101), "a\0b", "\udfff"])
    expect(() => write(rename(name))).toThrow();
  for (const ops of [
    [rename("A"), rename("B")],
    [node("a"), rename("B")],
    [rename("B"), node("a")],
    [{ ...rename("A"), nameRevision: 1 }],
    [{ ...rename("A"), userId: randomUUID() }],
  ])
    expect(() => write(...ops)).toThrow();
});

test("Board references must exist at the base or earlier in this batch", () => {
  const { document: graph } = applyBoardBatch(empty, 0, batch(0, node("a"), node("b"), edge, step));
  expect(graph.edges[0]?.kind).toBe("parallel");
  expect(() => applyBoardBatch(empty, 0, batch(0, edge))).toThrow("MISSING_TARGET");
  expect(() => applyBoardBatch(graph, 1, batch(0, { ...edge, id: "ab2" }))).toThrow("STALE");
  expect(() => applyBoardBatch(graph, 1, batch(2, node("c")))).toThrow("FUTURE_BASE");
  expect(() => applyBoardBatch(graph, 1, batch(1, node("ab")))).toThrow("DUPLICATE_ID");
  expect(() => applyBoardBatch(graph, 1, batch(1, { ...edge, id: "aa", to: "a" }))).toThrow(
    "INVALID_GRAPH_OR_LIMIT",
  );
  const { document: later } = applyBoardBatch(graph, 1, batch(1, { ...step, id: "s2" }));
  expect(() => applyBoardBatch(later, 2, batch(1, { ...step, id: "s3" }))).toThrow("STALE");
  expect(graph.focusSteps).toHaveLength(1);
});

test("undo is a standalone positive revision, with no supplied actor or inverse", () => {
  const change = { requestId: randomUUID(), baseRevision: 7 };
  const undo = { op: "undo", targetRevision: 3 };
  expect(BoardBatch.parse({ ...change, ops: [undo] }).ops).toEqual([undo]);
  for (const ops of [
    [node("a"), undo],
    [undo, { op: "renameBoard", name: "B" }],
    [undo, undo],
    [{ ...undo, targetRevision: 0 }],
    [{ ...undo, targetRevision: 1.5 }],
    [{ ...undo, boardId: randomUUID() }],
    [{ ...undo, inverse: [] }],
  ])
    expect(BoardBatch.safeParse({ ...change, ops }).success).toBe(false);
  expect(BoardBatch.safeParse({ ...change, ops: [undo], actor: "session" }).success).toBe(false);
});

test("a Board version has its own strict graph schema and no private identifiers or sources", () => {
  const hidden = "neverpublic";
  const evidence = {
    kind: "instruction",
    source: {
      kind: "web",
      url: "https://example.org/" + hidden,
      date: "2026-12-01",
      locator: hidden,
    },
  };
  const secret = { ...content, presenterNote: hidden, evidence };
  const { document } = applyBoardBatch(
    empty,
    0,
    batch(
      0,
      { ...node(hidden), content: secret },
      node("b"),
      { ...edge, from: hidden, content: secret },
      { ...step, id: hidden + "step" },
    ),
  );
  const snapshot = boardSnapshot("Plan", document);
  const plain = { label: content.label, explanation: content.explanation };
  expect(snapshot).toEqual({
    v: 1,
    name: "Plan",
    nodes: ["n0", "n1"].map((id) => ({
      id,
      kind: "step",
      position: { x: 10, y: 0 },
      content: plain,
    })),
    edges: [{ id: "e0", from: "n0", to: "n1", kind: "parallel", content: plain }],
    steps: [{ id: "s0", label: step.label, targetId: "e0" }],
  });
  expect(JSON.stringify(snapshot)).not.toContain(hidden);
  for (const extra of [
    { userId: hidden },
    { edges: [{ ...snapshot.edges[0], content: secret }] },
    { nodes: [{ ...snapshot.nodes[0], position: document.nodes[0]!.position }] },
  ])
    expect(BoardSnapshot.safeParse({ ...snapshot, ...extra }).success).toBe(false);
});

test("strict patches guard existing sources, note privacy, endpoints and step order", () => {
  const edit = { op: "editNode", id: "a", content: { label: "Revised" } };
  for (const invalid of [
    { op: "editNode", id: "a" },
    { ...edit, kind: "unknown" },
    { ...edit, created: 9 },
    { ...edit, content: { label: " " } },
    { ...edit, content: { presenterNote: null } },
    { ...edit, content: { evidence: { kind: "instruction" } } },
    { op: "editEdge", id: "ab" },
    { op: "editFocusStep", id: "step", index: 32 },
    { op: "removeNode", id: "a", cascade: true },
    { op: "removeEdge", id: "ab", force: true },
  ])
    expect(() => batch(0, invalid)).toThrow();
  const evidence = {
    kind: "observation",
    source: { kind: "web", url: "https://example.org", date: "2026-01-02" },
  };
  const { document } = applyBoardBatch(
    empty,
    0,
    batch(
      0,
      { ...node("a"), content: { ...content, evidence, presenterNote: "secret" } },
      node("b"),
      edge,
      step,
    ),
  );
  const result = applyBoardBatch(
    document,
    1,
    batch(1, edit, { op: "moveNode", id: "a", x: 23, y: 25 }),
  );
  expect(result.document.nodes[0]).toMatchObject({
    content: { ...content, label: "Revised", evidence, presenterNote: "secret" },
    position: { x: 23, y: 25 },
  });
  expect(JSON.stringify(result.inverse)).not.toContain("secret");
  for (const op of [
    { op: "editEdge", id: "ab", from: "b" },
    { op: "editFocusStep", id: "step", index: 1 },
  ])
    expect(() => applyBoardBatch(document, 1, batch(1, edit, op))).toThrow(
      "INVALID_GRAPH_OR_LIMIT",
    );
  expect(() =>
    applyBoardBatch(document, 1, batch(1, edit, { op: "editEdge", id: "ab", to: "missing" })),
  ).toThrow("MISSING_TARGET");
  expect(document.nodes[0]?.content.label).toBe(content.label);
});

test("only bounded whole dimensions are accepted on a Session resize", () => {
  const size = { width: 400, height: 210 };
  const op = { op: "resizeNode", id: "a", ...size };
  for (const change of [
    { width: 191 },
    { height: 95 },
    { width: 1025 },
    { height: 769 },
    { width: 200.5 },
    { height: "210" },
    { height: undefined },
    { x: 1 },
    { sizeChanged: 1 },
    { content },
  ])
    expect(() => batch(1, { ...op, ...change })).toThrow();
  for (const dims of [
    { width: 192, height: 96 },
    { width: 1024, height: 768 },
  ])
    expect(() => batch(1, { ...op, ...dims })).not.toThrow();
  expect(() => batch(1, { ...node("a"), size })).toThrow();
  expect(() => batch(1, { op: "editNode", id: "a", content, size })).toThrow();
  const original = applyBoardBatch(empty, 0, batch(0, node("a"))).document;
  expect(original.nodes[0]).not.toHaveProperty("size");
  const remove = { op: "removeNode", id: "a" };
  for (const ops of [
    [op, op],
    [op, remove],
    [remove, op],
  ])
    expect(() => applyBoardBatch(original, 1, batch(1, ...ops))).toThrow();
  expect(() => applyBoardBatch(empty, 0, batch(0, node("a"), op))).toThrow("STALE");
  const { document, inverse } = applyBoardBatch(original, 1, batch(1, op));
  expect(document.nodes[0]).toEqual({ ...original.nodes[0], size, sizeChanged: 2 });
  expect(inverse.before).toEqual([{ op: "resizeNode", item: { id: "a" } }]);
  expect(boardSnapshot("Board", document).nodes[0]).toEqual({
    ...boardSnapshot("Board", original).nodes[0],
    size,
  });
  for (const action of [op, remove])
    expect(() => applyBoardBatch(document, 2, batch(1, action))).toThrow("STALE");
});
