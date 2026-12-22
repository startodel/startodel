import { expect, test } from "vite-plus/test";
import { lessonStructure, type LessonBlocks } from "@startodel/core";

const theory = { id: "intro", type: "theory" as const, markdown: "Observe the queue." };
const code = {
  id: "demo",
  type: "code" as const,
  language: "js",
  code: "console.log(1)",
  runnable: true,
  runtime: "node-26" as const,
};
const tip = {
  id: "tip",
  type: "callout" as const,
  variant: "tip" as const,
  markdown: "Trace the front.",
};
const quiz = {
  id: "quiz",
  type: "quiz" as const,
  questions: [{ prompt: "Which first?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
};

test("count repeated openings and endings across different Lesson lengths without a verdict", () => {
  const predict = { ...code, prediction: "What prints?" };
  const lessons = Array.from({ length: 60 }, (_, i) => ({
    blocks: [
      theory,
      predict,
      ...(i < 23 ? [{ ...predict, mode: "predict-output" as const, id: "second" }] : []),
      ...(i < 46 ? [quiz] : []),
      tip,
      { ...theory, id: "end" },
    ],
  }));
  const result = lessonStructure([
    { lessons: lessons.slice(0, 30) },
    { lessons: lessons.slice(30) },
  ]);
  expect(result).toMatchObject({
    lessons: 60,
    distinctSequences: 3,
    blockCounts: { theory: 120, comparison: 0, code: 83, quiz: 46, callout: 60 },
    runnableModes: { "predict-output": 83, "edit-code": 0, "run-only": 0 },
  });
  expect(result.repeatedOpenings).toContainEqual({ sequence: ["theory"], count: 60 });
  expect(result.repeatedEndings).toContainEqual({ sequence: ["callout:tip", "theory"], count: 60 });
  expect(result.repeatedEndings).toContainEqual({
    sequence: ["quiz", "callout:tip", "theory"],
    count: 46,
  });
  expect(lessonStructure([{ lessons: [...lessons].reverse() }])).toEqual(result);
});

test("explicit modes override hidden prompts, a group counts once, and plain examples have no mode", () => {
  const blocks: LessonBlocks = [
    { ...code, runnable: false, runtime: undefined },
    { ...code, id: "legacy" },
    { ...code, id: "edit", mode: "edit-code", prediction: "Hidden" },
    { ...code, id: "missing", mode: "predict-output" },
    {
      type: "code",
      language: "js",
      id: "pair",
      mode: "run-only",
      runnable: true,
      runtime: "node-26",
      entry: "one.js",
      files: [
        { path: "one.js", code: "import './two.js'" },
        { path: "two.js", code: "console.log(2)" },
      ],
    },
  ];
  expect(lessonStructure([{ lessons: [{ blocks }, { blocks: [] }] }])).toMatchObject({
    lessons: 2,
    blockCounts: { code: 5 },
    distinctSequences: 1,
    runnableModes: { "predict-output": 1, "edit-code": 2, "run-only": 1 },
    repeatedOpenings: [],
    repeatedEndings: [],
  });
});
