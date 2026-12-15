import { expect, test } from "vite-plus/test";
import { lessonEffort, publicLessonBlock, type Block, type PublicBlock } from "@startodel/core";

const words = (n: number) => "слово ".repeat(n);
const minutes = (blocks: PublicBlock[]) => lessonEffort(blocks).minutes;

test("Lesson time rounds 200 prose words per minute upwards with a one-minute minimum", () => {
  expect(lessonEffort([])).toEqual({ minutes: 1, questions: 0, exercises: 0 });
  const prose = (n: number): PublicBlock => ({ type: "theory", id: "intro", markdown: words(n) });
  expect(minutes([prose(1)])).toBe(1);
  expect(minutes([prose(400)])).toBe(2);
  expect(minutes([prose(401)])).toBe(3);
});

test("Lesson time includes reading and working through code, resources, Quizzes and Exercises", () => {
  const question = { prompt: "Which?", options: ["A", "B"] };
  expect(
    minutes([{ type: "code", id: "code", code: "true", language: "js", explanation: words(200) }]),
  ).toBe(2);
  expect(minutes([{ type: "quiz", id: "quiz", questions: [question, question] }])).toBe(3);
  expect(minutes([{ type: "exercise", id: "try", prompt: words(180), hints: [words(21)] }])).toBe(
    5,
  );
  expect(
    minutes([
      { type: "link", id: "link", title: "docs", url: "https://example.org", note: words(100) },
      { type: "video", id: "video", title: "talk", url: "", note: words(50) },
      { type: "callout", id: "tip", variant: "tip", markdown: words(51) },
    ]),
  ).toBe(2);
});

test("Lesson effort counts the Quiz questions and Exercises a learner works through", () => {
  const question = { prompt: "Which?", options: ["A", "B"] };
  expect(
    lessonEffort([
      { type: "theory", id: "intro", markdown: words(10) },
      { type: "quiz", id: "first", questions: [question, question] },
      { type: "quiz", id: "second", questions: [question] },
      { type: "exercise", id: "try", prompt: "Write it.", hints: [] },
    ]),
  ).toEqual({ minutes: 7, questions: 3, exercises: 1 });
});

test("Exercise v2 uses estimated minutes and ignores text the learner does not read up front", () => {
  const secret = words(400);
  const block = {
    type: "exercise",
    id: "try",
    introduction: words(200),
    statement: {
      goal: words(1),
      requirements: [words(1)],
      examples: [{ input: secret, output: secret }],
      constraints: [],
      estimatedMinutes: 8,
    },
    steps: [
      {
        id: "one",
        instructions: words(1),
        files: [
          { path: "hidden.js", role: "hiddenTest", content: secret },
          { path: "answer.js", role: "solution", content: secret },
        ],
        checks: [{ id: "edge", title: secret, visibility: "hidden", onFail: secret }],
        hints: [{ tier: "nudge", text: secret }],
        explanation: secret,
        rubric: [secret],
      },
    ],
  };
  expect(lessonEffort([block])).toEqual({ minutes: 10, questions: 0, exercises: 1 });
  const { estimatedMinutes: _minutes, ...statement } = block.statement;
  expect(lessonEffort([{ ...block, statement }])).toEqual({
    minutes: 5,
    questions: 0,
    exercises: 1,
  });
});

test("Lesson effort reads Blocks stored before validation without their lists", () => {
  const stored = [
    { type: "quiz", id: "quiz" },
    { type: "quiz", id: "open", questions: [{ prompt: "Which?" }] },
    { type: "exercise", id: "try", prompt: "Write it." },
  ] as unknown as Block[];
  expect(lessonEffort(stored.map(publicLessonBlock))).toEqual({
    minutes: 5,
    questions: 1,
    exercises: 1,
  });
});
