import { createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { validationPage } from "../server/mcp/track-validation";

const appSecret = "unit-test-only";

afterEach(() => vi.unstubAllGlobals());

function signed(
  field: "outputCursor" | "exerciseCursor",
  boundary: [string | null, string, string | null],
) {
  const payload = Buffer.from(JSON.stringify(boundary)).toString("base64url");
  const signature = createHmac("sha256", appSecret)
    .update(`mcp:${field}:track:${payload}`)
    .digest("base64url");
  return `${payload}.${signature}`;
}

function resume(
  field: "outputCursor" | "exerciseCursor",
  keys: string[],
  boundary: [string | null, string, string | null],
) {
  vi.stubGlobal("useRuntimeConfig", () => ({ appSecret }));
  return validationPage("track", field, keys, signed(field, boundary));
}

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s rejects invalid cursor payloads",
  (field) => {
    vi.stubGlobal("useRuntimeConfig", () => ({ appSecret }));
    for (const raw of [
      "not json",
      "{}",
      '["one"]',
      '[0,"key",null]',
      "[null,0,null]",
      '[null,"key",0]',
    ]) {
      const payload = Buffer.from(raw).toString("base64url");
      const signature = createHmac("sha256", appSecret)
        .update(`mcp:${field}:track:${payload}`)
        .digest("base64url");
      expect(() => validationPage("track", field, ["key"], `${payload}.${signature}`)).toThrow(
        new RangeError(`Invalid ${field} for this Track.`),
      );
    }
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s rejects a cursor when the current and previous anchors are both gone",
  (field) => {
    // A and B were deleted. E was inserted before the surviving anchor C.
    expect(() => resume(field, ["E", "C", "D"], ["A", "B", "C"])).toThrow(
      new RangeError(`Stale ${field}. Restart without a cursor.`),
    );
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s restarts at the first candidate when the cursor has no previous anchor",
  (field) => {
    const page = resume(field, ["E", "C", "D"], [null, "B", "C"]);
    expect(page.start).toBe(0);
    expect(page.counts(3)).toEqual({ pending: 0, checkedBefore: 0 });
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s includes a candidate inserted after a surviving previous anchor",
  (field) => {
    const page = resume(field, ["A", "E", "C", "D"], ["A", "B", "C"]);
    expect(page.start).toBe(1);
    expect(page.counts(1)).toEqual({ pending: 3, checkedBefore: 1 });
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s completes a cursor when no candidates remain",
  (field) => {
    const page = resume(field, [], ["A", "B", "C"]);
    expect(page.start).toBe(0);
    expect(page.counts(0)).toEqual({ pending: 0, checkedBefore: 0 });
  },
);
