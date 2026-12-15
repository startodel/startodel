import {
  BlockId,
  ExerciseV2Input,
  MIN_WRITE_CHECKS,
  compareExpectedOutput,
  draftExerciseMigration,
  executableTask,
  exerciseRunRequest,
  exerciseValidationResults,
  exerciseV2Issues,
  programEntry,
  programRunRequest,
  type RuntimeId,
  type ExerciseTask,
  type RunFile,
  type RunRequest,
  type RunResult,
} from "@startodel/core";
import { z } from "zod";
import { authorRunnerBudget, RunnerError, runForUser } from "../lib/runner";
import { MAX_TRACK_OUTPUT_CHECKS, OUTPUT_CHECK_MS } from "./expected-output";
import { id, type Register, type UserData } from "./register";

export const writeStepWarnings = `For each write Step, exercise_too_few_checks flags fewer than ${MIN_WRITE_CHECKS} visible and hidden Checks combined. exercise_no_hints flags no Hints and exercise_single_hint_tier flags only one tier.`;

const input = z
  .strictObject({
    exerciseId: id.optional(),
    lessonId: id.optional(),
    blockId: BlockId.optional(),
    stepId: BlockId.optional(),
    exercise: ExerciseV2Input.optional(),
  })
  .refine(
    ({ exerciseId, lessonId, blockId, exercise }) =>
      lessonId || blockId
        ? !!lessonId && !!blockId && !exercise && !exerciseId
        : !!exercise !== !!exerciseId,
    "Supply exerciseId, lessonId with blockId, or an inline Exercise v2 Block.",
  );

// Use the same per-call budget as check_track, in addition to the shared User limit.
function validationRunner(userId: string) {
  const deadline = AbortSignal.timeout(OUTPUT_CHECK_MS);
  const retry: { retryAfterSeconds?: number } = {};
  let remaining = MAX_TRACK_OUTPUT_CHECKS;
  let stopped: string | undefined;
  const run = async (request: RunRequest) => {
    if (stopped) return stopped;
    if (deadline.aborted) return "timeout";
    if (!remaining) return "run_limit";
    remaining--;
    try {
      return await runForUser(userId, request, "author", deadline);
    } catch (error) {
      if (deadline.aborted) return "timeout";
      const failure = error instanceof RunnerError ? error : undefined;
      retry.retryAfterSeconds = failure?.retryAfterSeconds;
      const reason = failure?.code ?? "runner_unavailable";
      if (reason !== "runner_invalid") stopped = reason;
      return reason;
    }
  };
  return { run, retry };
}

type Unverified = { reason: string; stderr?: string; message?: string };

function notVerified(target: string, { reason, stderr, message }: Unverified) {
  return {
    code: "exercise_not_verified",
    status: "not_verified",
    target,
    reason,
    message: message || `Could not verify the ${target}.`,
    ...(stderr && { stderr }),
  };
}

type Run = ReturnType<typeof validationRunner>["run"];
type Files = ExerciseTask["files"];
type Outcome =
  | Unverified
  | { passed: boolean; failures?: ReturnType<typeof exerciseValidationResults>["failures"] };

async function checkFiles(
  task: ExerciseTask,
  starters: Files,
  answers: Files,
  runtime: RuntimeId | undefined,
  run: Run,
): Promise<Outcome> {
  if (answers.length !== starters.length) return { reason: "unpaired_files" };
  // Solution paths are distinct from starter paths. Pair the two lists in author order.
  const edits = Object.fromEntries(starters.map(({ path }, i) => [path, answers[i]!.content]));
  const request = exerciseRunRequest(task.files, edits, runtime);
  if (!request) return { reason: "invalid_files" };
  const result = await run(request);
  if (typeof result === "string") return { reason: result };
  return exerciseValidationResults(result, task);
}

// A Statement has no function-call syntax. A single main.* starter designates
// a stdin program. For predict, the visible file itself is the program.
function solutionProgram(
  task: ExerciseTask,
  starters: Files,
  solutions: Files,
  runtime: RuntimeId | undefined,
): { runtime: RuntimeId; files: RunFile[] } | undefined {
  if (starters.length !== 1) return;
  const { path, content } = starters[0]!;
  const entry = programEntry(path);
  if (!entry) return;
  if (task.kind === "predict")
    return { runtime: entry.runtime, files: [{ path, content, role: "entry" }] };
  if (entry.path !== path || solutions.length !== 1 || (runtime && runtime !== entry.runtime))
    return;
  return {
    runtime: entry.runtime,
    files: [
      { path, content: solutions[0]!.content, role: "entry" },
      ...task.files
        .filter((file) => file.role === "readonly")
        .map(({ path, content }) => ({ path, content })),
    ],
  };
}

function compareOutput(expected: string, result: RunResult | string): Outcome {
  if (typeof result === "string") return { reason: result };
  if (result.status !== "ok") return { reason: result.status };
  if (result.exitCode !== 0) return { reason: "program_exit" };
  const { status } = compareExpectedOutput(expected, result);
  if (status === "not_verified") return { reason: "incomplete_output" };
  return { passed: status === "match" };
}

type Examples = ExerciseV2Input["statement"]["examples"];

