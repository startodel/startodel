import { expect, test } from "vite-plus/test";
import { projectReviewLesson, type Block } from "@startodel/core";

function review(...blocks: unknown[]) {
  return projectReviewLesson(
    {
      id: "lesson",
      topicId: "topic",
      position: 0,
      language: "en",
      title: "Lesson",
      revision: 1,
      terms: [],
      blocks: blocks as Block[],
    },
    "en",
  );
}

test("Code Block dialogs resolve legacy modes and distinguish code from paired passages", () => {
  const program = {
    type: "code",
    language: "js",
    code: "run()\r\n",
    explanation: "Normal lead",
    runnable: true,
    runtime: "node-26",
  };
  const pair = { type: "comparison", before: "a", after: "b" };
  const { reading } = review(
    { ...program, id: "legacy" },
    { ...program, id: "edit", mode: "edit-code", prediction: "HiddenIgnored" },
    { type: "code", id: "plain", title: "Plain", language: "js", code: "read()" },
    { ...pair, id: "text", language: "text" },
    { ...pair, id: "code", language: "js", after: "b\n" },
  );
  expect(reading.blocks.map((b) => b.fields)).toEqual([
    { language: "js", mode: "edit-code", code: "run()", explanation: "Normal lead" },
    { language: "js", mode: "edit-code", code: "run()", explanation: "Normal lead" },
    { title: "Plain", language: "js", code: "read()" },
    { labels: "paired", before: "a", after: "b" },
    { labels: "before-after", language: "js", before: "a", after: "b" },
  ]);
});

test("preserves visible labels, inline and fenced examples without Markdown destinations", () => {
  const markdown = [
    "Worked **answer** and `result` [reference][ref].",
    "",
    '![Visible image](https://example.org/Hidden "Hidden title")',
    "",
    "~~~js HiddenFence",
    "console.log(42)",
    "~~~",
    "",
    '[ref]: https://example.org/HiddenLink "Hidden ref"',
  ].join("\n");
  const { reading } = review({ id: "lesson", type: "theory", markdown });
  expect(reading.blocks[0]!.fields.markdown).toContain("Worked answer and result reference.");
  expect(reading.blocks[0]!.fields.markdown).toContain("Visible image");
  expect(reading.blocks[0]!.fields.markdown).toContain("console.log(42)");
  expect(JSON.stringify(reading)).not.toContain("Hidden");
});

test("supports simple labeled edges, refuses other Mermaid instead of exposing source", () => {
  const diagram = { type: "diagram", id: "chart", title: "Flow", caption: "A visible description" };
  const graph = review({
    ...diagram,
    source: 'graph TD\nHidden -->|leads   to| B[The  finish]\nStart --> Hidden["Middle"]',
  });
  expect(graph.reading.blocks[0]!.fields.source).toBe(
    "Middle → leads to → The finish\nStart → Middle",
  );
  for (const line of [
    'click B "https://example.com/Hidden"',
    "style B fill:Hidden",
    "accDescr: Hidden",
    "A[Hidden] --> B",
    "classDef Hidden color:red",
  ]) {
    const { reading, source } = review({
      ...diagram,
      source: "flowchart LR\nA[Start] --> B[End]\n" + line,
    });
    expect(reading.blocks[0]!.fields).toEqual({ title: diagram.title, caption: diagram.caption });
    expect(source.unsupportedDiagrams).toEqual([reading.blocks[0]!.ref]);
  }
  expect(() => review({ ...diagram, source: "%%{init: Hidden}%%\ngraph LR\nA --> B" })).toThrow(
    "Unsupported Lesson Block",
  );
});

test("rejects unknown shapes, private payloads and ambiguous references without echoing them", () => {
  const block = { type: "theory", id: "one", markdown: "Safe" };
  for (const item of [
    { ...block, type: "future", secret: "Hidden" },
    { ...block, onFail: "Hidden" },
    { ...block, markdown: { tests: "Hidden" } },
    { type: "exercise", solution: "Hidden" },
  ])
    expect(() => review(item)).toThrow("Unsupported Lesson Block");
  expect(() => review(block, block)).toThrow("Duplicate Lesson Block");
});

test("uses browser list counters with independent nested starts, resets and interruptions", () => {
  const markdown = [
    "10. Open",
    "",
    "    3. Nested",
    "    9. More",
    "47. Close",
    "",
    "Break",
    "",
    "0) Zero",
    "   - A",
    "   - B",
    "2) Done",
  ].join("\n");
  const { reading } = review({ id: "list", type: "theory", markdown });
  expect(reading.blocks[0]!.fields.markdown).toBe(
    "10. Open\n  3. Nested\n  4. More\n11. Close\nBreak\n0. Zero\n  • A\n  • B\n1. Done",
  );
});

