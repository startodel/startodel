import { compareExpectedOutput, type Block, type OutputCheck } from "@startodel/core";
import { authorRunnerBudget, codeRunRequest, RunnerError, runForUser } from "../lib/runner";
import type { UserData } from "./register";
import { validationLimit, validationPage, type Interruption } from "./track-validation";

// Block previews keep their own shorter deadline.
export const OUTPUT_CHECK_MS = 10_000;

type Retry = { reason: string; retryAfterSeconds: number };

export async function checkOutput(
  userId: string,
  block: Extract<Block, { type: "code" }>,
  signal: AbortSignal,
): Promise<OutputCheck | ({ status: "not_verified" } & Retry)> {
  const request = codeRunRequest(block);
  if (!request || block.expectedOutput === undefined || signal.aborted)
    return { status: "not_verified" };
  try {
    const result = await runForUser(userId, request, "author", signal);
    return compareExpectedOutput(block.expectedOutput, result);
  } catch (error) {
    if (error instanceof RunnerError && error.retryAfterSeconds)
      return {
        status: "not_verified",
        reason: error.code,
        retryAfterSeconds: error.retryAfterSeconds,
      };
    return { status: "not_verified" };
  }
}

type CheckedTrack = NonNullable<Awaited<ReturnType<UserData["checkTrackWithContent"]>>>;

/** Use the same original Lessons as the static report. Run one program at a time. */
export async function checkTrackOutput(
  userId: string,
  { trackId, report, topics }: CheckedTrack,
  deadline: AbortSignal,
  outputCursor?: string,
) {
  const candidates = [];
  for (const topic of topics) {
    for (const lesson of topic.lessons) {
      if (!Array.isArray(lesson.blocks)) continue;
      for (const block of lesson.blocks) {
        if (block?.type === "code" && block.runnable && block.expectedOutput !== undefined)
          candidates.push({ topicId: topic.id, slug: topic.slug, lessonId: lesson.id, block });
      }
    }
  }
  const page = validationPage(
    trackId,
    "outputCursor",
    candidates.map(({ lessonId, block }) => lessonId + ":" + block.id),
    outputCursor,
  );
  let matched = 0;
  let mismatched = 0;
  let stopped: Interruption | undefined;
  let index = page.start;
  for (; index < candidates.length; index++) {
    stopped = validationLimit(userId, deadline);
    if (stopped) break;
    const { topicId, slug, lessonId, block } = candidates[index]!;
    const check = await checkOutput(userId, block, deadline);
    if (deadline.aborted) {
      stopped = { reason: "timeout" };
      break;
    }
    if ("retryAfterSeconds" in check) {
      stopped = { reason: check.reason, retryAfterSeconds: check.retryAfterSeconds };
      break;
    }
    if (check.status === "match") matched++;
    if (check.status === "mismatch") {
      mismatched++;
      report.issues.push({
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
    }
  }
  const total = candidates.length;
  const verified = matched + mismatched;
  return {
    ...report,
    runnerBudget: authorRunnerBudget(userId),
    ...((total || outputCursor) && {
      outputChecks: {
        total,
        verified,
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
