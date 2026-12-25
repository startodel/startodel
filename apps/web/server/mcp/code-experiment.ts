import {
  BlockId,
  MAX_CODE_FILE_LENGTH,
  NonemptyText,
  TrackLanguage,
  blockHash,
  canonicalHash,
  compareExpectedOutput,
  effectiveCodeMode,
  incompleteRunReason,
  lessonStructure,
  type Block,
  type RunRequest,
} from "@startodel/core";
import { z } from "zod";
import { authorRunnerBudget, codeRunRequest, RunnerError, runForUser } from "../lib/runner";
import type { UserData } from "./register";
import { validationLimit } from "./track-validation";

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const literal = z
  .string()
  .max(MAX_CODE_FILE_LENGTH)
  .refine((s) => s.isWellFormed() && !s.includes("\r"), "Use LF line endings.");
const quote = NonemptyText.max(1200);
const action = {
  reset: quote
    .optional()
    .describe("Exact visible instruction to restore the original files before this Run."),
  replace: z
    .strictObject({
      quote: quote.describe("Exact visible instruction for this edit."),
      path: z.string().min(1).max(1024).optional(),
      find: literal.min(1),
      with: literal,
    })
    .optional(),
};
const target = {
  lessonId: z.guid(),
  revision: z.int().positive(),
  blockId: BlockId,
  hash: digest,
  language: TrackLanguage,
  instructionBlockId: BlockId,
  snapshot: digest,
};
const stdout = z.string().max(4096);
const measurement = z
  .strictObject({
    prefix: NonemptyText.max(100).refine((s) => !/[\r\n]/.test(s)),
    min: z.number(),
    max: z.number(),
    variable: z.literal(true).optional(),
  })
  .refine(
    ({ min, max, variable }) => (variable ? min < max : min <= max),
    "Use an ordered range with room for variation when variable.",
  );
const change = z.strictObject({
  direction: z.enum(["increase", "decrease"]),
  byAtLeast: z.number().positive(),
});
export const CodeExperiment = z.union([
  z.strictObject({
    ...target,
    baseline: stdout,
    steps: z
      .array(z.strictObject({ ...action, expect: stdout }))
      .min(1)
      .max(3),
  }),
  z.strictObject({
    ...target,
    baseline: measurement,
    steps: z
      .array(z.strictObject({ ...action, expect: change }))
      .min(1)
      .max(3),
  }),
]);
type Experiment = z.infer<typeof CodeExperiment>;
type CheckedTrack = NonNullable<Awaited<ReturnType<UserData["checkTrackWithContent"]>>>;
type Code = Extract<Block, { type: "code" }>;

// A Run carries all editor tabs, including earlier changes. Resolve every action
// before spending Runner budget. A replacement is literal, even for "$&".
function prepare(
  block: Code,
  instructions: string,
  steps: Experiment["steps"],
):
  | { requests: RunRequest[] }
  | { status: "inconclusive" | "invalid_action"; reason: string; step?: number } {
  const base = codeRunRequest(block);
  if (!base) return { status: "inconclusive", reason: "unsupported runtime" } as const;
  const requests = [base];
  let offset = 0;
  for (const [i, { reset, replace }] of steps.entries()) {
    const invalid = (reason: string) =>
      ({ status: "invalid_action", step: i + 1, reason }) as const;
    for (const citation of [reset, replace?.quote]) {
      if (!citation) continue;
      const start = instructions.indexOf(citation, offset);
      if (start < 0) return invalid("instruction quote missing or out of order");
      offset = start + citation.length;
    }
    const previous = requests[i]!;
    const files = (reset ? base : previous).files.map((f) => ({ ...f }));
    if (reset && files.every((f, j) => f.content === previous.files[j]!.content))
      return invalid("nothing to reset");
    if (replace) {
      const { path, find, with: replacement } = replace;
      const file = block.files
        ? files.find((f) => f.path === path)
        : path === undefined
          ? files[0]
          : undefined;
      if (!file) return invalid("select an existing tab by path, omit path for a single file");
      // Like CodeMirror, submit a changed document with LF line endings.
      file.content = file.content.replace(/\r\n?/g, "\n");
      const at = file.content.indexOf(find);
      if (at < 0 || file.content.indexOf(find, at + 1) !== -1)
        return invalid("find must match exactly once");
      if (find === replacement) return invalid("identical replacement");
      file.content = file.content.slice(0, at) + replacement + file.content.slice(at + find.length);
      if (file.content.length > MAX_CODE_FILE_LENGTH) return invalid("file too long");
    }
    if (files.every((f, j) => f.content === previous.files[j]!.content))
      return invalid("unchanged editor");
    const request = codeRunRequest(
      block,
      block.files
        ? { files: Object.fromEntries(files.map(({ path, content }) => [path, content])) }
        : { code: files[0]!.content },
    );
    if (!request) return invalid("invalid editor files");
    requests.push(request);
  }
  return { requests };
}

