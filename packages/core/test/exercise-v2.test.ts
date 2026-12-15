import { expect, test } from "vite-plus/test";
import { distinctiveHiddenTestLines } from "../src/lesson-quality.ts";
import {
  Block,
  BlockInput,
  BlockPatchSet,
  checkTrack,
  applyLessonTranslation,
  overlayPublicBlocks,
  validateBlockTranslation,
  untranslatedBlockIds,
  BlockUpdatePayload,
  TrackExerciseInput,
  blockHash,
  lessonCharCounts,
  publicLessonBlock,
  publicBlock,
  visitBlockFields,
  applyBlockPatch,
} from "@startodel/core";

const shared = {
  type: "exercise",
  id: "sum",
  introduction: "Practice addition.",
  statement: {
    goal: "Return the sum.",
    requirements: ["Accept two numbers."],
    examples: [{ input: "1, 2", output: "3" }],
    constraints: ["No mutation."],
    estimatedMinutes: 7,
  },
  difficulty: "easy",
  capstone: false,
};
const runtime = { runtime: "node-26", command: "test" };
const starter = { path: "sum.js", role: "starter", content: "export function sum(a,b) {}" };
const solution = {
  path: "answer.js",
  role: "solution",
  content: "export const sum = (a,b) => a+b",
};
const visible = { path: "sum.test.js", role: "test", content: "test('pair', checkPair)" };
const check = {
  id: "pair",
  title: "Adds a pair",
  visibility: "visible",
  onFail: "Check both inputs.",
};
const task = {
  kind: "write",
  files: [starter, visible, solution],
  checks: [check],
  hints: [{ tier: "nudge", text: "Which operator?" }],
  explanation: "Use addition.",
};
const exercise = { ...shared, ...runtime, ...task };
const step = { ...task, id: "implement", instructions: "Add the numbers." };
const stepped = { ...shared, ...runtime, steps: [step, { ...step, id: "repair", kind: "fix" }] };

test("a Track Exercise keeps the v2 Block Hash and requires executable write and fix tasks", () => {
  const { id, ...body } = stepped;
  const lesson = "abcd1234-0000-4000-8000-000000000001";
  const input = { body, unlockedBy: [lesson] };
  const saved = TrackExerciseInput.parse(input);
  expect(blockHash(saved.body)).toBe(blockHash(Block.parse(stepped)));
  const text = "Trace the operands.\n\n```js\nconsole.log(a, b)\n```";
  const changed = { ...step, hints: [{ tier: "concept", text }] };
  const edited = TrackExerciseInput.parse({
    ...input,
    body: { ...body, steps: [changed, body.steps[1]] },
  });
  expect(blockHash(edited.body)).not.toBe(blockHash(saved.body));
  for (const patch of [
    { body: { id, ...body } },
    { unlockedBy: [] },
    { unlockedBy: [lesson, lesson.toUpperCase()] },
    { relatedLessons: [lesson, lesson] },
    { position: -1 },
  ])
    expect(TrackExerciseInput.safeParse({ ...input, ...patch }).success).toBe(false);
  for (const kind of ["write", "fix"]) {
    const unchecked = { ...step, kind, files: [starter, solution], checks: [] };
    const { id, ...draft } = { ...shared, steps: [unchecked] };
    expect(Block.parse({ id, ...draft })).toEqual({ id, ...draft });
    expect(TrackExerciseInput.safeParse({ ...input, body: draft }).success).toBe(false);
  }
});

test("strict single and stepped Exercises coexist with the original Exercise contract", () => {
  const legacy = {
    type: "exercise",
    id: "sum",
    prompt: "Return the sum.",
    hints: ["Add."],
    starterCode: "a, b",
    solution: "a + b",
  };
  expect(Block.parse(legacy)).toEqual(legacy);
  expect(blockHash(Block.parse(legacy))).toBe(
    "d622abc976b5e0ed79fdcb1d33e9a052cb5463395e8a6a2e33772a85297bbd49",
  );
  expect(lessonCharCounts([legacy])).toEqual({ textChars: 19, codeChars: 9 });
  for (const input of [exercise, stepped]) {
    expect(BlockInput.parse(input)).toEqual(input);
    expect(Block.parse(input)).toEqual(input);
    expect(Block.safeParse({ ...input, ...legacy }).success).toBe(false);
  }
});

