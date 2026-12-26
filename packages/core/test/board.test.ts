import { randomUUID } from "node:crypto";
import { expect, test } from "vite-plus/test";
import {
  applyBoardBatch,
  BoardAgentBatch,
  BoardBatch,
  BoardCreate,
  BoardDocument,
  BoardGraphBatch,
  BoardVisual,
  boardMeasureRows,
  boardScaleGeometry,
  boardVisualText,
  boardSnapshot,
  BoardSnapshot,
  canonicalHash,
  undoBoardChange,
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

test("v1 Boards without details retain the original document and public snapshot hashes", () => {
  const { document } = applyBoardBatch(empty, 0, batch(0, node("a")));
  const snapshot = boardSnapshot("Legacy", document);
  expect(canonicalHash(document)).toBe(
    "be7ccf789136427f20f1cd7df28c918f7e82f23596286133018ec3fd3e32721d",
  );
  expect(canonicalHash(snapshot)).toBe(
    "7f30db3424b2ea5cfd74cc5d3111afcbbeb1132ef6fb21a03668a753ea4165fb",
  );
  expect(snapshot.nodes[0]!.content).not.toHaveProperty("details");
});

test("details are strict, bounded literal blocks with stable code whitespace", () => {
  const paragraph = { type: "paragraph", text: "  <strong>text</strong>  " };
  const list = { type: "list", ordered: false, items: ["  one", "two "] };
  const code = { type: "code", language: " c++ ", text: "  return 1;\r\n\t\r" };
  const add = (details: unknown) => ({ ...node("a"), content: { ...content, details } });
  const read = (details: unknown) =>
    applyBoardBatch(empty, 0, batch(0, add(details))).document.nodes[0]!.content.details;
  expect(read([paragraph, list, code])).toEqual([
    { type: "paragraph", text: "<strong>text</strong>" },
    { type: "list", ordered: false, items: ["one", "two"] },
    { type: "code", language: "c++", text: "  return 1;\n\t\n" },
  ]);
  expect(read(Array(8).fill(paragraph))).toHaveLength(8);
  expect(
    read([
      { ...paragraph, text: "a".repeat(1000) },
      { ...list, items: Array(8).fill("a".repeat(200)) },
      { type: "code", text: "a".repeat(1577) + "\n".repeat(23) },
    ]),
  ).toHaveLength(3);
  for (const bad of [
    [],
    Array(9).fill(paragraph),
    [{ type: "html", text: "x" }],
    [{ ...paragraph, source: {} }],
    ...[" ", "x\0", "\ud800", "x".repeat(1001)].map((text) => [{ ...paragraph, text }]),
    ...[[], [" "], ["a".repeat(201)], Array(9).fill("x")].map((items) => [{ ...list, items }]),
    [{ ...list, ordered: "true" }],
    [{ ...code, language: "<script>" }],
    [{ ...code, run: true }],
    ...[
      "\t",
      "x\0",
      "\udfff",
      "x".repeat(1601),
      ...["\n", "\r", "\u2028", "\u2029"].map((newline) => "x" + newline.repeat(24)),
    ].map((text) => [{ ...code, text }]),
  ]) {
    expect(() => batch(0, add(bad))).toThrow();
    expect(() => batch(1, { op: "editEdge", id: "ab", content: { details: bad } })).toThrow();
  }
  expect(() => batch(0, add(null))).toThrow();
  expect(() => batch(0, { ...step, details: [paragraph] })).toThrow();
});

test("the normalized UTF-8 limit includes JSON overhead and cannot bypass batch or Board caps", () => {
  const blocks = Array.from({ length: 3 }, () => ({ type: "paragraph", text: "字".repeat(666) }));
  const last = blocks[2]!;
  last.text += "x".repeat(6144 - Buffer.byteLength(JSON.stringify(blocks)));
  const additions = Array.from({ length: 22 }, (_, i) => ({
    op: "addNode",
    id: "node" + i,
    kind: "step",
    content: { ...content, details: blocks },
  }));
  const agent = (count: number) =>
    BoardAgentBatch.safeParse({
      requestId: randomUUID(),
      baseRevision: 0,
      ops: additions.slice(0, count),
    });
  expect(agent(10).success).toBe(true);
  expect(agent(11).success).toBe(false);
  const ops = additions.map((item) => ({ ...item, x: 0, y: 0 }));
  const first = applyBoardBatch(empty, 0, batch(0, ...ops.slice(0, 10))).document;
  const second = applyBoardBatch(first, 1, batch(1, ...ops.slice(10, 20))).document;
  expect(() => applyBoardBatch(second, 2, batch(2, ...ops.slice(20)))).toThrow(
    "INVALID_GRAPH_OR_LIMIT",
  );
  expect(second.nodes).toHaveLength(20);
  last.text += "x";
  expect(agent(1).success).toBe(false);
  expect(() => batch(0, ops[0])).toThrow();
});

test("an edit inverse without details restores absence across a later move and resize", () => {
  const saved = { ...content, presenterNote: "private" };
  const { document } = applyBoardBatch(
    empty,
    0,
    batch(0, { ...node("a"), content: saved }, node("b"), { ...edge, content: saved }, step),
  );
  const change = (details: unknown) => [
    { op: "editNode", id: "a", content: { details } },
    { op: "editEdge", id: "ab", content: { details } },
  ];
  const details = [{ type: "code", text: "  literal" }];
  const rich = applyBoardBatch(document, 1, batch(1, ...change(details)));
  const prior = JSON.parse(JSON.stringify(rich.inverse));
  expect(JSON.stringify(prior)).not.toMatch(/details|private/);
  const stamps = { editRevisions: { a: 2, ab: 2 }, focusRevision: 1 };
  const size = { width: 380, height: 200 };
  const moved = applyBoardBatch(
    rich.document,
    2,
    batch(1, { op: "moveNode", id: "a", x: 80, y: 0 }, { op: "resizeNode", id: "a", ...size }),
    stamps,
  ).document;
  expect(() => applyBoardBatch(moved, 3, batch(1, ...change(null)), stamps)).toThrow("STALE");
  const restored = undoBoardChange(moved, 3, 2, prior, stamps);
  expect(restored.nodes[0]).toMatchObject({ size, position: { x: 80 } });
  expect(restored.nodes[0]!.content).toStrictEqual(saved);
  expect(restored.edges[0]!.content).toStrictEqual(saved);
  const cleared = applyBoardBatch(moved, 3, batch(2, ...change(null)), stamps);
  expect(cleared.document.nodes[0]!.content).toStrictEqual(saved);
  expect(cleared.document.edges[0]!.content).toStrictEqual(saved);
  const latest = { ...stamps, editRevisions: { a: 4, ab: 4 } };
  expect(() => undoBoardChange(cleared.document, 4, 2, prior, latest)).toThrow("STALE");
  expect(undoBoardChange(cleared.document, 4, 4, cleared.inverse, latest)).toEqual(moved);
});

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
    { op: "editFocusStep", id: "step", index: -1 },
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

test("Board details accept two bounded measurements and leave literal code intact", () => {
  const entry = { label: "Transfer", value: 0.000001, unit: "s", context: "One request" };
  const fact = { type: "measure", variant: "fact", ...entry };
  const pair = {
    type: "measure",
    variant: "pair",
    items: [entry, { ...entry, label: "Cache", value: -2.5 }],
  };
  const bars = {
    type: "measure",
    variant: "bars",
    unit: "ms",
    items: [
      { label: "Lookup", value: 0 },
      { label: "Transfer", value: 29 },
    ],
  };
  const parse = (...details: unknown[]) =>
    BoardAgentBatch.safeParse({
      requestId: randomUUID(),
      baseRevision: 1,
      ops: [{ op: "editNode", id: "a", content: { details } }],
    }).success;
  expect(parse(fact, pair, { type: "code", text: "  console.log(1)" })).toBe(true);
  expect(parse(bars)).toBe(true);
  expect(parse(fact, bars, pair)).toBe(false);
  for (const invalid of [
    { ...fact, variant: "image" },
    { ...fact, html: "<i>" },
    { ...fact, url: "https://example.org" },
    { ...fact, value: "1" },
    { ...fact, value: 1e-7 },
    { ...fact, value: Infinity },
    { ...fact, value: NaN },
    { ...fact, label: "\0" },
    { ...fact, unit: "  " },
    { ...pair, items: [entry] },
    { ...pair, items: [entry, entry] },
    { ...bars, items: [...bars.items, { label: "Write", value: -1 }] },
    { ...bars, items: [...bars.items, { label: "Extra", value: 2, width: "80%" }] },
    { ...bars, items: Array.from({ length: 6 }, (_, i) => ({ label: String(i), value: i })) },
  ])
    expect(parse(invalid)).toBe(false);
  const details = [fact, bars];
  const { document } = applyBoardBatch(
    empty,
    0,
    batch(0, { ...node("a"), content: { ...content, details, presenterNote: "never public" } }),
  );
  expect(boardSnapshot("Measures", document).nodes[0]!.content).toEqual({
    label: content.label,
    explanation: content.explanation,
    details,
  });
});

test("ranked measurements keep ties, zero baselines and exact readings across locales", () => {
  const chart = (a: number, b: number) =>
    BoardVisual.parse({
      type: "measure",
      variant: "bars",
      unit: "ms",
      items: [
        { label: "A", value: a },
        { label: "B", value: b },
      ],
    });
  expect(boardMeasureRows(chart(0, 0)).map((row) => [row.label, row.fraction])).toEqual([
    ["A", 0],
    ["B", 0],
  ]);
  expect(boardMeasureRows(chart(1, 1)).map((row) => [row.label, row.fraction])).toEqual([
    ["A", 1],
    ["B", 1],
  ]);
  expect(boardVisualText(chart(0.000001, 999999999), "en")).toBe(
    "B — 999,999,999 ms\nA — 0.000001 ms",
  );
  expect(boardVisualText(chart(1.25, 2.5), "ru")).toBe("B — 2,5 ms\nA — 1,25 ms");
});

test("the UTF-8 Board budget counts all 36 steps and normalized rich details in Russian and English", () => {
  const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
  const samples = ["Измерение за час. ", "Reading per hour. "].map((phrase) => {
    const paragraph = phrase.repeat(36) + "OK";
    expect(paragraph).toHaveLength(650);
    const entrances = new Set([0, 7, 14, 21, 28]);
    const nodes = Array.from({ length: 36 }, (_, i) => ({
      id: "n" + i,
      kind: "step",
      created: 1,
      position: { x: 320 * i, y: 0, manual: false, changed: 1 },
      content: entrances.has(i)
        ? { ...content, label: "Chapter " + (1 + i / 7) }
        : {
            ...content,
            details: [
              ...[paragraph, paragraph, "A", "B"].map((text) => ({
                type: "paragraph",
                text: " " + text + " ",
              })),
              { type: "code", text: Array(10).fill("read()").join("\r\n") },
              { type: "measure", variant: "fact", label: "Size", value: i, unit: "KB" },
            ],
          },
    }));
    return BoardDocument.parse({
      v: 1,
      nodes,
      edges: nodes.slice(1).map(({ id }, i) => ({
        id: "e" + i,
        kind: "sequence",
        from: "n" + i,
        to: id,
        created: 2,
        content,
      })),
      focusSteps: nodes.map(({ id, content }, i) => ({
        id: "s" + i,
        label: content.label,
        targetId: id,
        created: 3,
      })),
    });
  });
  // Each phrase has the same length. The Russian version has 14 two-byte letters.
  expect(bytes(samples[0]) - bytes(samples[1])).toBe(31 * 2 * 36 * 14);
  for (const doc of samples) {
    const limit = 128 * 1024;
    let remaining = limit - bytes(doc);
    // Fill the normalized payload with ASCII without dropping any steps
    // or exceeding the separate 6 KiB limit on a single item's details.
    for (const item of doc.nodes)
      for (const block of item.content.details ?? []) {
        if (block.type !== "paragraph") continue;
        const add = Math.min(1000 - block.text.length, remaining);
        block.text += "x".repeat(add);
        remaining -= add;
      }
    expect(bytes(BoardDocument.parse(doc))).toBe(limit);
    doc.nodes[0]!.content.explanation += "!";
    expect(bytes(doc)).toBe(limit + 1);
    expect(BoardDocument.safeParse(doc).error?.issues).toMatchObject([{ path: [] }]);
  }
});

test("sequences and relations carry a bounded topology without layout or action fields", () => {
  const steps = {
    type: "sequence",
    variant: "steps",
    items: [{ label: "Open" }, { label: "Read" }],
  };
  const timeline = {
    type: "sequence",
    variant: "timeline",
    spacing: "ordinal",
    events: [
      { at: "09:00", label: "Open" },
      { at: "19:30", label: "Close" },
    ],
  };
  const decision = {
    type: "relation",
    variant: "decision",
    question: "Available?",
    branches: [
      { label: "Yes", text: "Reserve" },
      { label: "No", text: "Wait" },
    ],
  };
  const pipeline = {
    type: "relation",
    variant: "pipeline",
    input: "Raw",
    change: "Filter",
    output: "Clean",
  };
  const group = { type: "relation", variant: "group", category: "Kit", members: ["Pen", "Paper"] };
  const tree = { type: "relation", variant: "hierarchy", parent: "Root", children: ["A", "B"] };
  const parse = (...details: unknown[]) =>
    BoardAgentBatch.safeParse({
      requestId: randomUUID(),
      baseRevision: 0,
      ops: [{ op: "editNode", id: "a", content: { details } }],
    }).success;
  expect(parse(steps, decision)).toBe(true);
  expect(parse(group, tree, pipeline)).toBe(false);
  expect(
    parse(steps, pipeline, {
      type: "measure",
      variant: "fact",
      value: 1,
      unit: "s",
      label: "Time",
    }),
  ).toBe(false);
  const dates = (...times: string[]) => ({
    ...timeline,
    events: times.map((at) => ({ at, label: "Read" })),
  });
  expect(parse(dates("2024-02-29", "2025-01-01"))).toBe(true);
  expect(parse(dates("00:00", "10:00", "11:15", "23:59"))).toBe(true);
  for (const invalid of [
    { ...steps, items: [{ label: "Read" }] },
    { ...steps, items: Array(5).fill({ label: "Read" }) },
    { ...steps, items: [{ label: "Read", x: 2 }, { label: "Write" }] },
    { ...steps, items: [{ label: "Read", text: "a\nb" }, { label: "Write" }] },
    { ...timeline, spacing: "elapsed" },
    { ...timeline, spacing: undefined },
    dates("10:00"),
    dates("10:00", "10:00"),
    dates("12:00", "10:00"),
    dates("09:00", "24:00"),
    dates("2025-02-29", "2025-03-01"),
    dates("10:00", "2025-05-05"),
    dates("01:00", "02:00", "03:00", "04:00", "05:00"),
    { ...decision, question: " " },
    { ...decision, branches: decision.branches.slice(1) },
    {
      ...decision,
      branches: [
        { label: "A", text: "B" },
        { label: " A ", text: "D" },
      ],
    },
    { ...decision, branches: [{ label: "No", action: "save" }, decision.branches[0]] },
    { ...decision, branches: "ABCD".split("").map((label) => ({ label, text: "No" })) },
    { ...pipeline, output: undefined },
    { ...pipeline, change: " " },
    { ...pipeline, arrow: "left" },
    { ...group, members: ["Å", "A\u030a"] },
    { ...group, members: ["A"] },
    { ...group, members: ["A", "B", "C", "D", "E"] },
    { ...tree, children: ["Root", "B"] },
    { ...tree, children: ["A", "A"] },
    { ...tree, children: [tree, "B"] },
    { ...tree, parent: "Z".repeat(49) },
    { ...tree, children: ["A", "B", "C", "D", "E"] },
  ])
    expect(parse(invalid), JSON.stringify(invalid)).toBe(false);
});

test("shares account for the exact stated total, including six-place decimals and empty parts", () => {
  const share = (total: number, ...values: number[]) => ({
    type: "measure",
    variant: "share",
    total,
    unit: "kg",
    items: values.map((value, i) => ({ label: String(i), value })),
  });
  const ok = share(0.3, 0.1, 0.2, 0);
  const parse = (block: unknown) => BoardVisual.safeParse(block).success;
  expect(parse(ok)).toBe(true);
  expect(parse(share(999999999, 999999998.999999, 0.000001, 0, 0, 0))).toBe(true);
  for (const invalid of [
    share(0, 0, 0),
    share(3, -1, 4),
    share(2, 2),
    share(0.3, 0.1, 0.200001),
    share(3, 1, 1),
    share(6, 1, 1, 1, 1, 1, 1),
    share(1, 0.0000001, 0.9999999),
    share(Infinity, Infinity, 1),
    share(1, NaN, 1),
    { ...ok, total: undefined },
    { ...ok, unit: " " },
    {
      ...ok,
      items: [
        { label: "Å", value: 0.1 },
        { label: "A\u030a", value: 0.2 },
      ],
    },
    ...[{ width: 2 }, { color: "red" }, { unit: "lb" }].map((extra) => ({
      ...ok,
      items: [{ ...ok.items[0], ...extra }, ...ok.items.slice(1)],
    })),
  ])
    expect(parse(invalid), JSON.stringify(invalid)).toBe(false);
});

test("scales derive exact positions without inflating zeros or losing small differences", () => {
  expect(
    boardScaleGeometry({
      type: "measure",
      variant: "share",
      total: 0.3,
      unit: "g",
      items: [
        { label: "A", value: 0.1 },
        { label: "B", value: 0 },
        { label: "C", value: 0.2 },
      ],
    }).spans,
  ).toEqual([
    { start: 0, end: 1 / 3 },
    { start: 1 / 3, end: 1 / 3 },
    { start: 1 / 3, end: 1 },
  ]);
  const scale = {
    type: "measure" as const,
    variant: "range" as const,
    min: -12,
    max: 4,
    unit: "°C",
  };
  expect(boardScaleGeometry(scale)).toEqual({ spans: [] });
  expect(boardScaleGeometry({ ...scale, marker: 0, band: { min: -8, max: 4 } })).toEqual({
    spans: [{ start: 0.25, end: 1 }],
    marker: 0.75,
  });
  expect(
    boardScaleGeometry({
      ...scale,
      min: 999999998.999997,
      max: 999999999,
      marker: 999999998.999998,
    }).marker,
  ).toBe(1 / 3);
  expect(boardScaleGeometry({ ...scale, marker: scale.min }).marker).toBe(0);
  expect(boardScaleGeometry({ ...scale, marker: scale.max }).marker).toBe(1);
});

test("ranges reject unordered bounds and off-scale marks, including hidden geometry", () => {
  const scale = { type: "measure", variant: "range", min: -10, max: 5, unit: "°C" };
  const parse = (data: object) => BoardVisual.safeParse({ ...scale, ...data }).success;
  for (const valid of [
    {},
    { marker: 0 },
    { marker: 5 },
    { band: { min: -10, max: 5 } },
    { marker: -10, band: { min: 0, max: 1 } },
  ])
    expect(parse(valid)).toBe(true);
  for (const invalid of [
    { min: 5 },
    { max: -11 },
    { max: Infinity },
    { min: NaN },
    { marker: NaN },
    { marker: 5.000001 },
    { marker: -10.000001 },
    { marker: "1" },
    { unit: "" },
    { color: "#fff" },
    ...[
      { min: 1, max: 1 },
      { min: 3, max: 0 },
      { min: -11, max: 0 },
      { min: 0, max: 6 },
      { min: 0 },
      { min: 0, max: 2, offset: 3 },
    ].map((band) => ({ band })),
  ])
    expect(parse(invalid), JSON.stringify(invalid)).toBe(false);
});

test("accents take one short statement or explicit, distinct, read-only conditions", () => {
  const callout = { type: "accent", variant: "callout", text: "An example." };
  const row = { label: "Proofread", status: "met" };
  const list = { type: "accent", variant: "checklist", items: [row] };
  const parse = (block: unknown) => BoardVisual.safeParse(block).success;
  expect(parse(callout)).toBe(true);
  expect(parse(list)).toBe(true);
  for (const invalid of [
    { ...callout, text: "" },
    { ...callout, text: "x\ny" },
    { ...callout, text: "x".repeat(101) },
    { ...callout, intent: "success" },
    { ...callout, href: "https://example.org" },
    ...[
      [],
      [row, { ...row, label: " Proofread ", status: "unmet" }],
      Array.from({ length: 5 }, (_, i) => ({ ...row, label: String(i) })),
      [{ label: "A" }],
      [{ ...row, status: "done" }],
      [{ ...row, checked: true }],
      [{ ...row, action: "click" }],
    ].map((items) => ({ ...list, items })),
  ])
    expect(parse(invalid), JSON.stringify(invalid)).toBe(false);
});

test("visual roles and headers survive public projection in reading order", () => {
  const examples = [
    [
      {
        type: "measure",
        variant: "share",
        total: 0.3,
        unit: "kg",
        items: [
          { label: "A", value: 0.1 },
          { label: "B", value: 0.2 },
          { label: "C", value: 0 },
        ],
      },
      "total — 0,3 kg\nA — 0,1 kg\nB — 0,2 kg\nC — 0 kg",
    ],
    [
      {
        type: "measure",
        variant: "range",
        min: -4.5,
        max: 5,
        unit: "°C",
        band: { min: -2, max: 3 },
        marker: 0,
      },
      "minimum — -4,5 °C\nmaximum — 5 °C\nband — -2 … 3 °C\nmarker — 0 °C",
    ],
    [{ type: "accent", variant: "callout", text: "A single trial." }, "takeaway — A single trial."],
    [
      { type: "accent", variant: "callout", intent: "caution", text: "<script>" },
      "caution — <script>",
    ],
    [
      {
        type: "accent",
        variant: "checklist",
        items: [
          { label: "A", status: "met" },
          { label: "B", status: "unmet" },
          { label: "C", status: "unknown" },
        ],
      },
      "A — met\nB — unmet\nC — unknown",
    ],
    [
      {
        type: "sequence",
        variant: "steps",
        items: [{ label: "Open" }, { label: "Read", text: "Stop at EOF." }],
      },
      "1. Open\n2. Read — Stop at EOF.",
    ],
    [
      {
        type: "sequence",
        variant: "timeline",
        spacing: "ordinal",
        events: [
          { at: "09:00", label: "Open" },
          { at: "19:30", label: "Close" },
        ],
      },
      "ordinal\n09:00 — Open\n19:30 — Close",
    ],
    [
      {
        type: "relation",
        variant: "decision",
        question: "Available?",
        branches: [
          { label: "Yes", text: "Reserve" },
          { label: "No", text: "Wait" },
        ],
      },
      "Available?\nYes — Reserve\nNo — Wait",
    ],
    [
      { type: "relation", variant: "pipeline", input: "Raw", change: "Filter", output: "Clean" },
      "input — Raw\nchange — Filter\noutput — Clean",
    ],
    [
      { type: "relation", variant: "group", category: "Kit", members: ["Pen", "Paper"] },
      "group — Kit\nPen · Paper",
    ],
    [
      { type: "relation", variant: "hierarchy", parent: "Root", children: ["A", "B"] },
      "parent — Root\nchildren — A · B",
    ],
    [
      { type: "compare", variant: "before-after", before: "File", after: "Link" },
      "before — File\nafter — Link",
    ],
    [
      {
        type: "compare",
        variant: "options",
        items: [
          { label: "Map", text: "Lookup" },
          { label: "Set", text: "Membership" },
        ],
      },
      "Map — Lookup\nSet — Membership",
    ],
    [
      { type: "compare", variant: "tradeoff", benefit: "Speed", limitation: "Cost" },
      "benefit — Speed\nlimitation — Cost",
    ],
    [
      {
        type: "tabular",
        variant: "matrix",
        heading: "Need",
        columns: ["Bus", "Train"],
        rows: [
          {
            label: "Wi-Fi",
            cells: [
              { text: "Yes", tone: "positive" },
              { text: "Sometimes", tone: "caution" },
            ],
          },
        ],
      },
      "Need — Wi-Fi · Bus — Yes · Train — Sometimes",
    ],
    [
      {
        type: "tabular",
        variant: "table",
        heading: "Plan",
        columns: [{ label: "Site" }, { label: "Size", unit: "MB" }],
        rows: [
          { label: "A", values: ["Local", 2.25] },
          { label: "B", values: ["Remote", 0] },
        ],
      },
      "Plan — A · Site — Local · Size (MB) — 2,25\nPlan — B · Site — Remote · Size (MB) — 0",
    ],
    [
      {
        type: "tabular",
        variant: "key-value",
        items: [
          { label: "Type", text: "<script>" },
          { label: "Name", text: "<img>" },
        ],
      },
      "Type — <script>\nName — <img>",
    ],
  ] as const;
  for (const [raw, expected] of examples) {
    const block = BoardVisual.parse(raw);
    expect(boardVisualText(block, "ru")).toBe(expected);
    const details = [block];
    const { document } = applyBoardBatch(
      empty,
      0,
      batch(0, { ...node("a"), content: { ...content, details, presenterNote: "private" } }),
    );
    const snapshot = boardSnapshot("Test", document);
    expect(BoardSnapshot.parse(snapshot).nodes[0]!.content).toEqual({
      label: content.label,
      explanation: content.explanation,
      details,
    });
    expect(boardVisualText(snapshot.nodes[0]!.content.details![0] as BoardVisual, "ru")).toBe(
      expected,
    );
  }
});

test("visual limits are shared across families and tabular data is rectangular with units per column", () => {
  const first = { label: "Å", text: "First" };
  const second = { label: "B", text: "Other" };
  const options = { type: "compare", variant: "options", items: [first, second] };
  const keys = { type: "tabular", variant: "key-value", items: options.items };
  const transition = { type: "compare", variant: "before-after", before: "A", after: "B" };
  const tradeoff = { type: "compare", variant: "tradeoff", benefit: "A", limitation: "B" };
  const row = { label: "X", cells: [{ text: "Yes" }, { text: "No" }] };
  const matrix = {
    type: "tabular",
    variant: "matrix",
    heading: "Rule",
    columns: ["A", "B"],
    rows: [row],
  };
  const table = {
    type: "tabular",
    variant: "table",
    heading: "Stage",
    columns: [{ label: "Time", unit: "ms" }],
    rows: [{ label: "Read", values: [3] }],
  };
  const parse = (...details: unknown[]) =>
    BoardAgentBatch.safeParse({
      requestId: randomUUID(),
      baseRevision: 0,
      ops: [{ op: "editNode", id: "a", content: { details } }],
    }).success;
  expect(parse(matrix, tradeoff)).toBe(true);
  expect(
    parse(table, transition, {
      type: "measure",
      variant: "fact",
      label: "Mass",
      value: 3,
      unit: "kg",
    }),
  ).toBe(false);
  const labels = Array.from("ABCDE", (label) => ({ ...first, label }));
  expect(
    parse({ ...keys, items: labels.slice(0, 4) }, { ...options, items: labels.slice(0, 3) }),
  ).toBe(true);
  for (const block of [
    { ...transition, after: " A " },
    { ...transition, after: "x".repeat(101) },
    { ...transition, url: "https://example.org" },
    { ...tradeoff, benefit: " " },
    { ...tradeoff, limitation: undefined },
    { ...options, items: [first] },
    { ...options, items: labels.slice(0, 4) },
    { ...options, items: [first, { ...second, label: "A\u030a" }] },
    { ...keys, items: [first, first] },
    { ...keys, items: labels },
    { ...keys, items: [{ ...first, action: "open" }] },
    { ...matrix, heading: " " },
    { ...matrix, columns: ["A", " A "] },
    { ...matrix, columns: ["A", "B", "C", "D"] },
    { ...matrix, rows: labels.slice(0, 4).map(({ label }) => ({ ...row, label })) },
    { ...matrix, rows: [row, row] },
    { ...matrix, rows: [{ ...row, cells: [{ text: "Yes" }] }] },
    { ...matrix, rows: [{ ...row, cells: [{ text: "A", tone: "red" }, { text: "B" }] }] },
    { ...matrix, rows: [{ ...row, cells: [{ tone: "positive" }, { text: "B" }] }] },
    { ...table, columns: [{ label: "Time" }] },
    { ...table, heading: "Time (ms)" },
    {
      ...table,
      columns: [...table.columns, { label: "Time (ms)" }],
      rows: [{ label: "Read", values: [3, "fast"] }],
    },
    { ...table, columns: [...table.columns, { label: "X" }, { label: "Y" }] },
    { ...table, rows: [{ label: "Read", values: ["3 s"] }] },
    { ...table, rows: [{ label: "Read", values: [Infinity] }] },
    { ...table, rows: [{ label: "Read", values: [1, 2] }] },
    { ...table, rows: labels.map(({ label }) => ({ label, values: [1] })) },
  ])
    expect(parse(block), JSON.stringify(block)).toBe(false);
});
