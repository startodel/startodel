import { compareExpectedOutput, type Block, type OutputCheck } from "@startodel/core";
import { authorRunnerBudget, codeRunRequest, RunnerError, runForUser } from "../lib/runner";
import type { UserData } from "./register";

// One deadline for the whole call, including an in-flight Runner request.
export const OUTPUT_CHECK_MS = 10_000;
export const MAX_TRACK_OUTPUT_CHECKS = 10;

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
export async function checkTrackOutput(userId: string, { report, topics }: CheckedTrack) {
  const deadline = AbortSignal.timeout(OUTPUT_CHECK_MS);
  let total = 0;
  let verified = 0;
  let stopped: Retry | undefined;
  for (const topic of topics) {
    for (const lesson of topic.lessons) {
      if (!Array.isArray(lesson.blocks)) continue;
      for (const block of lesson.blocks) {
        if (block?.type !== "code" || !block.runnable || block.expectedOutput === undefined)
          continue;
        total++;
        if (stopped || total > MAX_TRACK_OUTPUT_CHECKS || deadline.aborted) continue;
        const check = await checkOutput(userId, block, deadline);
        if ("retryAfterSeconds" in check)
          stopped = { reason: check.reason, retryAfterSeconds: check.retryAfterSeconds };
        if (check.status === "not_verified") continue;
        verified++;
        if (check.status === "mismatch")
          report.issues.push({
            code: "expected_output_mismatch",
            severity: "warning",
            slugs: [topic.slug],
            topicId: topic.id,
            lessonId: lesson.id,
            blockId: block.id,
            patchPath: "expectedOutput",
            message:
              "Standard output differs from expectedOutput." +
              (check.exitCode ? ` Program exited with code ${check.exitCode}.` : ""),
            diff: check.diff,
          });
      }
    }
  }
  return {
    ...report,
    runnerBudget: authorRunnerBudget(userId),
    ...(total && { outputChecks: { verified, notVerified: total - verified, ...stopped } }),
  };
}
