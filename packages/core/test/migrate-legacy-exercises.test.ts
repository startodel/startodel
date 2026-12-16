import { expect, test } from "vite-plus/test";
import {
  ExerciseV2Input,
  mapLegacyExercise,
  MigratedExercise,
  TrackExerciseInput,
} from "@startodel/core";

const block = {
  type: "exercise",
  id: "legacy",
  prompt: "Goal: Return one value.",
  solution: "send()",
} as const;

test("the operator reuses Markdown splitting, not the draft placeholders or execution defaults", () => {
  const prompt = [
    "Goal: Sum two values.",
    "",
    "- Accept two numbers.",
    "- Return the sum.",
    "",
    "```input",
    "2 3",
    "```",
    "```output",
    "5",
    "```",
  ].join("\n");
  const { body, notes } = mapLegacyExercise({
    ...block,
    title: "  Add  ",
    prompt,
    solution: "```python\ndef add(a,b): return a+b\n```\n\nAdd both inputs.",
    hints: ["Try addition.", "Use +.", "First value", "Second value"],
    requiredForPracticeCompletion: false,
  });
  expect(notes).toEqual(["requiredForPracticeCompletionDropped"]);
  expect(body).toEqual({
    type: "exercise",
    title: "Add",
    kind: "write",
    introduction: prompt,
    capstone: false,
    statement: {
      goal: "Sum two values.",
      requirements: ["Accept two numbers.", "Return the sum."],
      examples: [{ input: "2 3\n", output: "5\n" }],
      constraints: [],
    },
    hints: [
      { tier: "nudge", text: "Try addition." },
      { tier: "concept", text: "Use +." },
      { tier: "near-solution", text: "First value\n\nSecond value" },
    ],
    files: [
      { role: "starter", path: "main.py", content: "" },
      { role: "solution", path: "solution.py", content: "def add(a,b): return a+b\n" },
    ],
    checks: [],
    explanation: "Add both inputs.",
  });
  const fence = "```ts\nreturn 1;\n```";
  expect(mapLegacyExercise({ ...block, solution: fence }).body).toMatchObject({
    files: [{ path: "main.ts" }, { path: "solution.ts", content: "return 1;\n" }],
    explanation: "return 1;\n",
  });
  for (const solution of [fence + "\n" + fence, "```js\n\n```"])
    expect(mapLegacyExercise({ ...block, solution }).body?.files.at(-1)?.content).toBe(solution);
});

test("predict ignores the fence language; source is optional and read-only; unsupported paths are reported", () => {
  const solution = "```py\n5\n```";
  const predict = { ...block, kind: "predict", solution } as const;
  expect(mapLegacyExercise({ ...predict, starterCode: "  " }).body?.files).toEqual([
    { role: "solution", path: "solution.txt", content: "5\n" },
  ]);
  expect(mapLegacyExercise({ ...predict, starterCode: "print(5)" }).body?.files[0]).toMatchObject({
    path: "main.js",
    role: "readonly",
  });
  expect(
    mapLegacyExercise({ ...block, language: "tsx", kind: "explain", starterCode: "x", solution }),
  ).toMatchObject({
    notes: ["pathUnmapped"],
    body: {
      files: [
        { path: "main.txt", role: "readonly" },
        { path: "solution.md", content: solution },
      ],
      explanation: solution,
    },
  });
  expect(mapLegacyExercise({ ...block, language: "jsx" })).toMatchObject({
    notes: ["pathUnmapped"],
    body: { files: [{ path: "main.txt" }, { path: "solution.txt" }] },
  });
});

test("report every cut and drop while preserving the original prompt", () => {
  const prompt = [
    "# " + "x".repeat(510),
    "",
    "- " + "x".repeat(5001),
    ...Array<string>(24).fill("- keep"),
    "",
    "```input\n" + "x".repeat(5001) + "\n```\n```output\na\n```",
    ...Array<string>(11).fill("```input\n1\n```\n```output\n2\n```"),
  ].join("\n");
  const { notes, body } = mapLegacyExercise({
    ...block,
    prompt,
    title: "x".repeat(121),
    hints: ["a", "b", "x".repeat(50_000), "d"],
  });
  expect(notes).toEqual([
    "titleOmitted",
    "goalTruncated",
    "requirementsDropped",
    "examplesDropped",
    "hintsTruncated",
  ]);
  expect(body).not.toHaveProperty("title");
  expect(body!.introduction).toBe(prompt);
  expect(body!.statement.goal).toBe(prompt.slice(0, 500));
  expect(body!.statement.requirements).toHaveLength(19);
  expect(body!.statement.examples).toHaveLength(9);
  expect(body!.hints[2]!.text).toHaveLength(50_000);
});

test("the operator can preserve maximum lengths without weakening author validation", () => {
  const max = "x".repeat(50_000);
  const { body } = mapLegacyExercise({
    ...block,
    prompt: max,
    starterCode: max,
    solution: max,
    hints: [max],
  });
  expect(body?.files.map((file) => file.content.length)).toEqual([50_000, 50_000]);
  expect(body?.introduction).toBe(max);
  expect(body?.hints[0]?.text).toBe(max);
  expect(MigratedExercise.safeParse({ ...body, kind: "fix" }).success).toBe(false);
  expect(MigratedExercise.safeParse({ ...body, runtime: "node", command: "test" }).success).toBe(
    false,
  );
  for (const kind of ["write", "predict", "explain"] as const) {
    const mapped = mapLegacyExercise({ ...block, kind }).body!;
    expect(mapped).toBeDefined();
    expect(ExerciseV2Input.safeParse(mapped).success).toBe(false);
    const labeled = {
      ...mapped,
      statement: { ...mapped.statement, estimatedMinutes: 5 },
      difficulty: "easy",
    };
    expect(TrackExerciseInput.shape.body.safeParse(labeled).success).toBe(false);
  }
});
