import type { PublicBlock } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { lessonPeek } from "../app/utils/lesson-peek";

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");
const question = (prompt: string) => ({ prompt, options: ["A", "B"] });
const quiz: PublicBlock = {
  type: "quiz",
  id: "check",
  questions: [question("First?"), question("Second?")],
};
const code: PublicBlock = { type: "code", id: "code", code: "true", language: "js" };

test("a Lesson peek is the opening of its first theory Block and one Quiz question", () => {
  const long = words(30);
  const blocks: PublicBlock[] = [
    { type: "callout", id: "why", variant: "tip", markdown: "Why it matters." },
    { type: "theory", id: "idea", markdown: long + "\n\nSecond paragraph.\n\nThird." },
    code,
    { type: "theory", id: "more", markdown: "Later." },
    { type: "quiz", id: "empty", questions: [] },
    quiz,
  ];
  expect(lessonPeek(blocks)).toEqual([
    { type: "theory", id: "idea", markdown: long },
    { type: "quiz", id: "check", questions: [question("First?")] },
  ]);
});

test("a short opening paragraph takes the next one, and no more than two", () => {
  const theory = (markdown: string): PublicBlock => ({ type: "theory", id: "idea", markdown });
  expect(lessonPeek([theory("Short.\n\nAlso short.\n\nThird.")])).toEqual([
    theory("Short.\n\nAlso short."),
  ]);
  expect(lessonPeek([theory("\nOnly one.\n")])).toEqual([theory("Only one.")]);
});

test("a Lesson without a Quiz shows its first code example, and an empty Lesson shows nothing", () => {
  const theory: PublicBlock = { type: "theory", id: "idea", markdown: "Read this." };
  expect(lessonPeek([theory, code, { ...code, id: "again" }])).toEqual([theory, code]);
  expect(lessonPeek([quiz])).toEqual([{ ...quiz, questions: [question("First?")] }]);
  expect(lessonPeek([])).toEqual([]);
});
