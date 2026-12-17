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
    if (!Array.isArray(boundary) || boundary.length !== 3) throw invalid();
    const [before, current, after]: unknown[] = boundary;
    if (
      (before !== null && typeof before !== "string") ||
      typeof current !== "string" ||
      (after !== null && typeof after !== "string")
    )
      throw invalid();
    start = keys.indexOf(current);
    if (start < 0) {
      // Deleted or no longer a candidate. Prefer the previous boundary so newly
      // inserted candidates at that boundary are not silently skipped.
      const previous = before === null ? -1 : keys.indexOf(before);
      if (before === null || previous >= 0) start = previous + 1;
      else if (!keys.length) start = 0;
      else if (after !== null) start = keys.indexOf(after);
      if (start < 0) throw new RangeError(`Stale ${field}. Restart without a cursor.`);
    }
  }
  function continuation(index: number) {
    if (index >= keys.length) return;
    const payload = Buffer.from(
      JSON.stringify([keys[index - 1], keys[index], keys[index + 1]]),
    ).toString("base64url");
    return { nextCursor: `${payload}.${sign(payload)}` };
  }
  return {
    start,
    counts: (index: number) => ({
      pending: keys.length - index,
      ...(cursor !== undefined && { checkedBefore: start }),
    }),
    continuation,
  };
}
