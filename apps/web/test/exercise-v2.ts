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

export function incrementReport(pass: boolean) {
  function suite(file: string, name: string, output: string, message: string) {
    return [
      { file, type: "test:stdout", data: { message: output } },
      { file, type: pass ? "test:pass" : "test:fail", data: { name, assertion: true, message } },
      {
        file,
        type: "test:summary",
        data: { tests: 1, passed: pass ? 1 : 0, failed: pass ? 0 : 1, success: pass },
      },
    ];
  }
  return {
    stdout: [
      ...suite(
        "inc.test.js",
        "positive",
        pass ? "inc(2) = 3" : "inc(2) = 2",
        "Expected 3, actual 2",
      ),
      ...suite("private-case.js", "private-id", "SECRET output", "SECRET assertion"),
    ]
      .map((event) => JSON.stringify(event))
      .join("\n"),
    exitCode: pass ? 0 : 1,
  };
}

export const pythonExercise = {
  ...exerciseV2,
  runtime: "python-3.15",
  statement: {
    ...exerciseV2.statement,
    examples: [{ input: "2\n", output: "3\n" }],
    constraints: [],
  },
  steps: [
    {
      ...exerciseV2.steps[0]!,
      files: [
        { path: "main.py", role: "starter", content: "print(input())" },
        { path: "solution.py", role: "solution", content: "print(int(input()) + 1)" },
        {
          path: "test_main.py",
          role: "test",
          content: `import subprocess, sys, unittest
class Increment(unittest.TestCase):
    def test_two(self):
        value = subprocess.check_output([sys.executable, "main.py"], input="2", text=True)
        self.assertEqual(value.strip(), "3")`,
        },
      ],
      checks: [
        { id: "test_two", visibility: "visible", title: "Adds one", onFail: "Try adding one." },
      ],
    },
  ],
} satisfies ExerciseV2;
