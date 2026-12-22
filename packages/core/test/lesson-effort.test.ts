import { expect, test } from "vite-plus/test";
import { lessonEffort, publicLessonBlock, type Block, type PublicBlock } from "@startodel/core";

const words = (n: number) => "слово ".repeat(n);
const minutes = (blocks: PublicBlock[]) => lessonEffort(blocks).minutes;

test("Lesson time rounds 200 prose words per minute upwards with a one-minute minimum", () => {
  expect(lessonEffort([])).toEqual({ minutes: 1, questions: 0 });
  const prose = (n: number): PublicBlock => ({ type: "theory", id: "intro", markdown: words(n) });
  expect(minutes([prose(1)])).toBe(1);
  expect(minutes([prose(400)])).toBe(2);
  expect(minutes([prose(401)])).toBe(3);
});

test("Lesson time includes reading and working through code, resources, Quizzes", () => {
  const question = { prompt: "Which?", options: ["A", "B"] };
  expect(
    minutes([{ type: "code", id: "code", code: "true", language: "js", explanation: words(200) }]),
  ).toBe(2);
  expect(minutes([{ type: "quiz", id: "quiz", questions: [question, question] }])).toBe(3);
  expect(
    minutes([
      { type: "link", id: "link", title: "docs", url: "https://example.org", note: words(100) },
      { type: "video", id: "video", title: "talk", url: "", note: words(50) },
      { type: "callout", id: "tip", variant: "tip", markdown: words(51) },
    ]),
  ).toBe(2);
});

test("Lesson effort counts the Quiz questions a learner works through", () => {
  const question = { prompt: "Which?", options: ["A", "B"] };
  expect(
    lessonEffort([
      { type: "theory", id: "intro", markdown: words(10) },
      { type: "quiz", id: "first", questions: [question, question] },
      { type: "quiz", id: "second", questions: [question] },
    ]),
  ).toEqual({ minutes: 4, questions: 3 });
});

test("Lesson effort reads Blocks stored before validation without their lists", () => {
  const stored = [
    { type: "quiz", id: "quiz" },
    { type: "quiz", id: "open", questions: [{ prompt: "Which?" }] },
  ] as unknown as Block[];
  expect(lessonEffort(stored.map(publicLessonBlock))).toEqual({
    minutes: 2,
    questions: 1,
  });
});

test("study time counts prose Comparison sides and only visible Predictions", () => {
  const comparison = { type: "comparison", before: words(100), after: words(101) };
  expect(lessonEffort([{ ...comparison, language: "text" }]).minutes).toBe(3);
  expect(lessonEffort([{ ...comparison, language: "sql" }]).minutes).toBe(1);
  const code = {
    type: "code",
    runnable: true,
    prediction: "Which line prints?",
    explanation: words(200),
  };
  expect(lessonEffort([code]).minutes).toBe(3);
  expect(lessonEffort([{ ...code, mode: "predict-output" }]).minutes).toBe(3);
  expect(lessonEffort([{ ...code, mode: "run-only" }]).minutes).toBe(2);
  expect(lessonEffort([{ ...code, mode: "edit-code" }]).minutes).toBe(2);
});
