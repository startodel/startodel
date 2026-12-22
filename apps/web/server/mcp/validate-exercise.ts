import {
  BlockId,
  ExerciseV2Input,
  MIN_WRITE_CHECKS,
  compareExpectedOutput,
  executableTask,
  programTask,
  exerciseProbeResults,
  exerciseRunRequest,
  exerciseValidationResults,
  exerciseV2Issues,
  programEntry,
  programRunRequest,
  NODE_RUNTIME,
  PYTHON_RUNTIME,
  type RuntimeId,
  type ExerciseTask,
  type RunFile,
  type RunRequest,
  type RunResult,
} from "@startodel/core";
import { z } from "zod";
import { authorRunnerBudget, RunnerError, runForUser } from "../lib/runner";
import { OUTPUT_CHECK_MS } from "./expected-output";
import {
  TRACK_VALIDATION_MS,
  validationLimit,
  validationPage,
  type Interruption,
} from "./track-validation";
import { id, type Register, type UserData } from "./register";

export const writeStepWarnings = `exercise_without_examples flags missing Statement examples only for write and fix. Do not give examples for predict: stdout is the answer. For each write Step, exercise_too_few_checks flags fewer than ${MIN_WRITE_CHECKS} visible and hidden Checks combined. exercise_no_hints flags no Hints and exercise_single_hint_tier flags only one tier. exercise_hint_leaks_solution flags a Hint that copies a distinctive solution line.`;

const input = z
  .strictObject({
    exerciseId: id.optional(),
    trackId: id.optional(),
    exerciseCursor: z.string().optional(),
    recheck: z.boolean().optional(),
    stepId: BlockId.optional(),
    exercise: ExerciseV2Input.optional(),
  })
  .refine(
    ({ exerciseId, exercise, trackId }) =>
      [exerciseId, exercise, trackId].filter(Boolean).length === 1,
    "Supply exactly one of exerciseId, exercise or trackId.",
  )
  .refine(({ stepId, trackId }) => !stepId || !trackId, "stepId is not available with trackId.")
  .refine(
    ({ exerciseCursor, trackId }) => exerciseCursor === undefined || !!trackId,
    "exerciseCursor requires trackId.",
  );

