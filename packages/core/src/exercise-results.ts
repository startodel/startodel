import { z } from "zod";
import type { ExerciseTask } from "./content.ts";
import { compareExpectedOutput, type RunResult } from "./runner.ts";

type Status = "pass" | "fail" | "error";
type CheckResult = { name: string; status: Status; message: string; output: string };
export type ExerciseReport = {
  runResults: { version: 2; status: Status; message?: string; tests: CheckResult[] };
  hiddenChecks: { title: string; onFail?: string }[];
};

const event = z.discriminatedUnion("type", [
  z.object({
    file: z.string(),
    type: z.enum(["test:stdout", "test:stderr"]),
    data: z.object({ message: z.string() }),
  }),
  z.object({
    file: z.string(),
    type: z.literal("test:pass"),
    data: z.object({ name: z.string() }),
  }),
  z.object({
    file: z.string(),
    type: z.literal("test:fail"),
    data: z.object({ name: z.string(), assertion: z.boolean(), message: z.string() }),
  }),
  z.object({
    file: z.string(),
    type: z.literal("test:summary"),
    data: z.object({ tests: z.int(), passed: z.int(), failed: z.int(), success: z.boolean() }),
  }),
]);

// PostgreSQL jsonb cannot store NUL or a split surrogate pair.
function excerpt(text: string, limit = 500) {
  return text.slice(0, limit).replaceAll("\0", "�").toWellFormed();
}

type TestTask = Pick<ExerciseTask, "checks" | "files">;

/** Accept only complete per-file reports. Program output is never parsed as an event. */
function parseReport(result: RunResult, { checks, files }: TestTask) {
  const incomplete = { stderr: result.stderr, message: "" };
  if (
    result.status !== "ok" ||
    result.signal !== null ||
    result.stdoutTruncated ||
    result.stderrTruncated ||
    !checks.length
  )
    return incomplete;

  const suites = new Map(
    files
      .filter((f) => f.role === "test" || f.role === "hiddenTest")
      .map((f) => [
        f.path,
        { hidden: f.role === "hiddenTest", passed: 0, failed: 0, done: false, output: "" },
      ]),
  );
  type Suite = NonNullable<ReturnType<typeof suites.get>>;
  const outcomes = new Map<string, { status: Status; message: string; suite: Suite }>();
  try {
    for (const line of result.stdout.trim().split("\n")) {
      const item = event.parse(JSON.parse(line));
      const suite = suites.get(item.file);
      if (!suite) return incomplete;
      if (item.type === "test:stdout" || item.type === "test:stderr") {
        if (item.type === "test:stderr") incomplete.stderr += item.data.message;
        if (!suite.hidden) suite.output = excerpt(suite.output + item.data.message);
        continue;
      }
      if (suite.done) return incomplete;
      if (item.type === "test:summary") {
        const { tests, passed, failed, success } = item.data;
        if (
          !tests ||
          tests !== passed + failed ||
          passed !== suite.passed ||
          failed !== suite.failed ||
          success !== (failed === 0)
        )
          return incomplete;
        suite.done = true;
      } else if (item.type === "test:pass" || item.type === "test:fail") {
        const id = item.data.name;
        const check = checks.find((c) => c.id === id);
        // Node names a failed import after the test file instead of a Check.
        if (!check && item.type === "test:fail") incomplete.message = item.data.message;
        if (!check || outcomes.has(id) || suite.hidden !== (check.visibility === "hidden"))
          return incomplete;
        if (item.type === "test:pass") {
          suite.passed++;
          outcomes.set(id, { status: "pass", message: "", suite });
        } else {
          suite.failed++;
          outcomes.set(id, {
            status: item.data.assertion ? "fail" : "error",
            message: item.data.message,
            suite,
          });
        }
      }
    }
  } catch {
    return incomplete;
  }
  if (outcomes.size !== checks.length || [...suites.values()].some((s) => !s.done))
    return incomplete;
  const statuses = [...outcomes.values()].map((o) => o.status);
  const passed = statuses.every((s) => s === "pass");
  if (result.exitCode !== (passed ? 0 : 1)) return incomplete;
  return { outcomes, statuses, passed };
}

export type ExerciseProbeEvaluation =
  | { status: "accepted" | "rejected" }
  | { status: "inconclusive"; reason: string };

