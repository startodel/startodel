import { exerciseV2 } from "./exercise-v2";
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
  {
    type: "exercise",
    id: "try",
    prompt: "Run the example.",
    starterCode: "start()",
    language: "js",
    solution: "finish()",
    hints: ["Use a timer."],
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
    "start()",
    "finish()",
    "Use a timer.",
    "turn (turns) — One pass of the event loop.",
  ])
    expect(document).toContain(text);
});

test("exclusions drop the same field groups from both content formats", () => {
  for (const format of ["json", "markdown"] as const) {
    const view = projectLessonContent(lesson, blocks, {
      format,
      exclude: ["solutions", "starterCode", "code", "links"],
    });
    const text = JSON.stringify(view);
    for (const removed of [
      "correctIndex",
      "Alpha runs later.",
      "[x]",
      "console.log(42)",
      "Feedback.",
      "finish()",
      "start()",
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
      "Use a timer.",
      "One pass of the event loop.",
    ])
      expect(text).toContain(kept);
  }
  expect(
    projectLessonContent(lesson, blocks, { exclude: ["starterCode"] }).blocks?.at(-1),
  ).toMatchObject({ solution: "finish()" });
  expect(
    projectLessonContent(lesson, blocks, { exclude: ["solutions"] }).blocks?.at(-1),
  ).toMatchObject({ starterCode: "start()" });
});

test("Track content preserves the legacy flag in JSON and omits the requirement in Markdown", () => {
  const exercise = {
    type: "exercise" as const,
    id: "predict",
    prompt: "What prints first?",
    solution: "42",
    requiredForPracticeCompletion: true,
  };
  for (const kind of [undefined, "predict", "explain"] as const) {
    const blocks = [{ ...exercise, ...(kind && { kind }) }];
    for (const exclude of [undefined, ["solutions"] as const]) {
      const options = { exclude: exclude ? [...exclude] : undefined };
      expect(projectLessonContent(lesson, blocks, options).blocks).toMatchObject([
        { kind: kind ?? "write", requiredForPracticeCompletion: true },
      ]);
      const { markdown } = projectLessonContent(lesson, blocks, { ...options, format: "markdown" });
      expect(markdown).toContain(`**Kind**: ${kind ?? "write"}`);
      expect(markdown).not.toContain("Required for practice completion");
    }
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

test("Exercise v2 exports carry visible files and checks without disclosing author fields", () => {
  for (const format of ["json", "markdown"] as const) {
    const read = projectLessonContent(lesson, [exerciseV2], { format, exclude: ["solutions"] });
    const body = JSON.stringify(read);
    expect(body).toContain("Correct the increment.");
    expect(body).toContain("Increments two");
    expect(body).toContain("inc.test.js");
    expect(body).not.toContain("private-");
    const omitted = projectLessonContent(lesson, [exerciseV2], {
      format,
      exclude: ["solutions", "code", "starterCode"],
    });
    expect(JSON.stringify(omitted)).not.toMatch(/inc\.js|fixture\.js|inc\.test\.js|private-/);
  }
});