// Single targets keep their original limits. Batches share a Track-wide
// deadline. Conclusive saved Steps survive an interrupted Exercise.
function validationRunner(userId: string, batchDeadline?: AbortSignal) {
  const deadline = batchDeadline ?? AbortSignal.timeout(OUTPUT_CHECK_MS);
  let interrupted: Interruption | undefined;
  const retry: { retryAfterSeconds?: number } = {};
  let remaining = 10;
  let stopped: string | undefined;
  const run = async (request: RunRequest) => {
    if (interrupted) return interrupted.reason;
    if (stopped) return stopped;
    if (batchDeadline) {
      interrupted = validationLimit(userId, deadline);
      if (interrupted) return interrupted.reason;
    } else {
      if (deadline.aborted) return "timeout";
      if (!remaining) return "run_limit";
      remaining--;
    }
    try {
      return await runForUser(userId, request, "author", deadline);
    } catch (error) {
      if (deadline.aborted) return "timeout";
      const failure = error instanceof RunnerError ? error : undefined;
      retry.retryAfterSeconds = failure?.retryAfterSeconds;
      const reason = failure?.code ?? "runner_unavailable";
      if (batchDeadline && failure?.retryAfterSeconds)
        interrupted = { reason, retryAfterSeconds: failure.retryAfterSeconds };
      if (reason !== "runner_invalid") stopped = reason;
      return reason;
    }
  };
  return {
    run,
    retry,
    get interrupted() {
      return interrupted;
    },
  };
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

function emptyProbeFiles(starters: Files): Files {
  return starters.map((file) => ({ ...file, content: "" }));
}

function starterEqualsEmpty(starters: Files) {
  return starters.every((file) => file.content === "");
}

function examplePrintStub(runtime: RuntimeId, output: string) {
  const literal = JSON.stringify(output.endsWith("\n") ? output.slice(0, -1) : output);
  if (runtime === PYTHON_RUNTIME.id)
    return output.endsWith("\n") ? `print(${literal})\n` : `print(${literal}, end="")\n`;
  if (runtime === NODE_RUNTIME.id)
    return output.endsWith("\n")
      ? `console.log(${literal})\n`
      : `process.stdout.write(${JSON.stringify(output)})\n`;
}

function firstExampleStub(
  task: ExerciseTask,
  starters: Files,
  solutions: Files,
  examples: Examples,
  runtime: RuntimeId | undefined,
) {
  const output = examples[0]?.output;
  if (!output) return;
  const program = solutionProgram(task, starters, solutions, runtime);
  if (!program) return;
  const content = examplePrintStub(program.runtime, output);
  if (!content) return;
  return starters.map((file) => ({ ...file, content }));
}

function plannedProbeRuns(task: ExerciseTask, examples: Examples, runtime: RuntimeId | undefined) {
  if (task.kind !== "write" && task.kind !== "fix") return 0;
  if (!task.checks.some((check) => check.visibility === "hidden")) return 0;
  const starters = task.files.filter((file) => file.role === "starter");
  const solutions = task.files.filter((file) => file.role === "solution");
  let runs = 0;
  if (!(task.kind === "fix" && starterEqualsEmpty(starters))) runs++;
  if (firstExampleStub(task, starters, solutions, examples, runtime)) runs++;
  return runs;
}

type Examples = ExerciseV2Input["statement"]["examples"];
type ProbeKind = "empty" | "first-example";
type ProbeStatus = "rejected" | "accepted" | "skipped" | "inconclusive";
export type ExerciseProbeResult = {
  kind: ProbeKind;
  status: ProbeStatus;
  reason?: string;
  stepId?: string;
};

function skippedProbe(kind: ProbeKind, reason: string): ExerciseProbeResult {
  return { kind, status: "skipped", reason };
}

async function validateTask(
  task: ExerciseTask,
  prefix: string,
  examples: Examples,
  runtime: RuntimeId | undefined,
  run: Run,
  statementExamples: Examples = examples,
) {
  const findings = [];
  const probes: ExerciseProbeResult[] = [];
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
      else if (role === "solution" && !outcome.passed) {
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
        if (task.kind === "write" || task.kind === "fix") {
          probes.push(skippedProbe("empty", "solution failed"));
          probes.push(skippedProbe("first-example", "solution failed"));
        }
      } else if (
        role === "solution" &&
        outcome.passed &&
        (task.kind === "write" || task.kind === "fix")
      ) {
        if (!task.checks.some((check) => check.visibility === "hidden")) {
          probes.push(skippedProbe("empty", "no hidden checks"));
          probes.push(skippedProbe("first-example", "no hidden checks"));
        } else {
          const runProbe = async (
            kind: ProbeKind,
            files: Files,
            probe: "empty" | "first_example",
            message: string,
          ) => {
            if (files.length !== starters.length) {
              probes.push({ kind, status: "inconclusive", reason: "unpaired_files" });
              return;
            }
            const edits = Object.fromEntries(
              starters.map(({ path }, i) => [path, files[i]!.content]),
            );
            const request = exerciseRunRequest(task.files, edits, runtime);
            if (!request) {
              probes.push({ kind, status: "inconclusive", reason: "invalid_files" });
              return;
            }
            const result = await run(request);
            if (typeof result === "string") {
              probes.push({ kind, status: "inconclusive", reason: result });
              return;
            }
            const probed = exerciseProbeResults(result, task);
            if (probed.status === "inconclusive") {
              probes.push({ kind, status: "inconclusive", reason: probed.reason });
              return;
            }
            if (probed.status === "accepted") {
              probes.push({ kind, status: "accepted" });
              findings.push({
                patchPath: prefix + "checks",
                code: "exercise_weak_checks",
                probe,
                message,
              });
            } else probes.push({ kind, status: "rejected" });
          };
          if (task.kind === "fix" && starterEqualsEmpty(starters))
            probes.push(skippedProbe("empty", "fix task with empty starter"));
          else
            await runProbe(
              "empty",
              emptyProbeFiles(starters),
              "empty",
              "Hidden Checks pass an empty starter.",
            );
          const stub = firstExampleStub(task, starters, solutions, statementExamples, runtime);
          if (stub)
            await runProbe(
              "first-example",
              stub,
              "first_example",
              "Hidden Checks pass a stub that prints the first example.",
            );
          else probes.push(skippedProbe("first-example", "no first example stub"));
        }
      }
    }
  }

  for (const [i, example] of examples.entries()) {
    const patchPath = `statement.examples[${i}].output`;
    const result = program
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
  return { findings, probes };
}

