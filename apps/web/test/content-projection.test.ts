import { expect, test } from "vite-plus/test";
import type { LessonBlocks } from "@startodel/core";
import { projectLessonContent } from "../server/mcp/content-projection";

const lesson = {
  title: "Runtime",
  summary: "Review the example.",
  terms: [
    { id: "turn", term: "turn", aliases: ["turns"], definition: "One pass of the event loop." },
  ],
};
const blocks: LessonBlocks = [
  { type: "theory", id: "why", markdown: "Observe the output." },
  { type: "callout", id: "note", variant: "gotcha", markdown: "Read twice." },
  {
    type: "code",
    id: "src",
    title: "source.js",
    language: "js",
    code: "// ```",
    explanation: "Wait one turn.",
  },
  {
    type: "comparison",
    id: "diff",
    labels: "bad-good",
    language: "js",
    before: "a()",
    after: "b()",
  },
  {
    type: "comparison",
    id: "words",
    labels: "before-after",
    language: "text",
    before: "Before prose",
    after: "After prose",
  },
  {
    type: "diagram",
    id: "flow",
    title: "Order",
    source: "graph LR\nA-->B",
    caption: "A precedes B.",
  },
  {
    type: "link",
    id: "ref",
    title: "Reference",
    url: "https://example.com",
    note: "Read section two.",
  },
  { type: "video", id: "clip", title: "Watch", url: "https://youtu.be/abcdef12345" },
  {
    type: "quiz",
    id: "quiz",
    questions: [
      {
        prompt: "What will this print?",
        code: { language: "js", source: "console.log(42); // ```" },
        options: [{ text: "Alpha", feedback: "Alpha runs later." }, { text: "Beta" }],
        correctIndex: 1,
        explanation: "Feedback.",
      },
    ],
  },
];

test("Markdown keeps Block anchors, Quiz answers and code fences intact", () => {
  const view = projectLessonContent(lesson, blocks, { format: "markdown" });
  expect(view).not.toHaveProperty("blocks");
  const document = view.markdown!;
  expect(document).toContain("# Runtime\n\nReview the example.");
  expect([...document.matchAll(/^## .+ \{#([^}]+)\}$/gm)].map((match) => match[1])).toEqual(
    blocks.map((block) => block.id),
  );
  expect(document).toContain("````js\n// ```\n````");
  expect(document).toContain("```mermaid\ngraph LR\nA-->B\n```");
  expect(document).toContain(
    "1. What will this print?\n\n   ````js\n   console.log(42); // ```\n   ````\n\n   - [ ] Alpha\n     Alpha runs later.\n   - [x] Beta",
  );
  for (const text of [
    "Read twice.",
    "Wait one turn.",
    "a()",
    "b()",
    "Before prose",
    "https://example.com",
    "Feedback.",
    "turn (turns) — One pass of the event loop.",
  ])
    expect(document).toContain(text);
});

test("neutral passages stay visible when code is excluded; revisions keep their directions", () => {
  const pair = {
    type: "comparison" as const,
    id: "pair",
    language: "History",
    before: "Discuss.",
    after: "Deferred.",
    beforeTitle: "Agenda",
  };
  const source = {
    ...pair,
    id: "snippet",
    language: " SQL ",
    before: "select 1",
    after: "select 2",
  };
  const items = [pair, source];
  const text = projectLessonContent(lesson, items, {
    format: "markdown",
    exclude: ["code"],
  }).markdown!;
  expect(text).toContain("**Agenda**\n\nDiscuss.\n\n**Text 2**\n\nDeferred.");
  expect(text).not.toContain("select 1");
  const full = projectLessonContent(lesson, [...items, ...blocks], {
    format: "markdown",
  }).markdown!;
  expect(full).toContain("**Before: Agenda**");
  expect(full).toContain("**Before**\n\nBefore prose");
  expect(full).toContain("**Bad**");
});

test("exclusions drop the same field groups from both content formats", () => {
  for (const format of ["json", "markdown"] as const) {
    const view = projectLessonContent(lesson, blocks, {
      format,
      exclude: ["solutions", "code", "links"],
    });
    const text = JSON.stringify(view);
    for (const removed of [
      "correctIndex",
      "Alpha runs later.",
      "[x]",
      "console.log(42)",
      "Feedback.",
      "// ```",
      "a()",
      "b()",
      "A-->B",
      "https://",
    ])
      expect(text).not.toContain(removed);
    for (const kept of [
      "Reference",
      "Read section two.",
      "Before prose",
      "After prose",
      "A precedes B.",
      "What will this print?",
      "Beta",
      "One pass of the event loop.",
    ])
      expect(text).toContain(kept);
  }
});

test("group source appears once per file in Markdown and respects code exclusions", () => {
  const group: LessonBlocks = [
    {
      id: "worker",
      type: "code",
      language: "js",
      runnable: true,
      runtime: "node-26",
      mode: "predict-output",
      prediction: "Which message prints first?",
      expectedOutput: "private-mark",
      entry: "main.js",
      files: [
        { path: "main.js", code: "start()", notes: [{ line: 1, text: "Start a worker." }] },
        { path: "worker.js", code: "work()" },
      ],
    },
  ];
  const view = projectLessonContent(lesson, group, { format: "markdown" });
  expect(view.markdown).toMatch(
    /main\.js.*entry.*start\(\).*Line 1.*Start a worker.*worker\.js.*work\(\)/s,
  );
  for (const format of ["markdown", "json"] as const) {
    const prose = JSON.stringify(
      projectLessonContent(lesson, group, { format, exclude: ["code", "solutions"] }),
    );
    expect(prose).not.toMatch(/start\(\)|work\(\)|private-mark/);
    expect(prose).toContain("predict-output");
    expect(prose).toContain("Which message prints first?");
    expect(prose).toContain("Start a worker.");
  }
});

test("an experiment keeps the action visible when solutions are excluded", () => {
  const example: LessonBlocks = [
    {
      type: "code",
      id: "delay",
      language: "js",
      runnable: true,
      runtime: "node-26",
      mode: "edit-code",
      code: "console.log(60)",
      expectedOutput: "60\n",
      explanation: "Compare two runs.",
      experiment: {
        instructions: "Replace **60** with 0.",
        interpretation: "The argument determines the value.",
      },
    },
  ];
  for (const format of ["json", "markdown"] as const) {
    const full = JSON.stringify(projectLessonContent(lesson, example, { format }));
    expect(full).toContain("The argument determines the value.");
    const redacted = JSON.stringify(
      projectLessonContent(lesson, example, { format, exclude: ["solutions"] }),
    );
    expect(redacted).toContain("Replace **60** with 0.");
    expect(redacted).not.toMatch(/determines|interpretation|expectedOutput/i);
    expect(redacted).toContain("console.log(60)");
  }
});
