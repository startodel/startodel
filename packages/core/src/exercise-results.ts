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
function excerpt(text: string) {
  return text.slice(0, 500).replaceAll("\0", "�").toWellFormed();
}

/** Accept only complete per-file reports. Program output is never parsed as an event. */
export function exerciseRunResults(
  result: RunResult,
  { checks, files }: Pick<ExerciseTask, "checks" | "files">,
): ExerciseReport {
  const hiddenChecks = checks
    .filter((c) => c.visibility === "hidden")
    .map(({ title }) => ({ title }));
  const incomplete: ExerciseReport = {
    runResults: {
      version: 2,
      status: "error",
      message: "The run did not produce a complete test report.",
      tests: [],
    },
    hiddenChecks,
  };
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
        if (!check || outcomes.has(id) || suite.hidden !== (check.visibility === "hidden"))
          return incomplete;
        if (item.type === "test:pass") {
          suite.passed++;
          outcomes.set(id, { status: "pass", message: "", suite });
        } else {
          suite.failed++;
          outcomes.set(id, {
            status: item.data.assertion ? "fail" : "error",
            message: suite.hidden ? "" : excerpt(item.data.message),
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
  const tests: CheckResult[] = [];
  const hidden: ExerciseReport["hiddenChecks"] = [];
  for (const { id, title, visibility, onFail } of checks) {
    const { status, message, suite } = outcomes.get(id)!;
    if (visibility === "hidden") hidden.push({ title, ...(status !== "pass" && { onFail }) });
    else tests.push({ name: title, status, message, output: suite.output });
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
  const compared = compareExpectedOutput(prediction, result);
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