type SavedExercise = NonNullable<Awaited<ReturnType<UserData["listTrackExercises"]>>>[number];

async function validate(
  block: ExerciseV2Input | SavedExercise["body"],
  exerciseId: string | undefined,
  stepId: string | undefined,
  run: Run,
  checkpoints?: Awaited<ReturnType<typeof stepStore>>,
  controls?: {
    before?: (key?: string) => Promise<void>;
    limit?: (needed: number) => Interruption | undefined;
    aborted?: () => boolean;
  },
) {
  const tasks =
    "steps" in block
      ? block.steps.map((task, i) => ({ task, stepId: task.id, prefix: `steps[${i}].` }))
      : [{ task: block, stepId: undefined, prefix: "" }];
  const selected = tasks.filter((entry) => !stepId || entry.stepId === stepId);
  if (!selected.length) return;
  const programs = selected.filter(({ task }) => programTask(task));
  const exampleSteps = programs.filter(({ task }) => task.kind === "write" || task.kind === "fix");
  const findings: Record<string, unknown>[] = [];
  const probes: ExerciseProbeResult[] = [];
  const place = { exerciseId, severity: "warning" };
  for (const warning of exerciseV2Issues(block)) {
    if (stepId && warning.stepId && warning.stepId !== stepId) continue;
    if (warning.code === "exercise_without_examples" && !exampleSteps.length) continue;
    findings.push({ ...place, ...warning });
  }
  const { examples } = block.statement;
  for (const { task, stepId, prefix } of programs) {
    const key = stepId ?? "_single";
    const saved = checkpoints?.rows?.get(key);
    if (saved) {
      findings.push(...saved.findings);
      probes.push(...saved.probes);
      continue;
    }
    await controls?.before?.(stepId);
    const stepExamples =
      exampleSteps.length === 1 && exampleSteps[0]!.task === task ? examples : [];
    const check = (withRun: Run) =>
      validateTask(task, prefix, stepExamples, block.runtime, withRun, examples);
    if (controls?.limit) {
      let needed = 0;
      await check(async () => {
        needed++;
        return "preflight";
      });
      needed += plannedProbeRuns(task, examples, block.runtime);
      const stopped = controls.limit(needed);
      if (stopped) return { findings, probes, stopped };
    }
    const result = await check(run);
    const issues = result.findings.map((issue) => ({ ...place, stepId, ...issue }));
    const checkedProbes = result.probes.map((probe) => (stepId ? { ...probe, stepId } : probe));
    findings.push(...issues);
    probes.push(...checkedProbes);
    if (!controls?.aborted?.()) {
      // A targeted write/fix may run Statement examples that cannot be assigned
      // to one Step during a full mixed-Exercise check. Only store shared findings.
      const fullExampleCount = tasks.filter(
        ({ task }) => task.kind === "write" || task.kind === "fix",
      ).length;
      const recorded = await checkpoints?.save(
        key,
        fullExampleCount > 1
          ? issues.filter((issue) => !issue.patchPath.startsWith("statement.examples["))
          : issues,
        checkedProbes,
      );
      if (recorded === false) {
        findings.push({ ...place, stepId, ...notVerified("Step", { reason: "superseded" }) });
        break;
      }
    }
  }
  // The Statement cannot distinguish between multiple write or fix Steps.
  if (exampleSteps.length > 1)
    for (const i of examples.keys())
      findings.push({
        ...place,
        patchPath: `statement.examples[${i}].output`,
        ...notVerified("example", { reason: "ambiguous_example" }),
      });
  return { findings, probes };
}

type VerificationTarget = NonNullable<
  Awaited<ReturnType<UserData["verifications"]["exerciseTarget"]>>
