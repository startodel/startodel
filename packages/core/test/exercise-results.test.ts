import { expect, test } from "vite-plus/test";
import {
  exerciseRunRequest,
  predictionReport,
  RUN_LIMITS,
  exerciseProbeResults,
  exerciseRunResults,
  exerciseValidationResults,
  type RunResult,
  type ExerciseTask,
} from "@startodel/core";

const task = {
  files: [
    { path: "a.js", role: "test", content: "" },
    { path: "b.js", role: "hiddenTest", content: "" },
  ],
  checks: [
    { id: "b", visibility: "hidden", title: "Boundary", onFail: "Check zero." },
    { id: "last", visibility: "visible", title: "Second", onFail: "" },
    { id: "first", visibility: "visible", title: "First", onFail: "" },
  ],
} satisfies Pick<ExerciseTask, "files" | "checks">;

const ok: RunResult = {
  status: "ok",
  exitCode: 0,
  signal: null,
  stdout: "",
  stderr: "",
  stdoutTruncated: false,
  stderrTruncated: false,
  time: { cpu: 1, wall: 2 },
  memory: 1,
};
const entry = (file: string, type: string, data: object) =>
  JSON.stringify({ file, type: "test:" + type, data }) + "\n";
const pass = (name: string, file = "a.js") => entry(file, "pass", { name });
const summary = (file: string, passed: number, failed = 0) =>
  entry(file, "summary", { tests: passed + failed, passed, failed, success: !failed });
const visible = pass("first") + pass("last") + summary("a.js", 2);
const hidden = pass("b", "b.js") + summary("b.js", 1);
function report(stdout: string, changes: Partial<RunResult> = {}) {
  return exerciseRunResults({ ...ok, stdout, ...changes }, task);
}

test("a complete successful report follows authored order and keeps hidden ids out", () => {
  expect(report(visible + hidden)).toEqual({
    runResults: {
      version: 2,
      status: "pass",
      tests: [
        { name: "Second", status: "pass", message: "", output: "" },
        { name: "First", status: "pass", message: "", output: "" },
      ],
    },
    hiddenChecks: [{ title: "Boundary" }],
  });
});

const failure = (name: string, assertion: boolean, file = "a.js", message = "Unexpected value") =>
  entry(file, "fail", { name, assertion, message });
const failedHidden =
  entry("b.js", "stdout", { message: "SECRET log" }) +
  failure("b", true, "b.js", "SECRET assertion") +
  summary("b.js", 0, 1);
test("hidden failures change the result and reveal only their clue", () => {
  const failed = report(visible + failedHidden, { exitCode: 1, stderr: "SECRET stack" });
  expect(failed.hiddenChecks).toEqual([{ title: "Boundary", onFail: "Check zero." }]);
  expect(failed.runResults.status).toBe("fail");
  expect(JSON.stringify(failed)).not.toContain("SECRET");
});
test("visible assertions and exceptions retain bounded diagnostics and program output", () => {
  const failed = report(
    entry("a.js", "stdout", { message: "x".repeat(501) }) +
      failure("first", true, "a.js", "Expected 3, actual 2") +
      failure("last", false, "a.js", "Oops" + "!".repeat(2000)) +
      summary("a.js", 0, 2) +
      hidden,
    { exitCode: 1 },
  );
  expect(failed.runResults).toMatchObject({
    status: "fail",
    tests: [
      { status: "error", message: expect.stringMatching(/^Oops/) },
      { status: "fail", message: "Expected 3, actual 2", output: "x".repeat(500) },
    ],
  });
  expect(failed.runResults.tests[0]!.message.length).toBeLessThan(2000);
});