// Use integer units of 10^-324. This covers even the smallest finite JSON
// number received by MCP (5e-324). Only such numbers can supply an exponent.
// Never convert a printed decimal to a binary float for a comparison.
function units(value: number | string) {
  const [coefficient, exponent = "0"] = String(value).split("e");
  const [whole, fraction = ""] = coefficient!.split(".");
  return BigInt(whole! + fraction) * BigInt(10) ** BigInt(324 + Number(exponent) - fraction.length);
}

function measure(stdout: string, prefix: string) {
  const rows = stdout.split(/\r?\n/).filter((line) => line.startsWith(prefix));
  if (rows.length !== 1) return;
  const text = rows[0]!.slice(prefix.length);
  if (!/^-?\d{1,16}(?:\.\d{1,324})?$/.test(text)) return;
  const value = units(text);
  const limit = units(Number.MAX_SAFE_INTEGER);
  if (value >= -limit && value <= limit) return { text, value };
}

type Observation = {
  step: number;
  sourceHash: string;
  runtime: RunRequest["runtime"];
  version: RunRequest["version"];
  stdout: string;
  clipped: boolean;
  exitCode: number | null;
  decimal?: string;
  value?: number;
};
async function execute(
  userId: string,
  block: Code,
  plan: Experiment,
  requests: RunRequest[],
  runs: Observation[],
  deadline: AbortSignal,
) {
  const limit = validationLimit(userId, deadline, requests.length);
  if (limit) return { status: "inconclusive", ...limit };
  const observations = new Map<string, string | bigint>();
  let previous: string | bigint | undefined;
  for (const [step, request] of requests.entries()) {
    const fail = (status: "unchanged" | "contradicted" | "inconclusive", reason: string) => ({
      status,
      reason,
      step,
    });
    let result;
    try {
      result = await runForUser(userId, request, "author", deadline);
    } catch (error) {
      if (deadline.aborted) return fail("inconclusive", "timeout");
      if (!(error instanceof RunnerError)) throw error;
      return { ...fail("inconclusive", error.code), retryAfterSeconds: error.retryAfterSeconds };
    }
    const { stdout, exitCode } = result;
    const run: Observation = {
      step,
      sourceHash: canonicalHash(request.files),
      runtime: request.runtime,
      version: request.version,
      stdout: stdout.slice(0, 512),
      clipped: stdout.length > 512,
      exitCode,
    };
    runs.push(run);
    const expected = step === 0 ? plan.baseline : plan.steps[step - 1]!.expect;
    const incomplete = incompleteRunReason(result);
    if (deadline.aborted) return fail("inconclusive", "timeout");
    if (incomplete) return fail("inconclusive", incomplete);
    if (exitCode !== 0) return fail("contradicted", "nonzero exit");
    const original = run.sourceHash === runs[0]!.sourceHash;
    if (original && block.expectedOutput !== undefined && stdout !== block.expectedOutput)
      return fail("contradicted", "original program differs from stored expectedOutput");
    const prior = observations.get(run.sourceHash);
    if (typeof expected === "string") {
      if (prior !== undefined && prior !== stdout)
        return fail("contradicted", "different stdout for the same files");
      if (previous === stdout) return fail("unchanged", "identical stdout");
      const output = compareExpectedOutput(expected, result);
      if (output.status === "mismatch") return fail("contradicted", output.diff);
      previous = stdout;
    } else {
      const baseline = plan.baseline;
      if (typeof baseline === "string") throw new Error("Mixed experiment expectations");
      const measured = measure(stdout, baseline.prefix);
      if (!measured) return fail("contradicted", "expected one labeled decimal measurement");
      const { text, value } = measured;
      run.decimal = text;
      run.value = Number(text);
      if (!baseline.variable && prior !== undefined && prior !== value)
        return fail("contradicted", "different measurement for the same files");
      const miss = baseline.variable ? "inconclusive" : "contradicted";
      if (original && (value < units(baseline.min) || value > units(baseline.max)))
        return fail(miss, "baseline outside declared range");
      if ("direction" in expected && typeof previous === "bigint") {
        const delta = expected.direction === "increase" ? value - previous : previous - value;
        if (!delta && !baseline.variable) return fail("unchanged", "identical measurement");
        if (delta < units(expected.byAtLeast))
          return fail(miss, "change outside declared condition");
      }
      previous = value;
    }
    observations.set(run.sourceHash, previous);
  }
  return { status: "verified" };
}

