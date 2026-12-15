import type { ExerciseV2 } from "@startodel/core";

export const exerciseV2 = {
  type: "exercise",
  id: "increment",
  introduction: "Practice addition.",
  statement: {
    goal: "Increment a number.",
    requirements: ["Return the result."],
    examples: [{ input: "2", output: "3" }],
    constraints: ["Use a pure function."],
    estimatedMinutes: 7,
  },
  difficulty: "easy",
  capstone: false,
  runtime: "node-26",
  command: "test",
  steps: [
    {
      id: "first",
      kind: "fix",
      instructions: "Correct the increment.",
      files: [
        {
          path: "private-case.js",
          role: "hiddenTest",
          content: "test('private-id', () => assert.equal(inc(-23), -22)) // private-test",
        },
        {
          path: "private-answer.js",
          role: "solution",
          content: "export const inc = n => n+1 // private-solution",
        },
        { path: "inc.js", role: "starter", content: "export const inc = n => n" },
        {
          path: "inc.test.js",
          role: "test",
          content: "test('positive', () => assert.equal(inc(2), 3))",
        },
        { path: "fixture.js", role: "readonly", content: "export const input = 2" },
      ],
      checks: [
        {
          id: "private-id",
          title: "private-title",
          visibility: "hidden",
          onFail: "private-failure",
        },
        {
          id: "positive",
          title: "Increments two",
          visibility: "visible",
          onFail: "private-visible-failure",
        },
      ],
      hints: [
        { tier: "nudge", text: "private-nudge" },
        { tier: "concept", text: "private-concept" },
        { tier: "near-solution", text: "private-near" },
      ],
      explanation: "private-explanation",
    },
  ],
} satisfies ExerciseV2;

export const exerciseTranslation = {
  type: "exercise",
  id: exerciseV2.id,
  statement: { goal: "Increase by one." },
  steps: [
    {
      id: "first",
      instructions: "Repair the function.",
      explanation: "private-translated",
      hints: [
        { tier: "nudge", text: "private-one" },
        { tier: "concept", text: "private-two" },
        { tier: "near-solution", text: "private-three" },
      ],
      checks: [
        { id: "private-id", title: "private-other", onFail: "private-other-failure" },
        { id: "positive", title: "Two becomes three", onFail: "private-other-visible" },
      ],
    },
  ],
};