test("authored paths, ids, hint order and time budgets are bounded per Exercise or Step", () => {
  for (const change of [
    { kind: "fill" },
    { kind: "parsons" },
    { difficulty: "extreme" },
    { difficulty: undefined },
    { capstone: undefined },
    { score: 1 },
    { stars: 3 },
    { rating: 1 },
    { tier: "gold" },
    { introduction: " " },
    { explanation: "" },
    { statement: { ...shared.statement, goal: undefined } },
    { statement: { ...shared.statement, goal: " " } },
    ...[undefined, 0, 1.5, 16, 121].map((estimatedMinutes) => ({
      statement: { ...shared.statement, estimatedMinutes },
    })),
    { checks: undefined },
    { checks: [check, check] },
    { checks: [{ ...check, id: "bad id" }] },
    { hints: [{ tier: "concept", text: "A" }, ...task.hints] },
    { hints: [...task.hints, ...task.hints] },
    { files: [...task.files, starter] },
    { files: [...task.files, { ...starter, path: "sum.js/a" }] },
    ...["../x", "a//b", "./x", "C:/x", "a\\b", "/x", "x".repeat(256)].map((path) => ({
      files: [...task.files, { ...starter, path }],
    })),
    { files: [...task.files, { ...starter, path: "extra", content: "x".repeat(12001) }] },
    ...[5, 9].map((n) => ({
      files: [
        ...task.files,
        ...Array.from({ length: n }, (_, i) => ({
          ...starter,
          path: String(i),
          content: "x".repeat(n === 5 ? 12000 : 1),
        })),
      ],
    })),
  ])
    expect(
      BlockInput.safeParse({ ...exercise, ...change }).success,
      JSON.stringify(change).slice(0, 100),
    ).toBe(false);
  for (const steps of [
    [],
    [step, step],
    [{ ...step, instructions: " " }],
    Array.from({ length: 9 }, (_, i) => ({ ...step, id: String(i) })),
  ])
    expect(Block.safeParse({ ...stepped, steps }).success).toBe(false);
  for (const estimatedMinutes of [15, 16, 120])
    expect(
      Block.safeParse({
        ...exercise,
        capstone: estimatedMinutes > 15,
        statement: { ...shared.statement, estimatedMinutes },
      }).success,
    ).toBe(true);
});

test("executable Steps pair Check visibility with test files and share one test runtime", () => {
  const hidden = { ...visible, role: "hiddenTest" };
  for (const change of [
    { runtime: undefined },
    { runtime: "other" },
    { command: "run" },
    { command: undefined },
    { checks: [] },
    { checks: [{ ...check, id: "pair2" }] },
    { files: [starter, visible, solution, { ...hidden, path: "secret", content: " " }] },
    { files: [starter, solution] },
    { files: [visible, solution] },
    { files: [starter, visible] },
    { files: [starter, hidden, solution] },
    { checks: [{ ...check, visibility: "hidden" }] },
    { files: [starter, visible, hidden, solution] },
  ])
    expect(Block.safeParse({ ...exercise, ...change }).success, JSON.stringify(change)).toBe(false);
  expect(Block.safeParse({ ...stepped, runtime: undefined }).success).toBe(false);
  expect(
    Block.safeParse({ ...shared, ...task, files: [starter, solution], checks: [] }).success,
  ).toBe(true);
});

test("predict shows a program and has an answer, explain has a rubric", () => {
  const predict = {
    ...shared,
    ...task,
    kind: "predict",
    files: [{ ...visible, role: "readonly" }, solution],
    checks: [],
  };
  const explain = { ...predict, kind: "explain", files: [], rubric: ["Names the operation."] };
  for (const input of [predict, { ...predict, files: [visible, solution] }, explain])
    expect(Block.parse(input)).toEqual(input);
  for (const input of [
    { ...predict, files: [solution] },
    { ...predict, files: [visible] },
    { ...predict, files: [visible, { ...solution, content: " " }] },
    { ...explain, rubric: [] },
    { ...explain, rubric: undefined },
  ])
    expect(Block.safeParse(input).success).toBe(false);
});

