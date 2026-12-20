import { createHmac } from "node:crypto";
import { authorRunnerBudget } from "../lib/runner";

export const TRACK_VALIDATION_MS = 25_000;

export type Interruption = {
  reason: string;
  retryAfterSeconds?: number;
  requiredRuns?: number;
  budgetCanFit?: false;
};

export function validationLimit(
  userId: string,
  deadline: AbortSignal,
  needed = 1,
): Interruption | undefined {
  if (deadline.aborted) return { reason: "timeout" };
  const budget = authorRunnerBudget(userId);
  if (budget && budget.remaining < needed)
    return {
      reason: "runner_rate_limited",
      retryAfterSeconds: Math.max(1, budget.resetsInSeconds),
      ...(needed > useRuntimeConfig().runnerAuthorPerMinute && {
        requiredRuns: needed,
        budgetCanFit: false as const,
      }),
    };
}

// Sign the next identity and its immediate neighbours, never positions or content.
// A cursor is not authorization: both callers first load the Owner's original Track.
export function validationPage(
  trackId: string,
  field: "outputCursor" | "exerciseCursor",
  keys: string[],
  cursor?: string,
) {
  function sign(payload: string) {
    return createHmac("sha256", useRuntimeConfig().appSecret)
      .update(`mcp:${field}:${trackId.toLowerCase()}:${payload}`)
      .digest("base64url");
  }
  let start = 0;
  let freshAnchor: string | undefined;
  if (cursor !== undefined) {
    const invalid = () => new RangeError(`Invalid ${field} for this Track.`);
    const [payload, signature, extra] = cursor.split(".");
    if (!payload || extra !== undefined || signature !== sign(payload)) throw invalid();
    let boundary: unknown;
    try {
      boundary = JSON.parse(Buffer.from(payload, "base64url").toString());
    } catch {
      throw invalid();
    }
    if (
      !Array.isArray(boundary) ||
      !(
        boundary.length === 3 ||
        (field === "exerciseCursor" && boundary.length === 4 && boundary[3] === "fresh")
      )
    )
      throw invalid();
    const [before, current, after]: unknown[] = boundary;
    if (
      (before !== null && typeof before !== "string") ||
      typeof current !== "string" ||
      (after !== null && typeof after !== "string")
    )
      throw invalid();
    if (boundary[3] === "fresh") freshAnchor = current;
    start = keys.indexOf(current);
    // A live anchor is not enough. An insert immediately before it leaves
    // `current` findable, so resuming there skips the new candidate and counts
    // it in checkedBefore. Edits after `current` do not: its predecessor still
    // matches, and the scan visits everything from `current` onward.
    if (start < 0 || (keys[start - 1] ?? null) !== before) {
      // The anchor was removed, or it no longer follows the signed predecessor.
      // Resume after that predecessor so a new candidate between them is
      // checked. A null predecessor means this cursor began at the first
      // candidate. An empty candidate list has nothing left to check.
      if (before === null) start = 0;
      else {
        const previous = keys.indexOf(before);
        // A deleted anchor still resumes after its predecessor. A live anchor
        // does so only while that predecessor stays before it. An inverted
        // order would set the resume point past `current` and skip it.
        if (start >= 0 && (previous < 0 || previous >= start))
          throw new RangeError(`Stale ${field}. Restart without a cursor.`);
        if (previous >= 0) start = previous + 1;
        else if (!keys.length) start = 0;
        else throw new RangeError(`Stale ${field}. Restart without a cursor.`);
      }
    }
  }
  function continuation(index: number, freshExercise = false) {
    if (index >= keys.length) return;
    const payload = Buffer.from(
      JSON.stringify([
        keys[index - 1],
        keys[index],
        keys[index + 1],
        ...(freshExercise ? ["fresh"] : []),
      ]),
    ).toString("base64url");
    return { nextCursor: `${payload}.${sign(payload)}` };
  }
  return {
    start,
    resumesFreshExercise: freshAnchor !== undefined && keys[start] === freshAnchor,
    counts: (index: number) => ({
      pending: keys.length - index,
      ...(cursor !== undefined && { checkedBefore: start }),
    }),
    continuation,
  };
}