>;
async function stepStore(
  data: UserData,
  target: VerificationTarget,
  fresh = false,
  selected = false,
) {
  const rows =
    selected || fresh
      ? undefined
      : await data.verifications.checkpoints(target.id, target.contentHash);
  let restart = fresh && !selected;
  return {
    rows,
    get restart() {
      return restart;
    },
    async save(key: string, findings: Record<string, unknown>[], probes: ExerciseProbeResult[]) {
      const saved = await data.verifications.saveCheckpoint(target, key, findings, probes, restart);
      if (saved) restart = false;
      return saved;
    },
  };
}
function probeCounts(probes: ExerciseProbeResult[]) {
  const counts = { rejected: 0, accepted: 0, skipped: 0, inconclusive: 0 };
  for (const probe of probes) counts[probe.status]++;
  return counts;
}

export function addProbeCounts(
  counts: ReturnType<typeof probeCounts>,
  probes: ExerciseProbeResult[] | undefined,
) {
  for (const probe of probes ?? []) counts[probe.status]++;
}

async function saveExercise(
  data: UserData,
  target: VerificationTarget,
  findings: Record<string, unknown>[],
  probes: ExerciseProbeResult[],
) {
  if (findings.some((f) => f.code === "exercise_not_verified")) return;
  const saved = await data.verifications.finishExercise(
    target,
    findings.length || probes.length ? { findings, probes } : null,
    findings.length ? "failed" : "passed",
  );
  if (saved === false)
    findings.push({
      exerciseId: target.id,
      severity: "warning",
      ...notVerified("Exercise", { reason: "superseded" }),
    });
}

export async function verifyExerciseTarget(
  data: UserData,
  target: VerificationTarget,
  deadline: AbortSignal,
  fresh = false,
  before?: (key?: string) => Promise<void>,
) {
  const cp = await stepStore(data, target, fresh);
  const runner = validationRunner(data.userId, deadline);
  const result = await validate(target.body, target.id, undefined, runner.run, cp, {
    before,
    limit: (n) => validationLimit(data.userId, deadline, n),
    aborted: () =>
      !!runner.interrupted ||
      (deadline.aborted &&
        (deadline.reason === "canceled" || deadline.reason === "server_restarted")),
  });
  const stopped = deadline.aborted
    ? { reason: "timeout" }
    : (result?.stopped ?? runner.interrupted);
  if (!stopped && result) await saveExercise(data, target, result.findings, result.probes);
  return { result, stopped, restart: cp.restart };
}

async function validateTrack(
  data: UserData,
  trackId: string,
  exerciseCursor?: string,
  recheck = false,
) {
  const deadline = AbortSignal.timeout(TRACK_VALIDATION_MS);
  const items = await data.verifications.trackTargets(trackId);
  if (!items) return;
  const page = validationPage(
    trackId,
    "exerciseCursor",
    items.map(({ id }) => id),
    exerciseCursor,
  );
  const rows = recheck ? undefined : await data.verifications.exercises(trackId);
  let cached = 0;
  const failed = [];
  const unverified = [];
  const inconclusive = [];
  const probes = probeCounts([]);
  let stopped: Interruption | undefined;
  let index = page.start;
  let freshBoundary = false;
  for (; index < items.length; index++) {
    const target = items[index]!;
    const { id: exerciseId, position } = target;
    if (deadline.aborted) {
      stopped = { reason: "timeout" };
      break;
    }
    const row = rows?.get(exerciseId);
    if (row?.contentHash === target.contentHash) {
      cached++;
      addProbeCounts(probes, row.probes);
      const listed = {
        exerciseId,
        position,
        findings: row.findings,
        ...(row.probes.length && { probes: row.probes }),
        cached: true,
      };
      if (row.status === "failed") failed.push({ ...listed, status: "failed" });
      else if (row.probes.some((probe) => probe.status === "inconclusive"))
        inconclusive.push({ ...listed, status: "passed" });
      continue;
    }
    // A continuation of the same fresh pass reuses the Steps that its preceding
    // page completed; every newly entered Exercise still starts from scratch.
    const fresh = recheck && !(index === page.start && page.resumesFreshExercise);
    const verified = await verifyExerciseTarget(data, target, deadline, fresh);
    const { result } = verified;
    stopped = verified.stopped;
    if (stopped) {
      freshBoundary = recheck && !verified.restart;
      break;
    }
    addProbeCounts(probes, result?.probes);
    const listedProbes = result?.probes ?? [];
    const hasInconclusive = listedProbes.some((probe) => probe.status === "inconclusive");
    if (!result?.findings.length && !hasInconclusive) continue;
    const entry = {
      exerciseId,
      position,
      findings: result?.findings ?? [],
      ...(listedProbes.length && { probes: listedProbes }),
    };
    if (result?.findings.some(({ code }) => code !== "exercise_not_verified"))
      failed.push({ ...entry, status: "failed" });
    else if (result?.findings.length) unverified.push({ ...entry, status: "not_verified" });
    else inconclusive.push({ ...entry, status: "passed" });
  }
  return {
    summary: {
      total: items.length,
      cached,
      passed: index - page.start - failed.length - unverified.length,
      failed: failed.length,
      notVerified: unverified.length,
      probes,
      ...page.counts(index),
    },
    exercises: [...failed, ...unverified, ...inconclusive],
    ...page.continuation(index, freshBoundary),
    ...stopped,
    runnerBudget: authorRunnerBudget(data.userId),
  };
}

