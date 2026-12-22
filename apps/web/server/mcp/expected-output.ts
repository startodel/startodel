import {
  codeOutputVerificationHash,
  lessonStructure,
  compareExpectedOutput,
  type Block,
  type OutputCheck,
} from "@startodel/core";
import { authorRunnerBudget, codeRunRequest, RunnerError, runForUser } from "../lib/runner";
import type { UserData } from "./register";
import { validationLimit, validationPage, type Interruption } from "./track-validation";

// Block previews keep their own shorter deadline.
export const OUTPUT_CHECK_MS = 10_000;

type OutputResult =
  | OutputCheck
  | { status: "not_verified"; reason: string; retryAfterSeconds: number };

export async function checkOutput(
  userId: string,
  block: Extract<Block, { type: "code" }>,
  signal: AbortSignal,
  record?: (check: OutputCheck) => Promise<boolean>,
): Promise<OutputResult> {
  const request = codeRunRequest(block);
  if (!request || block.expectedOutput === undefined || signal.aborted)
    return { status: "not_verified" };
  let result;
  try {
    result = await runForUser(userId, request, "author", signal);
  } catch (error) {
    if (error instanceof RunnerError)
      return {
        status: "not_verified",
        reason: error.code,
        ...(error.retryAfterSeconds && { retryAfterSeconds: error.retryAfterSeconds }),
      };
    return { status: "not_verified" };
  }
  // Only an actual Runner result can supersede prior evidence.
  const check = compareExpectedOutput(block.expectedOutput, result);
  if ((await record?.(check)) === false) return { status: "not_verified", reason: "superseded" };
  return check;
}

type CheckedTrack = NonNullable<Awaited<ReturnType<UserData["checkTrackWithContent"]>>>;

export function outputCandidates(topics: CheckedTrack["topics"]) {
  const candidates = [];
  for (const topic of topics) {
    for (const lesson of topic.lessons) {
      if (!Array.isArray(lesson.blocks)) continue;
      for (const block of lesson.blocks) {
        if (block?.type === "code" && block.runnable && block.expectedOutput !== undefined)
          candidates.push({
            topicId: topic.id,
            slug: topic.slug,
            lessonId: lesson.id,
            revision: lesson.revision,
            block,
          });
      }
    }
  }
  return candidates;
}

type OutputRows = Awaited<ReturnType<UserData["verifications"]["blocks"]>>;
export async function verifyOutputCandidate(
  data: UserData,
  item: ReturnType<typeof outputCandidates>[number],
  deadline: AbortSignal,
  rows?: OutputRows,
) {
  const { userId } = data;
  const issues: CheckedTrack["report"]["issues"] = [];
  const { topicId, slug, lessonId, block } = item;
  const contentHash = codeOutputVerificationHash(block);
  const row = rows?.get(lessonId + ":" + block.id);
  let check: OutputCheck;
  if (row?.contentHash === contentHash) {
    const exit = row.details.exitCode ? { exitCode: row.details.exitCode } : {};
    check =
      row.status === "passed"
        ? { status: "match", ...exit }
        : { status: "mismatch", diff: row.details.diff!, ...exit };
  } else {
    const stopped = validationLimit(userId, deadline);
    if (stopped) return { stopped } as const;
    const record = await data.verifications.startBlock(
      lessonId,
      item.revision,
      block.id,
      contentHash,
    );
    const live: OutputResult = record
      ? await checkOutput(userId, block, deadline, record)
      : { status: "not_verified", reason: "superseded" };
    if (deadline.aborted) {
      return { stopped: { reason: "timeout" } } as const;
    }
    if ("retryAfterSeconds" in live) {
      return {
        stopped: { reason: live.reason, retryAfterSeconds: live.retryAfterSeconds },
      } as const;
    }
    if (live.status === "not_verified" && live.reason === "runner_unavailable") {
      return { stopped: { reason: "runner_unavailable" } } as const;
    }
    check = live;
  }
  if (check.status === "match") {
    if (check.exitCode)
      issues.push({
        code: "expected_output_nonzero_exit",
        severity: "warning",
        slugs: [slug],
        topicId,
        lessonId,
        blockId: block.id,
        message: `Standard output matches expectedOutput, but the program exited with code ${check.exitCode}.`,
      });
  } else if (check.status === "mismatch") {
    issues.push({
      code: "expected_output_mismatch",
      severity: "warning",
      slugs: [slug],
      topicId,
      lessonId,
      blockId: block.id,
      patchPath: "expectedOutput",
      message:
        "Standard output differs from expectedOutput." +
        (check.exitCode ? ` Program exited with code ${check.exitCode}.` : ""),
      diff: check.diff,
    });
  } else {
    issues.push({
      code: "expected_output_not_verified",
      severity: "warning",
      slugs: [slug],
      topicId,
      lessonId,
      blockId: block.id,
      patchPath: "expectedOutput",
      message: check.reason
        ? `Expected output was not verified (${check.reason}).`
        : "Expected output was not verified.",
    });
  }
  return { status: check.status, cached: row?.contentHash === contentHash, issues } as const;
}

/** Use the same original Lessons as the static report. Run one program at a time. */
export async function checkTrackOutput(
  data: UserData,
  { trackId, report, topics }: CheckedTrack,
  deadline: AbortSignal,
  outputCursor?: string,
  recheck = false,
) {
  const { userId } = data;
  const candidates = outputCandidates(topics);
  const page = validationPage(
    trackId,
    "outputCursor",
    candidates.map(({ lessonId, block }) => lessonId + ":" + block.id),
    outputCursor,
  );
  const rows = recheck
    ? undefined
    : await data.verifications.blocks(candidates.map(({ lessonId }) => lessonId));
  let cached = 0;
  let matched = 0;
  let mismatched = 0;
  let stopped: Interruption | undefined;
  let index = page.start;
  for (; index < candidates.length; index++) {
    if (deadline.aborted) {
      stopped = { reason: "timeout" };
      break;
    }
    const result = await verifyOutputCandidate(data, candidates[index]!, deadline, rows);
    if (result.stopped) {
      stopped = result.stopped;
      break;
    }
    if (result.cached) cached++;
    if (result.status === "match") matched++;
    if (result.status === "mismatch") mismatched++;
    report.issues.push(...result.issues);
  }
  const total = candidates.length;
  const verified = matched + mismatched;
  return {
    ...report,
    ...(topics.some((topic) => topic.lessons.length) && {
      lessonStructure: lessonStructure(topics),
    }),
    runnerBudget: authorRunnerBudget(userId),
    ...((total || outputCursor) && {
      outputChecks: {
        total,
        verified,
        cached,
        matched,
        mismatched,
        notVerified: index - page.start - verified,
        ...page.counts(index),
        ...stopped,
        ...page.continuation(index),
      },
    }),
  };
}