function hiddenSuite(result: RunResult, { checks, files }: TestTask) {
  const hidden = checks.filter((check) => check.visibility === "hidden");
  const suites = new Map(
    files
      .filter((file) => file.role === "hiddenTest")
      .map((file) => [file.path, { passed: 0, failed: 0, done: false }]),
  );
  const outcomes = new Map<string, Status>();
  if (!hidden.length || !suites.size) return { completed: false, failed: 1 };
  try {
    for (const line of result.stdout.trim().split("\n")) {
      if (!line) continue;
      const item = event.parse(JSON.parse(line));
      const suite = suites.get(item.file);
      // Visible suites may fail to import. Probe classification uses Hidden Tests only.
      if (!suite) continue;
      if (item.type === "test:stdout" || item.type === "test:stderr") continue;
      if (suite.done) return { completed: false, failed: 1 };
      if (item.type === "test:summary") {
        const { tests, passed, failed, success } = item.data;
        if (
          !tests ||
          tests !== passed + failed ||
          passed !== suite.passed ||
          failed !== suite.failed ||
          success !== (failed === 0)
        )
          return { completed: false, failed: 1 };
        suite.done = true;
      } else if (item.type === "test:pass" || item.type === "test:fail") {
        const id = item.data.name;
        const check = hidden.find((entry) => entry.id === id);
        // Node names a failed import after the test file instead of a Check.
        if (!check || outcomes.has(id)) return { completed: false, failed: 1 };
        if (item.type === "test:pass") {
          suite.passed++;
          outcomes.set(id, "pass");
        } else {
          suite.failed++;
          outcomes.set(id, item.data.assertion ? "fail" : "error");
        }
      }
    }
  } catch {
    return { completed: false, failed: 1 };
  }
  const completed =
    outcomes.size === hidden.length && [...suites.values()].every((suite) => suite.done);
  const failed = [...outcomes.values()].filter((status) => status !== "pass").length;
  return { completed, failed: completed ? failed : Math.max(failed, 1) };
}

/** Anti-cheat probes judge Hidden Tests only, including deterministic import failures. */
export function exerciseProbeResults(result: RunResult, task: TestTask): ExerciseProbeEvaluation {
  if (result.status !== "ok") return { status: "inconclusive", reason: result.status };
  if (result.signal !== null || result.stdoutTruncated || result.stderrTruncated)
    return { status: "inconclusive", reason: "incomplete_report" };
  const hidden = hiddenSuite(result, task);
  if (hidden.completed) return { status: hidden.failed === 0 ? "accepted" : "rejected" };
  if (result.exitCode !== null && result.exitCode !== 0) return { status: "rejected" };
  return { status: "inconclusive", reason: "incomplete_report" };
}

/** Author validation only. Exercise Attempts must never include hidden diagnostics. */
export function exerciseValidationResults(result: RunResult, task: TestTask) {
  const report = parseReport(result, task);
  if ("stderr" in report)
    return {
      reason: result.status === "ok" ? "incomplete_report" : result.status,
      stderr: excerpt(report.stderr, 1024),
      message: excerpt(report.message, 1024),
    };
  const failures = task.checks.flatMap(({ id, visibility }) => {
    const { status, message } = report.outcomes.get(id)!;
    return status === "pass" ? [] : [{ id, visibility, message: excerpt(message, 1024) }];
  });
  return { passed: report.passed, failures };
}

export function exerciseRunResults(result: RunResult, task: TestTask): ExerciseReport {
  const report = parseReport(result, task);
  const { checks } = task;
  if ("stderr" in report)
    return {
      runResults: {
        version: 2,
        status: "error",
        message: "The run did not produce a complete test report.",
        tests: [],
      },
      hiddenChecks: checks.filter((c) => c.visibility === "hidden").map(({ title }) => ({ title })),
    };
  const { outcomes, statuses, passed } = report;
  const tests: CheckResult[] = [];
  const hidden: ExerciseReport["hiddenChecks"] = [];
  for (const { id, title, visibility, onFail } of checks) {
    const { status, message, suite } = outcomes.get(id)!;
    if (visibility === "hidden") hidden.push({ title, ...(status !== "pass" && { onFail }) });
    else tests.push({ name: title, status, message: excerpt(message), output: suite.output });
  }
  return {
    runResults: statuses.every((s) => s === "error")
      ? { version: 2, status: "error", message: "All tests encountered errors.", tests }
      : { version: 2, status: passed ? "pass" : "fail", tests },
    hiddenChecks: hidden,
  };
}

/** One comparison against complete stdout from the visible program. */
export function predictionReport(
  goal: string,
  prediction: string,
  result: RunResult,
): ExerciseReport {
  // Program stdout is expected; the learner's prediction is actual.
  const compared = compareExpectedOutput(result.stdout, { ...result, stdout: prediction });
  if (result.exitCode !== 0 || compared.status === "not_verified") {
    return {
      runResults: {
        version: 2,
        status: "error",
        tests: [],
        message: "The program did not produce complete output.",
      },
      hiddenChecks: [],
    };
  }
  const status = compared.status === "match" ? "pass" : "fail";
  const output = excerpt(result.stdout);
  const message =
    compared.status === "match"
      ? ""
      : result.stdout.length + prediction.length > 200
        ? compared.diff
        : `Expected ${JSON.stringify(output)}, actual ${JSON.stringify(excerpt(prediction))}`;
  return {
    runResults: { version: 2, status, tests: [{ name: goal, status, message, output }] },
    hiddenChecks: [],
  };
}
