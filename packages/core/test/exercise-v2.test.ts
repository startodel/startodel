import { expect, test } from "vite-plus/test";
import { distinctiveHiddenTestLines } from "../src/lesson-quality.ts";
import {
  Block,
  acceptsAnswer,
  BlockInput,
  BlockPatchSet,
  checkTrack,
  BlockUpdatePayload,
  MigratedExercise,
  TrackExerciseEdit,
  TrackExerciseInput,
  blockHash,
  publicExercise,
  ExerciseV2Input,
  exerciseV2Issues,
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

test("check_track measures only displayed Exercise files and fenced lines in authored fields", () => {
  const fence = (n: number) =>
    ["Long prose. ".repeat(11), "", "```js", "a".repeat(n), "```"].join("\n");
  function findingsAt(n: number, multi: boolean) {
    const source = ["a".repeat(80), "b".repeat(n)].join("\n");
    const files = [
      { ...starter, content: source },
      { path: "data.js", role: "readonly", content: source },
      { ...visible, content: visible.content + "\n//" + "t".repeat(90) },
      { ...solution, content: solution.content + "\n//" + "s".repeat(90) },
      {
        path: "other.test.js",
        role: "hiddenTest",
        content: "test('private', () => {})\n//" + "h".repeat(90),
      },
    ];
    const task = {
      ...step,
      instructions: fence(n),
      files,
      checks: [check, { ...check, id: "private", visibility: "hidden" }],
    };
    const { id: _stepId, ...single } = task;
    const body = TrackExerciseInput.shape.body.parse({
      ...shared,
      id: undefined,
      ...runtime,
      introduction: fence(n),
      statement: {
        ...shared.statement,
        goal: fence(n),
        requirements: [fence(80), fence(n)],
        constraints: [fence(n)],
      },
      ...(multi ? { steps: [task] } : single),
    });
    const report = checkTrack({
      topics: ["test"],
      edges: [],
      topicsContent: [
        {
          topicId: "topic",
          slug: "test",
          lessons: [
            {
              id: "lesson",
              title: "Test",
              blocks: [{ type: "theory", id: "intro", markdown: "Trace the program." }],
            },
          ],
        },
      ],
      exercises: [{ id: "exercise", body, unlockedBy: ["lesson"], relatedLessons: [] }],
    });
    expect(report.ok).toBe(true);
    return report.issues.filter(({ code }) => code === "code_line_too_long");
  }
  for (const multi of [true, false]) {
    expect(findingsAt(80, multi)).toEqual([]);
    const findings = findingsAt(81, multi);
    const prefix = multi ? "steps[0]." : "";
    const paths = [
      "introduction",
      "statement.goal",
      "statement.requirements[1]",
      "statement.constraints[0]",
      prefix + "instructions",
      prefix + "files[0].content",
      prefix + "files[1].content",
    ];
    expect(findings).toHaveLength(paths.length);
    expect(new Set(findings.map(({ patchPath }) => patchPath))).toEqual(new Set(paths));
    for (const finding of findings) {
      expect(finding).toMatchObject({ exerciseId: "exercise", severity: "warning" });
      expect(finding.stepId).toBe(finding.patchPath?.startsWith("steps[") ? step.id : undefined);
      expect(finding.message).toMatch(
        finding.patchPath?.endsWith(".content")
          ? /Line 2 .*81 characters/
          : /Line 4 .*81 characters/,
      );
    }
  }
});

test("a Track Exercise keeps the v2 Block Hash and requires executable write and fix tasks", () => {
  const { id, ...body } = stepped;
  const lesson = "abcd1234-0000-4000-8000-000000000001";
  const input = { body, unlockedBy: [lesson] };
  const saved = TrackExerciseInput.parse(input);
  expect(blockHash(saved.body)).toBe(blockHash(ExerciseV2Input.parse(stepped)));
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
    expect(ExerciseV2Input.parse({ id, ...draft })).toEqual({ id, ...draft });
    expect(TrackExerciseInput.safeParse({ ...input, body: draft }).success).toBe(false);
  }
});