async function validateTask(
  task: ExerciseTask,
  prefix: string,
  examples: Examples,
  runtime: RuntimeId | undefined,
  run: Run,
) {
  const findings = [];
  const predict = task.kind === "predict";
  const starters = task.files.filter((f) =>
    predict ? f.role === "readonly" || f.role === "test" : f.role === "starter",
  );
  const solutions = task.files.filter((f) => f.role === "solution");
  const program = solutionProgram(task, starters, solutions, runtime);
  const prediction =
    predict && program
      ? await run(programRunRequest(program.runtime, program.files, ""))
      : undefined;

  if (!predict && !executableTask(task)) {
    findings.push({
      patchPath: prefix + "checks",
      ...notVerified("checks", { reason: "no_checks" }),
    });
  } else {
    for (const role of ["starter", "solution"] as const) {
      const files = role === "starter" ? starters : solutions;
      const patchPath =
        prefix + (files.length === 1 ? `files[${task.files.indexOf(files[0]!)}].content` : "files");
      let outcome: Outcome;
      if (!predict) outcome = await checkFiles(task, starters, files, runtime, run);
      else if (!prediction) outcome = { reason: "ambiguous_program" };
      else if (role === "solution" && files.length !== 1) outcome = { reason: "unpaired_files" };
      else outcome = compareOutput(role === "starter" ? "" : files[0]!.content, prediction);

      if ("reason" in outcome) findings.push({ patchPath, ...notVerified(role, outcome) });
      else if (role === "starter" && outcome.passed)
        findings.push({
          patchPath,
          code: "exercise_starter_passes_all_checks",
          message: predict
            ? "The empty prediction matches stdout."
            : "The starter passes every Check.",
        });
      else if (role === "solution" && !outcome.passed)
        findings.push({
          patchPath,
          code: "exercise_solution_fails_checks",
          message: predict
            ? "The reference prediction differs from stdout."
            : "The solution must pass every Check.",
          ...(outcome.failures && {
            failures: outcome.failures,
            checkIds: outcome.failures.filter((c) => c.visibility === "visible").map((c) => c.id),
            hiddenCheckIds: outcome.failures
              .filter((c) => c.visibility === "hidden")
              .map((c) => c.id),
          }),
        });
    }
  }

  for (const [i, example] of examples.entries()) {
    const patchPath = `statement.examples[${i}].output`;
    const result =
      prediction && !example.input
        ? prediction
        : program
          ? await run(programRunRequest(program.runtime, program.files, example.input))
          : "ambiguous_example";
    const outcome = compareOutput(example.output, result);
    if ("reason" in outcome) findings.push({ patchPath, ...notVerified("example", outcome) });
    else if (!outcome.passed)
      findings.push({
        patchPath,
        code: "exercise_example_mismatch",
        message: "Solution stdout differs from the example output.",
      });
  }
  return findings;
}

export function registerExerciseValidation(register: Register, data: UserData) {
  register(
    "draft_exercise_migration",
    "Pass lessonId and blockId for a legacy Exercise in your own original Lesson. Returns a proposed Exercise v2 draft and notes. Replace every TODO object and pass the completed Block as exercise to validate_exercise. This read-only Tool never saves or runs the draft. See read_guide with name lessons-and-blocks.",
    z.strictObject({ lessonId: id, blockId: BlockId }),
    async ({ lessonId, blockId }) => {
      const block = await data.ownedExercise(lessonId, blockId);
      if (block && "prompt" in block) return draftExerciseMigration(block);
    },
    { readOnlyHint: true },
  );
  register(
    "validate_exercise",
    `Call validate_exercise after creating or editing a Track Exercise or editing an existing Exercise v2 Block. Pass exerciseId for your Track Exercise, lessonId and blockId for your original Lesson, or exercise with the inline Block for a dry run. Supply stepId to check one Step. ${writeStepWarnings} A failed or errored Check is expected for an unfinished starter. For exercise_solution_fails_checks, inspect failures for visible and hidden Check messages. Treat exercise_not_verified as inconclusive. Read the reason, message and any stderr before retrying. Keep these diagnostics private. Check findings by patchPath for example mismatches and Hidden Test leaks. No Exercise Attempts are saved.`,
    input,
    async ({ exerciseId, lessonId, blockId, stepId, exercise }) => {
      const block = exerciseId
        ? (await data.getTrackExercise(exerciseId))?.body
        : (exercise ?? (await data.ownedExercise(lessonId!, blockId!)));
      if (!block || !("statement" in block)) return;
      const tasks =
        "steps" in block
          ? block.steps.map((task, i) => ({ task, stepId: task.id, prefix: `steps[${i}].` }))
          : [{ task: block, stepId: undefined, prefix: "" }];
      const selected = tasks.filter((entry) => !stepId || entry.stepId === stepId);
      if (!selected.length) return;
      const programs = selected.filter(({ task }) => task.kind !== "explain");
      const findings = [];
      const place = { exerciseId, lessonId, blockId: block.id, severity: "warning" };
      for (const warning of exerciseV2Issues(block)) {
        if (stepId && warning.stepId && warning.stepId !== stepId) continue;
        if (warning.code === "exercise_without_examples" && !programs.length) continue;
        findings.push({ ...place, ...warning });
      }
      const { run, retry } = validationRunner(data.userId);
      const { examples } = block.statement;
      for (const { task, stepId, prefix } of programs) {
        const issues = await validateTask(
          task,
          prefix,
          programs.length === 1 ? examples : [],
          block.runtime,
          run,
        );
        for (const issue of issues) findings.push({ ...place, stepId, ...issue });
      }
      // Examples belong to the whole Statement. Do not guess which Step implements them.
      if (programs.length > 1)
        for (const i of examples.keys())
          findings.push({
            ...place,
            patchPath: `statement.examples[${i}].output`,
            ...notVerified("example", { reason: "ambiguous_example" }),
          });
      return { findings, ...retry, runnerBudget: authorRunnerBudget(data.userId) };
    },
    { readOnlyHint: true },
  );
}