test("visible text and code alone reach the reader, counters and search, preserving authored patch indexes", () => {
  const block = Block.parse({
    ...exercise,
    files: [
      { path: "private.js", role: "hiddenTest", content: "test('private', checkPrivate)" },
      solution,
      starter,
      visible,
    ],
    checks: [{ ...check, id: "private", visibility: "hidden", title: "private title" }, check],
  });
  const shown = publicLessonBlock(block);
  expect(shown).toEqual({
    ...shared,
    ...runtime,
    kind: "write",
    files: [starter, visible],
    checks: [{ id: "pair", title: "Adds a pair", visibility: "visible" }],
  });
  expect(publicBlock(shown)).toEqual(shown);
  const fields: Record<string, string> = {};
  visitBlockFields(block, (key, value) => (fields[key] = value));
  expect(fields).toEqual({
    introduction: "Practice addition.",
    "statement.goal": "Return the sum.",
    "statement.requirements[0]": "Accept two numbers.",
    "statement.examples[0].input": "1, 2",
    "statement.examples[0].output": "3",
    "statement.constraints[0]": "No mutation.",
    "checks[1].title": "Adds a pair",
    "files[2].content": starter.content,
    "files[3].content": visible.content,
  });
  expect(lessonCharCounts([block])).toEqual({ textChars: 80, codeChars: 50 });
  expect(lessonCharCounts([shown])).toEqual(lessonCharCounts([block]));
});

test("one original Block Hash covers the entire Exercise, including each Step and private fields", () => {
  const original = Block.parse(stepped);
  for (const steps of [stepped.steps.toReversed(), [{ ...step, id: "first" }, stepped.steps[1]]]) {
    expect(blockHash(Block.parse({ ...stepped, steps }))).not.toBe(blockHash(original));
    expect(() => applyBlockPatch(original, BlockPatchSet.parse({ steps }))).toThrow(/Step ids/);
  }
  expect(() =>
    applyBlockPatch(original, BlockPatchSet.parse({ "steps[0]": { ...step, id: "other" } })),
  ).toThrow(/Step ids/);
  for (const set of [
    { difficulty: "medium" },
    { capstone: true },
    { "statement.estimatedMinutes": 8 },
    { "steps[0].files[2].content": "new solution" },
    { "steps[1].checks[0].onFail": "Another clue." },
    { "steps[0].hints[0].text": "Try it." },
  ])
    expect(blockHash(Block.parse(applyBlockPatch(original, BlockPatchSet.parse(set))))).not.toBe(
      blockHash(original),
    );
});

test("Translations supply only aligned Exercise prose and fall back after any authored change", () => {
  const original = Block.parse(stepped);
  const input = {
    type: "exercise",
    introduction: "Introduction",
    statement: {
      goal: "Add two numbers.",
      requirements: ["Two operands."],
      examples: [{ input: "one, two", output: "three" }],
      constraints: ["Pure."],
    },
    steps: stepped.steps.map(({ id }) => ({
      id,
      instructions: "Implement addition.",
      checks: [{ id: "pair", title: "Pair", onFail: "Consider the operands." }],
      hints: [{ tier: "nudge", text: "A clue." }],
      explanation: "Add both.",
    })),
  };
  expect(BlockUpdatePayload.parse(input)).toEqual(input);
  const overlay = validateBlockTranslation(original, input);
  const translations = { sum: overlay };
  expect(overlay.sourceHash).toBe(blockHash(original));
  expect(JSON.stringify(overlay)).not.toMatch(/files|export function|runtime|estimatedMinutes/);
  expect(untranslatedBlockIds([original], translations, "up_to_date")).toEqual([]);
  const idsOnly = validateBlockTranslation(original, {
    statement: {},
    steps: stepped.steps.map(({ id }) => ({ id })),
  });
  expect(untranslatedBlockIds([original], { sum: idsOnly }, "up_to_date")).toEqual(["sum"]);
  const [shown] = applyLessonTranslation([original], translations);
  expect(shown).toMatchObject(input);
  expect(shown).toMatchObject({
    steps: [{ files: task.files }, { files: task.files }],
    ...runtime,
  });
  expect(blockHash(original)).toBe(overlay.sourceHash);
  if (original.type !== "exercise" || !("statement" in original)) throw new Error("Expected v2");
  expect(overlayPublicBlocks([original], translations)).toEqual([publicLessonBlock(shown!)]);
  const edited = { ...original, difficulty: "hard" as const };
  expect(applyLessonTranslation([edited], translations, true)).toEqual([edited]);
  expect(overlayPublicBlocks([edited], translations, true)).toEqual([publicLessonBlock(edited)]);
  for (const change of [
    { files: [] },
    { runtime: "node-26" },
    { capstone: false },
    { difficulty: "easy" },
    { statement: { estimatedMinutes: 7 } },
    { statement: { examples: [] } },
    { statement: { requirements: [] } },
    { statement: { constraints: ["a", "b"] } },
    { steps: input.steps.toReversed() },
    { steps: input.steps.slice(1) },
    { instructions: "wrong level" },
    ...[
      { files: task.files },
      { kind: "write" },
      { checks: [] },
      { checks: [{ ...input.steps[0]!.checks[0], id: "wrong" }] },
      { hints: [] },
      { hints: [{ tier: "concept", text: "Other." }] },
    ].map((change) => ({ steps: [{ ...input.steps[0], ...change }, input.steps[1]] })),
  ])
    expect(() => validateBlockTranslation(original, { ...input, ...change })).toThrow();
  const explain = Block.parse({
    ...shared,
    ...task,
    kind: "explain",
    files: [],
    checks: [],
    rubric: ["Names operands."],
  });
  const text = validateBlockTranslation(explain, { rubric: ["Identifies inputs."] });
  expect(applyLessonTranslation([explain], { sum: text })[0]).toMatchObject({
    rubric: ["Identifies inputs."],
  });
  expect(() => validateBlockTranslation(explain, { rubric: [] })).toThrow();
});