test("only Track exercises accept task bodies, never Lesson inputs or translation payloads", () => {
  const legacy = {
    type: "exercise",
    id: "sum",
    prompt: "Return the sum.",
    hints: ["Add."],
    starterCode: "a, b",
    solution: "a + b",
  };
  for (const input of [legacy, exercise, stepped]) {
    expect(Block.safeParse(input).success).toBe(false);
    expect(BlockInput.safeParse(input).success).toBe(false);
    expect(BlockUpdatePayload.safeParse(input).success).toBe(false);
  }
  expect(ExerciseV2Input.safeParse(legacy).success).toBe(false);
  for (const body of [exercise, stepped]) expect(ExerciseV2Input.parse(body)).toEqual(body);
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
      ExerciseV2Input.safeParse({ ...exercise, ...change }).success,
      JSON.stringify(change).slice(0, 100),
    ).toBe(false);
  for (const steps of [
    [],
    [step, step],
    [{ ...step, instructions: " " }],
    Array.from({ length: 9 }, (_, i) => ({ ...step, id: String(i) })),
  ])
    expect(ExerciseV2Input.safeParse({ ...stepped, steps }).success).toBe(false);
  for (const estimatedMinutes of [15, 16, 120])
    expect(
      ExerciseV2Input.safeParse({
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
    expect(
      ExerciseV2Input.safeParse({ ...exercise, ...change }).success,
      JSON.stringify(change),
    ).toBe(false);
  expect(ExerciseV2Input.safeParse({ ...stepped, runtime: undefined }).success).toBe(false);
  expect(
    ExerciseV2Input.safeParse({ ...shared, ...task, files: [starter, solution], checks: [] })
      .success,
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
    expect(ExerciseV2Input.parse(input)).toEqual(input);
  for (const input of [
    { ...predict, files: [solution] },
    { ...predict, files: [visible] },
    { ...predict, files: [visible, { ...solution, content: " " }] },
    { ...explain, rubric: [] },
    { ...explain, rubric: undefined },
  ])
    expect(Block.safeParse(input).success).toBe(false);
});

test("explain and predict omit empty file and Check lists, and write and fix still require files", () => {
  const { files: _files, checks: _checks, kind: _kind, ...base } = task;
  const statement = { ...shared.statement, examples: [] };
  const explain = {
    ...shared,
    statement,
    ...base,
    kind: "explain" as const,
    rubric: ["Separates the record from the inference."],
    explanation: "The frame records the exposure. The motive is an inference.",
  };
  const shown = { path: "frame.txt", role: "readonly" as const, content: "f/2.8" };
  const explainStep = {
    id: "why",
    instructions: "Separate the record from the motive.",
    ...base,
    kind: "explain" as const,
    rubric: explain.rubric,
    explanation: explain.explanation,
  };
  const predictStep = {
    id: "output",
    instructions: "State the printed line.",
    ...base,
    kind: "predict" as const,
    explanation: "The program prints the sum.",
    files: [{ ...visible, role: "readonly" as const }, solution],
  };
  const stepped = { ...shared, statement, steps: [explainStep, predictStep] };
  const { id: _id, ...draft } = explain;
  for (const body of [explain, { ...explain, files: [shown, solution] }, stepped]) {
    const parsed = ExerciseV2Input.parse(body);
    expect(parsed).toMatchObject(
      "steps" in body
        ? { steps: [{ files: [], checks: [] }, { checks: [] }] }
        : { files: "files" in body ? body.files : [], checks: [] },
    );
    const { id: _id, ...withoutId } = body;
    expect(TrackExerciseInput.shape.body.parse(withoutId)).toMatchObject(
      "steps" in parsed ? { steps: parsed.steps } : { files: parsed.files, checks: parsed.checks },
    );
  }
  expect(TrackExerciseEdit.parse(draft)).toMatchObject({ files: [], checks: [] });
  function messages(value: unknown) {
    const parsed = ExerciseV2Input.safeParse(value);
    expect(parsed.success).toBe(false);
    if (parsed.success) return "";
    return parsed.error.issues.map((issue) => issue.message).join("\n");
  }
  const rejected = "Only write and fix accept Checks, hidden tests or starters";
  const hidden = { ...visible, role: "hiddenTest" as const, path: "secret.test.js" };
  expect(messages({ ...explain, checks: [check] })).toContain(rejected);
  expect(messages({ ...explain, files: [hidden, solution] })).toContain(rejected);
  expect(messages({ ...explain, files: [starter, solution] })).toContain(rejected);
  expect(messages({ ...stepped, steps: [{ ...explainStep, checks: [check] }] })).toContain(
    rejected,
  );
  const predict = {
    ...shared,
    statement,
    ...base,
    kind: "predict" as const,
    explanation: "The program prints the sum.",
    files: [{ ...visible, role: "readonly" as const }, solution],
  };
  expect(ExerciseV2Input.parse(predict)).toMatchObject({ checks: [] });
  const { files: _predictFiles, ...predictWithoutFiles } = predict;
  const missingProgram = messages(predictWithoutFiles);
  expect(missingProgram).toContain("Supply the reference answer in a nonblank solution file");
  expect(missingProgram).toContain("Show the program in a readonly or test file for predict");
  for (const kind of ["write", "fix"] as const) {
    const omitted = { ...shared, ...base, kind, explanation: "Use addition." };
    expect(messages(omitted)).toContain("Supply an editable starter file for write or fix");
    expect(
      messages({
        ...omitted,
        ...runtime,
        files: [starter, visible, solution],
      }),
    ).toContain("Supply at least one Check for executable work");
    const { id: _id, ...track } = omitted;
    expect(TrackExerciseInput.shape.body.safeParse(track).success).toBe(false);
    expect(
      messages({
        ...shared,
        ...runtime,
        steps: [{ id: "work", instructions: "Change the program.", ...base, kind }],
      }),
    ).toContain("Supply an editable starter file for write or fix");
  }
});

test("visible files and Checks alone reach the learner", () => {
  const block = ExerciseV2Input.parse({
    ...exercise,
    files: [
      { path: "private.js", role: "hiddenTest", content: "test('private', checkPrivate)" },
      solution,
      starter,
      visible,
    ],
    checks: [{ ...check, id: "private", visibility: "hidden", title: "private title" }, check],
  });
  const shown = publicExercise({ ...block, id: shared.id });
  expect(shown).toEqual({
    ...shared,
    ...runtime,
    kind: "write",
    files: [starter, visible],
    checks: [{ id: "pair", title: "Adds a pair", visibility: "visible" }],
  });
  expect(publicExercise(shown)).toEqual(shown);
});

test("one original Block Hash covers the entire Exercise, including each Step and private fields", () => {
  const original = ExerciseV2Input.parse(stepped);
  for (const steps of [stepped.steps.toReversed(), [{ ...step, id: "first" }, stepped.steps[1]]]) {
    expect(blockHash(ExerciseV2Input.parse({ ...stepped, steps }))).not.toBe(blockHash(original));
  }
  for (const set of [
    { difficulty: "medium" },
    { capstone: true },
    { "statement.estimatedMinutes": 8 },
    { "steps[0].files[2].content": "new solution" },
    { "steps[1].checks[0].onFail": "Another clue." },
    { "steps[0].hints[0].text": "Try it." },
  ])
    expect(
      blockHash(ExerciseV2Input.parse(applyBlockPatch(original, BlockPatchSet.parse(set)))),
    ).not.toBe(blockHash(original));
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
    expect(warnings(ExerciseV2Input.parse(block))).toMatchObject([
      { code: "exercise_too_few_checks", patchPath: "checks" },
    ]);
  expect(warnings(ExerciseV2Input.parse(covered))).toEqual([]);
  expect(warnings(ExerciseV2Input.parse({ ...two, kind: "fix" }))).toEqual([]);
});

test("write Steps distinguish missing Hints from a single tier and accept two tiers", () => {
  expect(warnings(ExerciseV2Input.parse({ ...covered, hints: [] }))).toMatchObject([
    { code: "exercise_no_hints", patchPath: "hints" },
  ]);
  expect(warnings(ExerciseV2Input.parse({ ...covered, hints: task.hints }))).toMatchObject([
    { code: "exercise_single_hint_tier", patchPath: "hints" },
  ]);
  expect(warnings(ExerciseV2Input.parse(coveredSteps))).toEqual([]);
  expect(warnings(ExerciseV2Input.parse({ ...exercise, kind: "fix", hints: [] }))).toEqual([]);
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
        lessons: [
          { id: "here", title: "Math", blocks: [{ type: "theory", id: "idea", markdown: "Add." }] },
        ],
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

function warnings(body: unknown) {
  return exerciseV2Issues(ExerciseV2Input.parse(body));
}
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

test("only write and fix Steps need Statement examples", () => {
  const statement = { ...shared.statement, examples: [] };
  const predict = {
    ...step,
    id: "output",
    kind: "predict",
    files: [{ ...visible, role: "readonly" }, solution],
    checks: [],
  };
  const explain = {
    ...step,
    kind: "explain",
    files: [],
    checks: [],
    rubric: ["Names both operands."],
  };
  expect(warnings({ ...shared, statement, steps: [predict, explain] })).toEqual([]);
  for (const kind of ["write", "fix"])
    expect(warnings({ ...covered, kind, statement })).toMatchObject([
      { code: "exercise_without_examples", patchPath: "statement.examples" },
    ]);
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
  expect(warnings(ExerciseV2Input.parse(withHiddenLine(spaces.slice(0, 11_900) + "x")))).toEqual(
    [],
  );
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
    { code: "exercise_without_examples", patchPath: "statement.examples" },
    { code: "exercise_no_visible_check", patchPath: "steps[0].checks" },
    { code: "exercise_too_few_checks", stepId: "implement", patchPath: "steps[0].checks" },
    { code: "exercise_single_hint_tier", stepId: "implement", patchPath: "steps[0].hints" },
    { code: "exercise_too_few_checks", stepId: "second", patchPath: "steps[1].checks" },
    { code: "exercise_single_hint_tier", stepId: "second", patchPath: "steps[1].hints" },
  ]);
  const hiddenFile = secret.files[2]!;
  const leaks = warnings({
    ...input,
    introduction: "Avoid this copied line.\n" + line,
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

test("shared test boilerplate is not a Hidden Test leak, and real hidden lines still are", () => {
  const boilerplate = [
    "const controller = new AbortController();",
    "const emitter = new EventEmitter();",
    "let ac = new AbortController()",
    "controller = AbortController()",
    "from unittest import TestCase",
    "from collections.abc import Callable",
    "class Foo(unittest.TestCase):",
    "def setUp(self):",
    "def tearDown(self):",
    // Padding keeps a bare hook at the 24-character floor so length alone does not exempt it.
    "def setUp(         self):",
    "def tearDown(      self):",
  ];
  for (const line of boilerplate) expect(distinctiveHiddenTestLines(line), line).toEqual([]);
  expect(boilerplate.filter((line) => line.length >= 24)).toEqual([
    "const controller = new AbortController();",
    "const emitter = new EventEmitter();",
    "let ac = new AbortController()",
    "controller = AbortController()",
    "from unittest import TestCase",
    "from collections.abc import Callable",
    "class Foo(unittest.TestCase):",
    "def setUp(         self):",
    "def tearDown(      self):",
  ]);
  const leaks = [
    "assert.equal(sum(40000, 42017), 82017)",
    "self.assertEqual(result, 'hidden-edge')",
    "const expected = sum(40000, 42017);",
    "controller = AbortController(82017)",
    "const controller = new AbortController(signal);",
    "const result = hiddenFixture();",
    "def setUp(self): self.assertEqual(value, 82017)",
    "class Foo(unittest.TestCase): self.assertEqual(value, 82017)",
    "class HiddenEdge(CustomHarness):",
    "class Foo(unittest.TestCase): # expect 82017",
    "def tearDown(self): # hidden 82017",
    "test('private-id', () => assert.equal(inc(-23), -22)) // private-test",
  ];
  expect(distinctiveHiddenTestLines(leaks.join("\n"))).toEqual(leaks);

  const sharedLines = boilerplate.join("\n");
  expect(
    warnings({
      ...covered,
      introduction: covered.introduction + "\n" + sharedLines,
      files: covered.files.map((file) =>
        file.role === "test" || file.role === "hiddenTest"
          ? { ...file, content: file.content + "\n" + sharedLines }
          : file,
      ),
    }),
  ).toEqual([]);

  const secret = "assert.equal(sum(40000, 42017), 82017)";
  const leaked = warnings({
    ...covered,
    introduction: "Avoid this copied line.\n" + secret,
    files: covered.files.map((file) => {
      if (file.role === "hiddenTest")
        return { ...file, content: file.content + "\n" + sharedLines + "\n" + secret };
      if (file.role === "test") return { ...file, content: file.content + "\n" + secret };
      return file;
    }),
  });
  expect(JSON.stringify(leaked)).not.toContain("82017");
  expect(
    leaked
      .filter((issue) => issue.code === "exercise_hidden_test_leaks")
      .map((issue) => issue.patchPath),
  ).toEqual(["introduction", "files[1].content"]);
});

test("Python import lines are boilerplate, and a Hidden Test line leaks only as a trimmed whole line", () => {
  const secret = "self.assertEqual(result, 'hidden-edge-82017')";
  const boilerplate = [
    "from unittest import TestCase",
    "from collections.abc import Callable",
    "import unittest",
    "from unittest import TestCase, main",
  ];
  for (const line of boilerplate) expect(distinctiveHiddenTestLines(line), line).toEqual([]);
  const mixed = "from unittest import TestCase; self.assertEqual(value, 82017)";
  expect(distinctiveHiddenTestLines(mixed)).toEqual([mixed]);
  expect(distinctiveHiddenTestLines("  " + secret + "\t")).toEqual([secret]);

  const hiddenContent = [...boilerplate, secret, mixed].join("\n");
  const withHidden = (content: string) =>
    covered.files.map((file) =>
      file.role === "hiddenTest" ? { ...file, content: file.content + "\n" + content } : file,
    );
  const embedded = warnings({
    ...covered,
    introduction: "See " + secret + " before you start.",
    files: withHidden(hiddenContent),
  });
  expect(embedded.filter((issue) => issue.code === "exercise_hidden_test_leaks")).toEqual([]);

  const leaked = warnings({
    ...covered,
    introduction: "Notes.\n" + secret,
    files: covered.files.map((file) => {
      if (file.role === "hiddenTest")
        return { ...file, content: file.content + "\n" + hiddenContent };
      if (file.role === "test") return { ...file, content: file.content + "\n  " + secret + "  " };
      return file;
    }),
  });
  expect(JSON.stringify(leaked)).not.toContain("82017");
  expect(
    leaked
      .filter((issue) => issue.code === "exercise_hidden_test_leaks")
      .map((issue) => issue.patchPath),
  ).toEqual(["introduction", "files[1].content"]);

  const trailing = warnings({
    ...covered,
    introduction: mixed,
    files: withHidden(hiddenContent),
  });
  expect(JSON.stringify(trailing)).not.toContain("82017");
  expect(
    trailing
      .filter((issue) => issue.code === "exercise_hidden_test_leaks")
      .map((issue) => issue.patchPath),
  ).toEqual(["introduction"]);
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
  expect(ExerciseV2Input.parse(block)).toEqual(block);
  expect(
    ExerciseV2Input.parse({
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
    expect(ExerciseV2Input.safeParse({ ...block, ...change }).success).toBe(false);
});

const shortAnswer = {
  ...shared,
  statement: { ...shared.statement, examples: [] },
  kind: "answer",
  mode: "text",
  acceptedAnswers: ["  Белое   озеро ", "Озёра"],
  explanation: "Look at the map.",
  hints: [],
};

test("short answers normalize text without dropping internal punctuation, and decimals use inclusive boundaries", () => {
  function verify(body: unknown, positive: string[], negative: string[]) {
    const parsed = ExerciseV2Input.parse(body);
    if (!("kind" in parsed) || parsed.kind !== "answer") throw new Error("Expected an answer");
    for (const input of positive) expect(acceptsAnswer(parsed, input), input).toBe(true);
    for (const input of negative) expect(acceptsAnswer(parsed, input), input).toBe(false);
  }
  verify(
    shortAnswer,
    [" белое\tозеро ...!  ", "ОЗЕРА", "озёра…"],
    ["озеро", "Озе ра", "Белое-озеро", "Озёра 2", "?!"],
  );
  const number = {
    ...shortAnswer,
    acceptedAnswers: undefined,
    mode: "number",
    value: 1.5,
    tolerance: 0,
  };
  verify(
    number,
    ["1,5", "1.5", "  +1.500 "],
    [
      "",
      " ",
      "1.5%",
      "1.5 km",
      "1.50.0",
      "1,5.0",
      "-1.5",
      "1.5000000000000001",
      "0x01",
      "NaN",
      "Infinity",
    ],
  );
  verify(
    { ...number, value: 0.3, tolerance: 0.1 },
    ["0.2", "0,4", ".3"],
    [".4000001", ".1999999", "0x0"],
  );
  verify(
    { ...number, value: -0.0000001, tolerance: 1e-8 },
    ["-0,00000011", "-0.00000009"],
    ["-0.000000111", "0"],
  );
});

test("only complete, mode-specific answer keys are valid, and public Steps never expose them", () => {
  const { id, ...body } = shortAnswer;
  const number = {
    kind: "answer",
    mode: "number",
    value: 5,
    tolerance: 0,
    explanation: "Count.",
    hints: [],
  };
  const textStep = { ...body, id: "lake", instructions: "Name the lake." };
  const draft = ExerciseV2Input.parse(body);
  expect(draft).toMatchObject({
    acceptedAnswers: ["Белое   озеро", "Озёра"],
    files: [],
    checks: [],
  });
  for (const change of [
    { acceptedAnswers: [] },
    { acceptedAnswers: ["a", "  "] },
    { acceptedAnswers: undefined },
    { mode: "number" },
    { value: 1 },
    { rubric: ["x"] },
    { files: [solution] },
    { checks: [check] },
    runtime,
    { ...number, acceptedAnswers: undefined, tolerance: -1 },
    { ...number, acceptedAnswers: undefined, tolerance: undefined },
    { ...number, acceptedAnswers: undefined, value: undefined },
  ])
    expect(
      TrackExerciseInput.shape.body.safeParse({ ...body, ...change }).success,
      JSON.stringify(change),
    ).toBe(false);
  const fields = {
    kind: textStep.kind,
    mode: textStep.mode,
    acceptedAnswers: textStep.acceptedAnswers,
    explanation: textStep.explanation,
    hints: textStep.hints,
    id: "lake",
    instructions: textStep.instructions,
  };
  const pair = TrackExerciseInput.shape.body.parse({
    ...shared,
    id: undefined,
    statement: body.statement,
    steps: [fields, { ...number, id: "count", instructions: "How many?" }],
  });
  const visible = publicExercise({ ...pair, id });
  expect(visible).toMatchObject({ steps: [{ mode: "text" }, { mode: "number" }] });
  expect(JSON.stringify(visible)).not.toMatch(
    /acceptedAnswers|Озёра|tolerance|"value"|explanation/,
  );
  const report = checkTrack({
    topics: ["lakes"],
    edges: [],
    checkWriteExercise: true,
    topicsContent: [
      {
        topicId: "topic",
        slug: "lakes",
        lessons: [
          {
            id: "lesson",
            title: "Lakes",
            blocks: [{ type: "theory", id: "idea", markdown: "Lakes." }],
          },
        ],
      },
    ],
    exercises: [{ id, body: pair, unlockedBy: ["lesson"], relatedLessons: ["lesson"] }],
  });
  expect(report.issues.map((i) => i.code)).not.toContain("topic_without_write_exercise");
  expect(exerciseV2Issues(pair)).toEqual([]);
});

test("ordered items have a stable learner-specific shuffle, never the key even with unlucky draws", () => {
  const items = ["lake", "park", "bridge"].map((id) => ({ id, text: id.toUpperCase() }));
  const order = { ...shared, kind: "order", items, hints: [], explanation: "Private." };
  for (const change of [
    { items: items.slice(1) },
    { items: [...items, items[0]] },
    { items: items.map((item) => ({ ...item, text: " " })) },
    { items: Array.from({ length: 11 }, (_, i) => ({ id: String(i), text: String(i) })) },
    { correctOrder: items.map((item) => item.id) },
    { files: [solution] },
    { checks: [check] },
    { rubric: ["x"] },
    runtime,
  ])
    expect(ExerciseV2Input.safeParse({ ...order, ...change }).success).toBe(false);
  const seen = new Set<string>();
  const source = TrackExerciseInput.shape.body.parse({ ...order, id: undefined });
  const parsed = { ...source, id: shared.id };
  for (let i = 0; i < 256; i++) {
    const view = publicExercise(parsed, [], String(i));
    if (!("items" in view) || !view.items) throw new Error("Missing items");
    expect(view.items).not.toEqual(items);
    expect(view.items).toHaveLength(3);
    expect(view.items).toEqual(expect.arrayContaining(items));
    expect(JSON.stringify(view)).not.toMatch(/Private|correctOrder|explanation|hints/);
    expect(publicExercise(parsed, [], String(i))).toEqual(view);
    expect(publicExercise(view)).toEqual(view);
    seen.add(view.items.map((item) => item.id).join());
  }
  expect(seen.size).toBe(5);
  const report = checkTrack({
    topics: ["history"],
    edges: [],
    checkWriteExercise: true,
    topicsContent: [
      {
        topicId: "topic",
        slug: "history",
        lessons: [
          {
            id: "lesson",
            title: "Places",
            blocks: [{ type: "theory", id: "idea", markdown: "Places." }],
          },
        ],
      },
    ],
    exercises: [
      { id: shared.id, body: source, unlockedBy: ["lesson"], relatedLessons: ["lesson"] },
    ],
  });
  expect(report.issues.map((i) => i.code)).not.toContain("topic_without_write_exercise");
});

test("answer and order tasks reject a rubric, a Block id and Checks with a field error", () => {
  const lesson = "11111111-1111-4111-8111-111111111111";
  const { id, ...answer } = shortAnswer;
  const items = ["lake", "park", "bridge"].map((item) => ({ id: item, text: item }));
  const { id: _orderId, ...order } = {
    ...shared,
    kind: "order" as const,
    items,
    hints: [],
    explanation: "Private.",
  };
  const checkRow = {
    id: "pair",
    title: "Adds a pair",
    visibility: "visible" as const,
    onFail: "Check both inputs.",
  };
  function messages(
    schema: {
      safeParse: (
        value: unknown,
      ) =>
        | { success: true }
        | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
    },
    value: unknown,
  ) {
    const parsed = schema.safeParse(value);
    expect(parsed.success).toBe(false);
    if (parsed.success) return "";
    return parsed.error.issues
      .map((issue) => issue.path.join(".") + " " + issue.message)
      .join("\n");
  }
  for (const schema of [TrackExerciseInput.shape.body, TrackExerciseEdit]) {
    expect(messages(schema, { ...answer, rubric: ["x"] })).toContain("rubric");
    expect(messages(schema, { ...order, rubric: ["x"] })).toContain("rubric");
    expect(messages(schema, { id, ...answer })).toContain("id");
    expect(messages(schema, { ...answer, checks: [checkRow] })).toContain("checks");
    expect(messages(schema, { ...order, checks: [checkRow] })).toContain("checks");
  }
  expect(messages(TrackExerciseInput, { body: { id, ...answer }, unlockedBy: [lesson] })).toContain(
    "id",
  );
  const migrated = {
    type: "exercise" as const,
    kind: "explain" as const,
    introduction: "Explain the sequence.",
    statement: { goal: "Describe it.", requirements: [], constraints: [], examples: [] },
    capstone: false as const,
    hints: [],
    files: [{ path: "solution.txt", role: "solution" as const, content: "Because." }],
    checks: [] as [],
    explanation: "Because.",
  };
  expect(MigratedExercise.parse(migrated)).toMatchObject({ checks: [] });
  expect(messages(MigratedExercise, { ...migrated, checks: ["nope"] })).toContain("checks");
  for (const schema of [TrackExerciseInput, TrackExerciseEdit, ExerciseV2Input, MigratedExercise])
    expect(JSON.stringify(schema.toJSONSchema({ io: "input" }))).not.toContain('"not"');
});
