import { expect, test } from "vite-plus/test";
import { Block, ExerciseV2Input, draftExerciseMigration } from "@startodel/core";

function invalidPaths(draft: unknown) {
  expect(ExerciseV2Input.safeParse(draft).success).toBe(false);
  return Block.safeParse(draft)
    .error?.issues.map((issue) => issue.path.join("."))
    .sort();
}

const legacy = {
  type: "exercise" as const,
  id: "double",
  prompt:
    "Double the input.\n\n- Read one number.\n- Print the result.\n\n```input\n2\n```\n\n```output\n4\n```",
  solution: "Multiply by two.\n\n```ts\nconsole.log(2 * Number(input))\n```",
};

test("a write draft separates a fenced example and solution and requires author-supplied tests", () => {
  const { draft, notes } = draftExerciseMigration({
    ...legacy,
    title: "Twice",
    kind: "write",
    starterCode: "// TODO: double",
    hints: ["Read stdin.", "Use multiplication.", "Try * 2."],
    requiredForPracticeCompletion: false,
  });
  const todo = expect.objectContaining({ TODO: expect.any(String) });
  expect(draft).toEqual({
    type: "exercise",
    id: "double",
    title: "Twice",
    introduction: todo,
    statement: {
      goal: "Double the input.",
      requirements: ["Read one number.", "Print the result."],
      examples: [{ input: "2\n", output: "4\n" }],
      constraints: [],
      estimatedMinutes: todo,
    },
    difficulty: todo,
    capstone: false,
    kind: "write",
    runtime: "node-26",
    command: "test",
    files: [
      { path: "main.ts", role: "starter", content: "// TODO: double" },
      { path: "solution.ts", role: "solution", content: "console.log(2 * Number(input))\n" },
    ],
    checks: todo,
    hints: [
      { tier: "nudge", text: "Read stdin." },
      { tier: "concept", text: "Use multiplication." },
      { tier: "near-solution", text: "Try * 2." },
    ],
    explanation: "Multiply by two.",
  });
  expect(notes.join(" ")).toMatch(/visible test.*Check/);
  expect(notes.join(" ")).toContain("requiredForPracticeCompletion");
  expect(invalidPaths(draft)).toEqual([
    "checks",
    "difficulty",
    "introduction",
    "statement.estimatedMinutes",
  ]);
  const filled = {
    ...draft,
    introduction: "Practice multiplication.",
    difficulty: "easy",
    statement: { ...draft.statement, estimatedMinutes: 5 },
    files: [
      ...draft.files,
      { path: "double.test.js", role: "test", content: "test('double', checkDouble)" },
    ],
    checks: [
      { id: "double", visibility: "visible", title: "Doubles input", onFail: "Check the factor." },
    ],
  };
  expect(ExerciseV2Input.parse(filled)).toEqual(filled);
});

test("predict uses a readonly program and keeps exact fenced stdout separate from the explanation", () => {
  const { draft, notes } = draftExerciseMigration({
    ...legacy,
    kind: "predict",
    language: "js",
    starterCode: "console.log(42)",
    prompt: "What prints?\n\n```js\nconsole.log(42)\n```",
    solution: "~~~text\n42\n~~~\nOne line is printed.",
  });
  expect(draft.files).toEqual([
    { path: "main.js", role: "readonly", content: "console.log(42)" },
    { path: "solution.txt", role: "solution", content: "42\n" },
  ]);
  expect(draft).toMatchObject({
    kind: "predict",
    checks: [],
    explanation: "One line is printed.",
    hints: [],
  });
  expect(notes.join(" ")).toMatch(/exact stdout/);
  expect(invalidPaths(draft)).toEqual([
    "difficulty",
    "introduction",
    "statement.estimatedMinutes",
    "statement.examples",
    "statement.requirements",
  ]);
  const filled = {
    ...draft,
    introduction: "Console output.",
    difficulty: "easy",
    statement: {
      ...draft.statement,
      estimatedMinutes: 2,
      requirements: ["Include newlines."],
      examples: [{ input: "", output: "42\n" }],
    },
  };
  expect(ExerciseV2Input.parse(filled)).toEqual(filled);
});