const hidden = {
  path: "hidden.js",
  role: "hiddenTest",
  content: "test('zero', checkZero)\ntest('negative', checkNegative)",
};
const coverage = {
  files: [...task.files, hidden],
  hints: [...task.hints, { tier: "concept", text: "Combine both operands." }],
  checks: [
    check,
    { ...check, id: "zero", visibility: "hidden" },
    { ...check, id: "negative", visibility: "hidden" },
  ],
};

const covered = { ...exercise, ...coverage };
const coveredSteps = { ...stepped, steps: [{ ...step, ...coverage }, stepped.steps[1]] };

test("a write Step counts visible and hidden Check ids toward the three-Check threshold", () => {
  const two = {
    ...covered,
    files: [...task.files, { ...hidden, content: "test('zero', checkZero)" }],
    checks: covered.checks.slice(0, 2),
  };
  const none = { ...shared, ...task, files: [starter, solution], checks: [], hints: covered.hints };
  for (const block of [none, two])
    expect(warnings(Block.parse(block))).toMatchObject([
      { code: "exercise_too_few_checks", patchPath: "checks" },
    ]);
  expect(warnings(Block.parse(covered))).toEqual([]);
  expect(warnings(Block.parse({ ...two, kind: "fix" }))).toEqual([]);
});

test("write Steps distinguish missing Hints from a single tier and accept two tiers", () => {
  expect(warnings(Block.parse({ ...covered, hints: [] }))).toMatchObject([
    { code: "exercise_no_hints", patchPath: "hints" },
  ]);
  expect(warnings(Block.parse({ ...covered, hints: task.hints }))).toMatchObject([
    { code: "exercise_single_hint_tier", patchPath: "hints" },
  ]);
  expect(warnings(Block.parse(coveredSteps))).toEqual([]);
  expect(warnings(Block.parse({ ...exercise, kind: "fix", hints: [] }))).toEqual([]);
});

test("check_track identifies invalid Lesson lists by Track Exercise id", () => {
  const { id, ...draft } = covered;
  const body = TrackExerciseInput.shape.body.parse(draft);
  const report = checkTrack({
    topics: ["math"],
    edges: [],
    topicsContent: [
      {
        topicId: "topic",
        slug: "math",
        lessons: [{ id: "here", title: "Math", blocks: [exercise] }],
      },
    ],
    exercises: [
      { id, body, unlockedBy: [], relatedLessons: ["elsewhere"] },
      { id: "valid", body, unlockedBy: ["here"], relatedLessons: ["here"] },
    ],
  });
  expect(report.ok).toBe(false);
  expect(report.issues.filter((issue) => issue.exerciseId)).toMatchObject([
    {
      code: "exercise_invalid_lesson",
      severity: "error",
      exerciseId: id,
      patchPath: "relatedLessons",
    },
    { code: "exercise_invalid_lesson", severity: "error", exerciseId: id, patchPath: "unlockedBy" },
  ]);
});