test("all exceptions give a safe top-level error with visible diagnostics", () => {
  const result = report(
    failure("first", false) +
      failure("last", false) +
      summary("a.js", 0, 2) +
      failure("b", false, "b.js", "SECRET") +
      summary("b.js", 0, 1),
    { exitCode: 1 },
  );
  expect(result.runResults).toMatchObject({
    status: "error",
    message: expect.any(String),
    tests: [{ status: "error" }, { status: "error" }],
  });
  expect(JSON.stringify(result)).not.toContain("SECRET");
});
test("a complete hidden-only error gives the author a bounded failure and the learner only a clue", () => {
  const hiddenTask = { files: [task.files[1]!], checks: [task.checks[0]!] };
  const message = "SECRET".repeat(500);
  const stdout = failure("b", false, "b.js", message) + summary("b.js", 0, 1);
  const result = { ...ok, stdout, exitCode: 1 };
  expect(exerciseValidationResults(result, hiddenTask)).toEqual({
    passed: false,
    failures: [{ id: "b", visibility: "hidden", message: message.slice(0, 1024) }],
  });
  const learner = exerciseRunResults(result, hiddenTask);
  expect(learner.hiddenChecks).toEqual([{ title: "Boundary", onFail: "Check zero." }]);
  expect(JSON.stringify(learner)).not.toContain("SECRET");
});
test("empty, forged, missing, duplicate, inconsistent and unfinished reports cannot verify a run", () => {
  for (const text of [
    "",
    "SECRET",
    visible,
    hidden,
    visible + pass("b", "b.js"),
    visible + hidden + hidden,
    entry("a.js", "stdout", { message: visible + hidden }),
    pass("first") + pass("first") + summary("a.js", 2) + hidden,
    pass("first") + pass("unexpected") + summary("a.js", 2) + hidden,
    visible + pass("b") + summary("b.js", 1),
    visible + hidden + "{",
    visible + hidden + failure("first", true),
  ]) {
    const value = report(text, { stderr: "SECRET" });
    expect(value.runResults).toMatchObject({ status: "error", message: expect.any(String) });
    expect(JSON.stringify(value)).not.toContain("SECRET");
  }
});
test("crashes, truncation and resource limits override even a complete passing report", () => {
  for (const change of [
    { exitCode: 1 },
    { exitCode: null },
    { signal: "SIGKILL" },
    { stdoutTruncated: true },
    { stderrTruncated: true },
    ...(["timeout", "output_limit", "memory_limit", "error"] as const).map((status) => ({
      status,
    })),
  ]) {
    expect(report(visible + hidden, change).runResults.status).toBe("error");
  }
});

test("only the exact starters can be replaced, preserving the stored fixtures and tests", () => {
  const files: ExerciseTask["files"] = [
    ...task.files,
    { path: "input", role: "readonly", content: "fixture" },
    { path: "answer.js", role: "solution", content: "secret" },
    { path: "x.js", role: "starter", content: "stub" },
  ];
  const edits = { "x.js": "answer" };
  expect(exerciseRunRequest(files, edits, "node-26")).toMatchObject({
    command: "test",
    runtime: "node-26",
    limits: RUN_LIMITS,
    files: [
      { path: "a.js", role: "test", content: "" },
      { path: "input", content: "fixture" },
      { path: "x.js", content: "answer" },
      { path: "b.js", role: "hidden", content: "" },
    ],
  });
  for (const path of ["a.js", "b.js", "input", "answer.js", "../x.js", "__proto__"])
    expect(exerciseRunRequest(files, { ...edits, [path]: "edited" }, "node-26")).toBeUndefined();
  expect(exerciseRunRequest(files, {}, "node-26")).toBeUndefined();
  expect(exerciseRunRequest(files, { "x.js": "x".repeat(12001) }, "node-26")).toBeUndefined();
  const large = Array.from({ length: 5 }, (_, i) => ({
    path: String(i),
    role: "starter" as const,
    content: "",
  }));
  expect(
    exerciseRunRequest(
      [...files, ...large],
      {
        ...edits,
        ...Object.fromEntries(large.map((f) => [f.path, "x".repeat(11000)])),
      },
      "node-26",
    ),
  ).toBeUndefined();
});