export function registerExerciseValidation(register: Register, data: UserData) {
  register(
    "validate_exercise",
    `Call validate_exercise after creating or editing a Track Exercise. Pass exerciseId for your Track Exercise or exercise with the inline body for a dry run. Supply stepId to check one Step. Those single targets allow 10 runs in 10 seconds. Alternatively pass trackId alone as the original Owner for a batch in position order, up to ${TRACK_VALIDATION_MS / 1000} seconds per call. Read summary (total, passed, failed, notVerified, probes, pending, checkedBefore on continuation) then exercises with findings or inconclusive probes, failed first. If budgetCanFit is false, requiredRuns exceeds a whole author minute: inspect individual Steps instead of retrying. Otherwise wait retryAfterSeconds if present and pass nextCursor as exerciseCursor with trackId while pending. Completed Steps are checkpointed; the cursor resumes at the first unverified Step. Batch validation reuses unchanged conclusive results (summary.cached); set recheck for fresh runs. Full single-Exercise validation warms the cache; a selected Step always runs live. For a whole Track prefer start_track_verification. An answer Step needs acceptedAnswers for text or value and a nonnegative tolerance for number. An order Step needs 3 to 10 items with distinct ids and nonempty text. For a written answer, an explain Step needs a rubric and runs nothing. Validation checks structure, not the learner’s answer. Runner diagnostics apply only to write, fix and predict Steps. ${writeStepWarnings} Examples are checked only against write and fix solutions. A failed or errored Check is expected for an unfinished starter. For exercise_solution_fails_checks, inspect failures for visible and hidden Check messages. After a write or fix solution is checked, probes reports empty and first-example as rejected, accepted, skipped or inconclusive. accepted still emits exercise_weak_checks. skipped names why a probe did not run. rejected also covers a Hidden Test that fails to load or import. inconclusive is a timeout or Runner error: it does not fail the Exercise or block caching, but re-run before treating the probe as rejected. Treat exercise_not_verified as inconclusive. Read the reason, message and any stderr before retrying. Keep these diagnostics private. Check findings by patchPath for example mismatches and Hidden Test leaks. No Exercise Attempts are saved.`,
    input,
    async ({ exerciseId, stepId, exercise, trackId, exerciseCursor, recheck }) => {
      if (trackId) return validateTrack(data, trackId, exerciseCursor, recheck);
      const target = exerciseId ? await data.verifications.exerciseTarget(exerciseId) : undefined;
      const block = target?.body ?? exercise;
      if (!block) return;
      const { run, retry } = validationRunner(data.userId);
      const cp = target ? await stepStore(data, target, recheck, !!stepId) : undefined;
      const result = await validate(block, exerciseId, stepId, run, cp);
      if (!result) return;
      if (target && !stepId) await saveExercise(data, target, result.findings, result.probes);
      return {
        findings: result.findings,
        probes: result.probes,
        ...retry,
        runnerBudget: authorRunnerBudget(data.userId),
      };
    },
    { readOnlyHint: true },
  );
}