// Bind the recipe to a real, visible instruction in one reading language.
// Reading a Translation never changes the program or grants edit permission.
async function reading(data: UserData, trackId: string, plan: Experiment, block: Code) {
  const { lessonId, language, instructionBlockId: blockId } = plan;
  let view;
  try {
    view = await data.getLessonReviewView({ trackId, lessonId, blockId, language, side: "after" });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return;
  }
  if (!view || view.admin.snapshot !== plan.snapshot) return;
  const source = view.admin.lessons.at(-1)!;
  const instruction = view.learner.lessons.at(-1)!.blocks.at(-1)!;
  if (source.revision !== plan.revision) return;
  const field = block.experiment
    ? "experiment.instructions"
    : instruction.type === "code" && blockId === plan.blockId
      ? "explanation"
      : "markdown";
  if (
    (block.experiment && blockId !== plan.blockId) ||
    !view.admin.visible ||
    view.admin.readingLanguage !== language ||
    !["original", "up_to_date"].includes(source.translation) ||
    source.fallbacks.includes(instruction.ref + "." + field)
  )
    return { reason: "instruction unavailable in this language" };
  const text = instruction.fields[field];
  if (!text)
    return {
      reason: block.experiment
        ? "expected visible experiment instructions"
        : "expected a visible Theory, Callout or Code Block lead",
    };
  return { text };
}

export async function checkExperiment(
  data: UserData,
  checked: CheckedTrack,
  plan: Experiment,
  deadline: AbortSignal,
) {
  const { trackId, report, topics } = checked;
  const { lessonId, blockId, language } = plan;
  const topic = topics.find((t) => t.lessons.some((l) => l.id === lessonId));
  const lesson = topic?.lessons.find((l) => l.id === lessonId);
  const block = lesson?.blocks.find((b) => b.id === blockId);
  const runs: Observation[] = [];
  const stale = { status: "stale", reason: "reread Lesson, Block Hash and instruction snapshot" };
  async function replay() {
    if (!lesson || lesson.revision !== plan.revision || !block || blockHash(block) !== plan.hash)
      return stale;
    if (block.type !== "code" || !block.runnable || effectiveCodeMode(block) !== "edit-code")
      return { status: "uneditable", reason: "expected a runnable edit-code Block" };
    const instruction = await reading(data, trackId, plan, block);
    if (!instruction) return stale;
    if (!instruction.text) return { status: "inconclusive", reason: instruction.reason };
    const prepared = prepare(block, instruction.text, plan.steps);
    if (!("requests" in prepared)) return prepared;
    const outcome = await execute(data.userId, block, plan, prepared.requests, runs, deadline);
    // No transaction spans the Runner calls. A change to either the Lesson
    // revision or this translated reading invalidates even a complete replay.
    if (!(await reading(data, trackId, plan, block))?.text) return stale;
    if (deadline.aborted && outcome.status === "verified")
      return { status: "inconclusive", reason: "timeout" };
    return outcome;
  }
  const outcome = await replay();
  if (outcome.status !== "verified")
    report.issues.push({
      code: "experiment_not_verified",
      severity: "warning",
      slugs: topic ? [topic.slug] : [],
      topicId: topic?.id,
      lessonId,
      blockId,
      language,
      message: `Experiment ${outcome.status}. See experimentCheck for the action and observed result.`,
    });
  return {
    ...report,
    lessonStructure: lessonStructure(topics),
    runnerBudget: authorRunnerBudget(data.userId),
    experimentCheck: {
      ...outcome,
      scope: "declared_observations",
      causalityChecked: false,
      trackId,
      lessonId,
      blockId,
      language,
      revision: plan.revision,
      hash: plan.hash,
      instructionBlockId: plan.instructionBlockId,
      snapshot: plan.snapshot,
      planHash: canonicalHash(plan),
      runs,
    },
  };
}