function warnings(block: unknown) {
  const report = checkTrack({
    topics: ["math"],
    edges: [],
    topicsContent: [
      {
        topicId: "topic",
        slug: "math",
        lessons: [{ id: "lesson", title: "Math", blocks: [block] }],
      },
    ],
  });
  expect(report.ok).toBe(true);
  const issues = report.issues.filter(
    (i) => i.code.startsWith("exercise_") || i.code === "predict_exercise_without_code",
  );
  for (const issue of issues)
    expect(issue).toMatchObject({
      severity: "warning",
      lessonId: "lesson",
      topicId: "topic",
      blockId: "sum",
      patchPath: expect.any(String),
    });
  return issues.filter((issue) => issue.code !== "exercise_block_not_migrated");
}

test("check_track locates each legacy Exercise and distinguishes an ignored false flag from absence", () => {
  const legacy = { type: "exercise", id: "sum", prompt: "Add the numbers.", solution: "a + b" };
  for (const fields of [
    {},
    { requiredForPracticeCompletion: false },
    { requiredForPracticeCompletion: true },
  ]) {
    expect(warnings({ ...legacy, ...fields })).toMatchObject([
      {
        code: "exercise_legacy_format",
        patchPath: "prompt",
        hasRequiredForPracticeCompletion: "requiredForPracticeCompletion" in fields,
      },
    ]);
  }
  for (const block of [covered, coveredSteps]) expect(warnings(block)).toEqual([]);
});

test("a single goal in the target range passes, larger tasks get advisory locations", () => {
  for (const block of [
    covered,
    coveredSteps,
    { ...coveredSteps, capstone: true, statement: { ...shared.statement, estimatedMinutes: 25 } },
    {
      ...covered,
      statement: { ...shared.statement, goal: "Add integers and decimals.", estimatedMinutes: 10 },
    },
    {
      ...shared,
      kind: "explain",
      files: [],
      checks: [],
      hints: [],
      rubric: ["Names operands."],
      explanation: "Two numbers.",
      statement: { ...shared.statement, examples: [] },
    },
  ])
    expect(warnings(block)).toEqual([]);
  for (const capstone of [true, false])
    expect(
      warnings({
        ...covered,
        capstone,
        statement: { ...shared.statement, estimatedMinutes: capstone ? 20 : 11 },
      }),
    ).toMatchObject([{ code: "exercise_too_long", patchPath: "statement.estimatedMinutes" }]);
  for (const goal of ["Add numbers and then sort them.", "Сложи и затем отсортируй."])
    expect(warnings({ ...covered, statement: { ...shared.statement, goal } })).toEqual([]);
  for (const goal of ["Add values. Sort results.", "Add values; sort results."])
    expect(warnings({ ...covered, statement: { ...shared.statement, goal } })).toMatchObject([
      { code: "exercise_multiple_goals", patchPath: "statement.goal" },
    ]);
  expect(
    warnings({
      ...covered,
      statement: { ...shared.statement, requirements: Array(7).fill("An action.") },
    }),
  ).toMatchObject([{ code: "exercise_multiple_goals", patchPath: "statement.requirements" }]);
});

test("Hidden Test filtering handles long runs of whitespace", { timeout: 1000 }, () => {
  const spaces = "let " + " ".repeat(50_000);
  // Exercise the filter beyond the file limit. A trailing name keeps trim() from removing the spaces.
  expect(distinctiveHiddenTestLines(spaces)).toEqual([]);
  expect(distinctiveHiddenTestLines(spaces + "x")).toEqual([spaces + "x"]);
  const withHiddenLine = (line: string) => ({
    ...covered,
    files: [...task.files, { ...hidden, content: line + "\n" + hidden.content }],
  });
  expect(warnings(withHiddenLine(spaces))).toEqual([]);
  expect(warnings(Block.parse(withHiddenLine(spaces.slice(0, 11_900) + "x")))).toEqual([]);
});