test("explain preserves the model answer without inventing code, Checks or rubric criteria", () => {
  const { draft, notes } = draftExerciseMigration({
    ...legacy,
    kind: "explain",
    prompt: "Explain the result.\nDiscuss other cases too.",
    solution: "The result doubles.",
    requiredForPracticeCompletion: true,
    hints: ["Observe.", "Compare.", "Double.", "Use a factor of two."],
  });
  expect(draft.files).toEqual([
    { path: "solution.md", role: "solution", content: "The result doubles." },
  ]);
  expect(draft).toMatchObject({
    kind: "explain",
    checks: [],
    explanation: "The result doubles.",
    rubric: { TODO: expect.any(String) },
  });
  expect(draft.hints.at(-1)).toEqual({
    tier: "near-solution",
    text: "Double.\n\nUse a factor of two.",
  });
  expect(notes.join(" ")).toMatch(/near-solution/);
  expect(invalidPaths(draft)).toEqual([
    "difficulty",
    "introduction",
    "rubric",
    "statement.estimatedMinutes",
    "statement.examples",
    "statement.goal",
    "statement.requirements",
  ]);
  const filled = {
    ...draft,
    introduction: "Reason about factors.",
    difficulty: "easy",
    statement: {
      goal: "Explain the result.",
      estimatedMinutes: 3,
      constraints: [],
      examples: [],
      requirements: ["Name the factor."],
    },
    rubric: ["Identifies the factor of two."],
  };
  expect(ExerciseV2Input.parse(filled)).toEqual(filled);
});

test("an omitted kind defaults to write without lifting a labeled example into a missing starter", () => {
  const { draft, notes } = draftExerciseMigration({
    ...legacy,
    prompt:
      "Цель: Удвой число.\n\n- Прочитай число.\n\nВвод:\n```text\n3\n```\nВывод:\n```text\n6\n```",
  });
  expect(draft.kind).toBe("write");
  expect(notes.join(" ")).toMatch(/default.*write/);
  expect(draft.statement).toMatchObject({
    goal: "Удвой число.",
    requirements: ["Прочитай число."],
    examples: [{ input: "3\n", output: "6\n" }],
  });
  expect(draft.files[0]).toMatchObject({ role: "starter", content: { TODO: expect.any(String) } });
  expect(invalidPaths(draft)).toContain("files.0.content");
});

test("ambiguous or oversized content needs review at the affected fields", () => {
  const { draft, notes } = draftExerciseMigration({
    ...legacy,
    kind: "predict",
    prompt: "Read the code. What prints?",
    hints: ["x".repeat(5001)],
    solution: "```text\n1\n```\n\n```text\n2\n```",
  });
  expect(invalidPaths(draft)).toEqual([
    "difficulty",
    "files.0.content",
    "files.1.content",
    "hints.0.text",
    "introduction",
    "statement.estimatedMinutes",
    "statement.examples",
    "statement.goal",
    "statement.requirements",
  ]);
  for (const field of ["files[0].content", "files[1].content", "hints[0].text", "statement.goal"]) {
    expect(notes.join(" ")).toContain(field);
  }
  expect(draft.hints[0]?.text).toHaveProperty("TODO");
  expect(draft.explanation).toContain("```text\n2");
});

test("an input label alone cannot supply a goal", () => {
  const { draft } = draftExerciseMigration({ ...legacy, prompt: "Input:\n```text\nabc\n```" });
  expect(draft.statement.goal).toHaveProperty("TODO");
});

test("Python drafts keep the source and propose the Python runtime and executable paths", () => {
  const { draft, notes } = draftExerciseMigration({
    ...legacy,
    language: "python",
    starterCode: "pass",
    solution: "print(2 * int(input()))",
  });
  expect(draft.files.map((file) => file.content)).toEqual(["pass", "print(2 * int(input()))"]);
  expect(draft.runtime).toBe("python-3.15");
  expect(draft.files.map((file) => file.path)).toEqual(["main.py", "solution.py"]);
  expect(notes.join(" ")).toContain("python-3.15");
});

test("unsupported languages need review before choosing executable paths", () => {
  const { draft, notes } = draftExerciseMigration({ ...legacy, language: "rust" });
  expect(invalidPaths(draft)).toEqual(expect.arrayContaining(["files.0.path", "files.1.path"]));
  expect(notes.join(" ")).toContain("rust");
});