test("prediction Checks compare exact stdout and leave incomplete runs unassessed", () => {
  const result = { ...ok, stdout: "3\n" };
  expect(predictionReport("Next", "3", result).runResults).toMatchObject({
    status: "fail",
    tests: [{ output: "3\n", message: 'Expected "3\\n", actual "3"' }],
  });
  const long = "x".repeat(501);
  const mismatch = predictionReport("Next", long + "b", { ...ok, stdout: long + "a" }).runResults;
  expect(mismatch.status).toBe("fail");
  expect(mismatch.tests[0]!.output).toHaveLength(500);
  expect(mismatch.tests[0]!.message).toBe(
    'Line 1, expected …"xxxxxxxxxxxxa", actual …"xxxxxxxxxxxxb"',
  );
  for (const change of [
    { exitCode: 1 },
    { stdoutTruncated: true },
    { status: "timeout" },
  ] as const) {
    expect(predictionReport("Next", "3\n", { ...result, ...change }).runResults).toMatchObject({
      status: "error",
      tests: [],
    });
  }
});

const importFail = (file: string, message: string) =>
  entry(file, "fail", { name: file, assertion: false, message });

test("probe evaluation rejects Hidden Test import failures and accepts a weak hidden suite", () => {
  const nodeVisibleImport =
    importFail(
      "a.js",
      "The requested module './main.mjs' does not provide an export named 'scheduleReady'",
    ) + hidden;
  expect(exerciseProbeResults({ ...ok, stdout: nodeVisibleImport, exitCode: 1 }, task)).toEqual({
    status: "accepted",
  });
  expect(
    exerciseValidationResults({ ...ok, stdout: nodeVisibleImport, exitCode: 1 }, task),
  ).toMatchObject({
    reason: "incomplete_report",
  });

  const nodeHiddenImport = visible + importFail("b.js", "does not provide an export named 'inc'");
  expect(exerciseProbeResults({ ...ok, stdout: nodeHiddenImport, exitCode: 1 }, task)).toEqual({
    status: "rejected",
  });

  const pythonImport = {
    ...ok,
    stdout: "",
    stderr: "ImportError: cannot import name 'increment' from 'main'",
    exitCode: 1,
  };
  expect(exerciseProbeResults(pythonImport, task)).toEqual({ status: "rejected" });

  expect(exerciseProbeResults({ ...ok, stdout: visible + hidden }, task)).toEqual({
    status: "accepted",
  });
  expect(
    exerciseProbeResults({ ...ok, stdout: visible + failedHidden, exitCode: 1 }, task),
  ).toEqual({ status: "rejected" });
});

test("probe evaluation leaves an incomplete hidden suite inconclusive unless the run exited nonzero", () => {
  for (const result of [
    { ...ok, stdout: "", exitCode: 0 },
    { ...ok, stdout: "not-json\n", exitCode: 0 },
    { ...ok, stdout: "", exitCode: null },
  ]) {
    expect(exerciseProbeResults(result, task)).toEqual({
      status: "inconclusive",
      reason: "incomplete_report",
    });
  }
});

test("probe evaluation keeps Runner infrastructure failures inconclusive", () => {
  const complete = { ...ok, stdout: visible + hidden };
  for (const [change, reason] of [
    [{ status: "timeout" }, "timeout"],
    [{ status: "memory_limit" }, "memory_limit"],
    [{ status: "error" }, "error"],
    [{ signal: "SIGKILL" }, "incomplete_report"],
    [{ stdoutTruncated: true }, "incomplete_report"],
    [{ stderrTruncated: true }, "incomplete_report"],
  ] as const) {
    expect(exerciseProbeResults({ ...complete, ...change }, task)).toEqual({
      status: "inconclusive",
      reason,
    });
  }
});

test("Exercise test requests carry the authored Python runtime and version", () => {
  const files: ExerciseTask["files"] = [
    { path: "answer.py", role: "solution", content: "secret" },
    { path: "main.py", role: "starter", content: "pass" },
    { path: "test_main.py", role: "test", content: "import unittest" },
  ];
  expect(exerciseRunRequest(files, { "main.py": "print(2)" }, "python-3.15")).toEqual({
    command: "test",
    runtime: "python-3.15",
    version: "3.15.3",
    stdin: "",
    limits: RUN_LIMITS,
    files: [
      { path: "main.py", content: "print(2)" },
      { path: "test_main.py", role: "test", content: "import unittest" },
    ],
  });
});