test("hidden tests flag only distinctive copied lines and never quote them", () => {
  const boilerplate = [
    "import { strict as assert } from 'node:assert';",
    "const { test } = require('node:test');",
    "let   assert = require ('node:assert');",
    "var\tutils = require('./utils.js');",
    "",
    "}",
    "return 1;",
  ].join("\n");
  const line = "assert.equal(sum(82017, 137), 82154);";
  const secret = {
    ...step,
    files: [
      starter,
      solution,
      {
        path: "private.js",
        role: "hiddenTest",
        content: boilerplate + "\ntest('pair', () => {\n  " + line + "\n})",
      },
    ],
    checks: [{ ...check, visibility: "hidden" }],
  };
  const input = {
    ...stepped,
    statement: { ...shared.statement, examples: [] },
    steps: [secret, { ...step, id: "second", instructions: boilerplate }],
  };
  expect(warnings(input)).toMatchObject([
    { code: "exercise_no_visible_check", patchPath: "steps[0].checks" },
    { code: "exercise_too_few_checks", stepId: "implement", patchPath: "steps[0].checks" },
    { code: "exercise_too_few_checks", stepId: "second", patchPath: "steps[1].checks" },
    { code: "exercise_single_hint_tier", stepId: "implement", patchPath: "steps[0].hints" },
    { code: "exercise_single_hint_tier", stepId: "second", patchPath: "steps[1].hints" },
    { code: "exercise_without_examples", patchPath: "statement.examples" },
  ]);
  const hiddenFile = secret.files[2]!;
  const leaks = warnings({
    ...input,
    introduction: "Avoid " + line,
    steps: [
      {
        ...secret,
        hints: [{ tier: "nudge", text: line }],
        explanation: line,
        files: [starter, { ...solution, content: solution.content + "\n" + line }, hiddenFile],
        checks: [{ ...secret.checks[0]!, title: line }],
      },
      {
        ...step,
        id: "second",
        files: [starter, { ...visible, content: visible.content + "\n" + line }, solution],
        checks: [{ ...check, onFail: line }],
      },
      {
        id: "why",
        kind: "explain",
        instructions: "Explain the sum.",
        files: [],
        checks: [],
        hints: [],
        explanation: "Shown after reveal.",
        rubric: [line],
      },
    ],
  });
  expect(JSON.stringify(leaks)).not.toContain("82017");
  expect(
    leaks
      .filter((i) => i.code === "exercise_hidden_test_leaks")
      .map((i) => i.patchPath)
      .sort((a, b) => a!.localeCompare(b!)),
  ).toEqual([
    "introduction",
    "steps[0].checks[0].title",
    "steps[0].explanation",
    "steps[0].files[1].content",
    "steps[0].hints[0].text",
    "steps[1].checks[0].onFail",
    "steps[1].files[1].content",
    "steps[2].rubric[0]",
  ]);
});

test("Python Checks name unittest methods in the matching visible or hidden test file", () => {
  const files = [
    { ...starter, path: "main.py", content: "" },
    { ...solution, path: "answer.py", content: "print(3)" },
    {
      ...visible,
      path: "checks/test_sum.py",
      content:
        "import unittest\nclass Sum(unittest.TestCase):\n    def test_pair(self):\n        self.assertEqual(1 + 2, 3)",
    },
  ];
  const block = {
    ...exercise,
    runtime: "python-3.15",
    files,
    checks: [{ ...check, id: "test_pair" }],
  };
  expect(BlockInput.parse(block)).toEqual(block);
  expect(
    Block.parse({
      ...stepped,
      runtime: block.runtime,
      steps: [{ ...step, files, checks: block.checks }],
    }),
  ).toBeDefined();
  for (const change of [
    { files: [files[0], files[1], { ...files[2], path: "suite.py" }] },
    { files: [files[0], files[1], { ...files[2], role: "hiddenTest" }] },
    { checks: [{ ...check, id: "test_pa" }] },
    { checks: [{ ...check, id: "pair" }] },
    { command: "run" },
    { image: "python" },
  ])
    expect(Block.safeParse({ ...block, ...change }).success).toBe(false);
});
