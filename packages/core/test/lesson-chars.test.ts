import { expect, test } from "vite-plus/test";
import {
  applyBlockPatch,
  Block,
  BlockPatchSet,
  blockCharChange,
  lessonCharChange,
  lessonCharCounts,
  lessonSizeWarnings,
  lessonTextLength,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
} from "@startodel/core";

const quiz = {
  type: "quiz",
  id: "q",
  title: "Check",
  questions: [
    { prompt: "Now?", options: ["Yes", "No"], correctIndex: 0 },
    {
      prompt: "Later?",
      options: ["Queue", "Stack", "Heap"],
      correctIndex: 0,
      explanation: "Because",
    },
  ],
};

test("prose and Code Block source are counted separately", () => {
  const code = "// keep this comment\nconst n = 1";
  const blocks = [
    { type: "code", id: "sample", language: "js", title: "timers.js", code, explanation: "Why" },
    { type: "theory", id: "note", markdown: "See `const n = 1` in the example." },
    {
      type: "exercise",
      id: "try",
      prompt: "Change it.",
      starterCode: "// starter\nlet n = 1",
      solution: "let n = 2",
      hints: ["Look at n"],
    },
    { type: "comparison", id: "diff", before: "let n = 1", after: "let n = 2", language: "js" },
  ];
  const counts = lessonCharCounts(blocks);
  expect(counts.codeChars).toBe(code.length);
  expect(counts.textChars).toBe(
    "timers.js".length +
      "Why".length +
      "See `const n = 1` in the example.".length +
      "Change it.".length +
      "// starter\nlet n = 1".length +
      "let n = 2".length +
      "Look at n".length +
      "let n = 1".length +
      "let n = 2".length,
  );
  expect(lessonTextLength(blocks)).toBe(counts.textChars);
  expect(lessonSizeWarnings(blocks)).toEqual([]);
});

test("code length warns on its own and stays silent at the maximum", () => {
  const code = "x".repeat(MAX_LESSON_CODE_LENGTH);
  expect(lessonSizeWarnings([{ type: "code", id: "sample", language: "js", code }])).toEqual([]);
  expect(
    lessonSizeWarnings([
      { type: "code", id: "sample", language: "js", code: code + "//" },
      { type: "theory", id: "note", markdown: "Short." },
    ]),
  ).toEqual([expect.stringContaining(`${MAX_LESSON_CODE_LENGTH + 2} characters of code`)]);
  expect(
    lessonSizeWarnings([
      { type: "theory", id: "long", markdown: "y".repeat(MAX_LESSON_TEXT_LENGTH + 1) },
    ]),
  ).toEqual([expect.stringContaining(`${MAX_LESSON_TEXT_LENGTH + 1} characters of text`)]);
});

test("a char change reports before, after and delta, and a missing Block is zero", () => {
  const before = lessonCharCounts([quiz]);
  const after = lessonCharCounts([
    {
      ...quiz,
      questions: [
        quiz.questions[0],
        { ...quiz.questions[1], options: ["Queue", "Stack", "Later"] },
      ],
    },
  ]);
  expect(lessonCharChange(before, after)).toEqual({
    textCharsBefore: before.textChars,
    textCharsAfter: after.textChars,
    textCharsDelta: "Later".length - "Heap".length,
    codeCharsBefore: 0,
    codeCharsAfter: 0,
    codeCharsDelta: 0,
  });
  expect(blockCharChange(undefined, { type: "code", code: "const a = 1" }).codeCharsDelta).toBe(
    "const a = 1".length,
  );
});

test("a path set changes one nested value and leaves the Block otherwise intact", () => {
  const set = BlockPatchSet.parse({
    "questions[1].options[2]": "Later",
    "questions[1].explanation": "The timer queues the callback.",
  });
  const patched = applyBlockPatch(quiz, set);
  expect(quiz.questions[1]?.options[2]).toBe("Heap");
  expect(patched).toMatchObject({
    id: "q",
    title: "Check",
    questions: [
      quiz.questions[0],
      {
        prompt: "Later?",
        options: ["Queue", "Stack", "Later"],
        correctIndex: 0,
        explanation: "The timer queues the callback.",
      },
    ],
  });
  expect(Block.parse(patched).id).toBe("q");
});

test("a patch rejects an empty set, a missing path, id, type and an index that is not there", () => {
  expect(() => BlockPatchSet.parse({})).toThrow(/at least one path/);
  const block = { type: "theory", id: "note", markdown: "Hello" };
  expect(() => applyBlockPatch(block, BlockPatchSet.parse({ id: "other" }))).toThrow(
    /cannot change id/,
  );
  expect(() => applyBlockPatch(block, BlockPatchSet.parse({ type: "code" }))).toThrow(
    /cannot change type/,
  );
  expect(() => applyBlockPatch(block, BlockPatchSet.parse({ "markdown.missing": "x" }))).toThrow(
    /does not exist/,
  );
  expect(() =>
    applyBlockPatch(quiz, BlockPatchSet.parse({ "questions[1].options[9]": "Later" })),
  ).toThrow(/does not exist/);
  expect(() => applyBlockPatch(block, BlockPatchSet.parse({ "questions..options": "x" }))).toThrow(
    /Invalid patch path/,
  );
  expect(() => applyBlockPatch(block, BlockPatchSet.parse({ "__proto__.x": "x" }))).toThrow(
    /Invalid patch path/,
  );
  expect(block).toEqual({ type: "theory", id: "note", markdown: "Hello" });
});