test("accepts only the reader's supported flowchart syntax and edge budget", () => {
  const draw = (body: string) =>
    review({
      type: "diagram",
      id: "diagram",
      title: "Steps",
      caption: "Order",
      source: "flowchart LR\n" + body,
    });
  const chain = (edges: number) =>
    Array.from({ length: edges + 1 }, (_, i) => "A" + i).join(" --> ");
  expect(draw(chain(100)).reading.blocks[0]!.fields.source!.split("\n")).toHaveLength(100);
  expect(draw('A[Начало] --> B["queue.pop()"]').reading.blocks[0]!.fields.source).toBe(
    "Начало → queue.pop()",
  );
  expect(draw('A[Input] --> B("-2")').reading.blocks[0]!.fields.source).toBe("Input → ⟮-2⟯");
  expect(draw("A01[Start]\t-->\t|next| B_2[End]").reading.blocks[0]!.fields.source).toBe(
    "Start → next → End",
  );
  for (const body of [
    "A --!> B",
    "A --> B_2[End] extra",
    "A[Input] --> B(-2)",
    "A[Input] --> B(-pending)",
    "A[Input] --> B( -2)",
    "A[Начало] --> B[queue.pop()]",
    "A[/slash] --> B",
    "A[/slash/] --> B",
    "style --> B",
    "A --> graph",
    "x-->A",
    "A --> B[direction TB]",
    'A["direction LR"] --> B',
    "A -->|direction BT| B",
    "A --> click",
    chain(101),
    "A --> B\n".repeat(101),
  ]) {
    const { reading, source } = draw(body);
    expect.soft(reading.blocks[0]!.fields, body).toEqual({ title: "Steps", caption: "Order" });
    expect.soft(source.unsupportedDiagrams, body).toEqual([reading.blocks[0]!.ref]);
  }
});

test("preserves diagram structure for freshness independently of hidden node names", () => {
  const graph = (body: string) =>
    review({
      type: "diagram",
      id: "chart",
      title: "Steps",
      caption: "Order",
      source: "flowchart " + body,
    });
  const loop = graph("LR\nA[Start] --> A");
  expect(graph("LR\n%% Hidden\nOther[Start] --> Other")).toEqual(loop);
  for (const changed of [graph("LR\nA[Start] --> B[Start]"), graph("TD\nA[Start] --> A")]) {
    expect(changed.reading).not.toEqual(loop.reading);
  }
});

test("image spans retain the reader's label text and their own boundaries", () => {
  const read = (markdown: string) => review({ id: "images", type: "theory", markdown });
  const first = read("![10](https://example.org/a)![21](https://example.org/b)");
  const changed = read("![102](https://example.org/a)![1](https://example.org/b)");
  const label = read("![20](https://example.org/a)![11](https://example.org/b)");
  for (const other of [changed, label]) {
    expect(other.reading).not.toEqual(first.reading);
    expect(other.structure).not.toBe(first.structure);
  }
  expect(
    read('![**10**](https://example.org/new "Hidden")![`21`](https://example.org/else)'),
  ).toEqual(first);
  expect(read("![](https://example.org/a)10").reading).not.toEqual(
    read("![10](https://example.org/a)").reading,
  );
  const nested = read(
    "![A [B](https://example.org/Hidden) &amp; ![C](https://example.org/Hidden)](https://example.org/Hidden)",
  );
  expect(nested.reading.blocks[0]!.fields.markdown).toContain("Image: A B & C");
  expect(JSON.stringify(nested)).not.toContain("Hidden");
});

test("projects sequence aliases and rejects partial, ambiguous or hidden diagram syntax", () => {
  const draw = (body: string) =>
    review({
      type: "diagram",
      id: "diagram",
      title: "Work",
      caption: "Send then receive.",
      source: "sequenceDiagram\n" + body,
    });
  const sequence = draw(
    "participant Hidden as Worker\n%% Secret\nParent->>Hidden: Start\nHidden-->>Parent: Done",
  );
  expect(sequence.reading.blocks[0]!.fields).toMatchObject({
    participants: "Worker\nParent",
    source: "Parent → Worker: Start\nWorker ⇢ Parent: Done",
  });
  expect(JSON.stringify(sequence)).not.toMatch(/Hidden|Secret/);
  expect(
    draw("participant A as   New worker\nA ->> B :   Step 1: send").reading.blocks[0]!.fields
      .source,
  ).toBe("New worker → B: Step 1: send");
  for (const body of [
    "participant A as   Worker #Secret\nA->>B: Begin",
    "A->>B:   Start #Secret",
    "A->>B:   ",
    "A->>B: Start\nNote over B: Secret",
    "A->>B: Start\nB-->>A: wrap:Secret",
    "A->>B: Start\nB-->>A: Done #Secret",
    "participant A as B\nA->>B: Secret",
    "A->>B: Secret\nparticipant B as Worker",
    "Note->>B: Secret",
    "A->>B: Secret\n".repeat(101),
  ]) {
    const result = draw(body);
    expect(result.source.unsupportedDiagrams).toEqual([result.reading.blocks[0]!.ref]);
    expect(JSON.stringify(result)).not.toContain("Secret");
  }
});

test("prediction hides leads and every trace without hiding authored source", () => {
  const file = {
    code: "run()\r\n",
    notes: [{ line: 1, text: "Visible **note** [label](https://example.org/Hidden)" }],
  };
  const program = { type: "code", language: "js", runtime: "node-26", runnable: true };
  const group = {
    ...program,
    entry: "start.js",
    files: [
      { ...file, path: "other.js" },
      { path: "start.js", code: "begin()" },
    ],
  };
  const result = review(
    { ...program, ...file, id: "single" },
    { ...group, id: "predict", prediction: "What happens?", explanation: "Hidden" },
  );
  const [single, predict] = result.reading.blocks;
  expect(single!.fields["notes[0].text"]).toBe("Visible note label");
  expect(predict!.fields).toMatchObject({
    mode: "predict-output",
    prediction: "What happens?",
    "files[0].code": "run()",
    "files[1].code": "begin()",
  });
  expect(JSON.stringify(predict)).not.toMatch(/notes|Visible/);
  expect(JSON.stringify(result)).not.toContain("Hidden");
  expect(() =>
    review({
      ...group,
      id: "bad",
      files: [{ ...group.files[0], role: "solution" }, group.files[1]],
    }),
  ).toThrow("Unsupported Lesson Block");
});
