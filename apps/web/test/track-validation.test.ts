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

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s resumes at a candidate inserted immediately before a live anchor",
  (field) => {
    // [A, B, C] became [A, X, B, C]. B is still present, but it no longer follows A.
    const page = resume(field, ["A", "X", "B", "C"], ["A", "B", "C"]);
    expect(page.start).toBe(1);
    expect(page.counts(1)).toEqual({ pending: 3, checkedBefore: 1 });
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s restarts at the first candidate when one is inserted before a leading live anchor",
  (field) => {
    // [B, C] became [X, B, C]. The cursor had no previous anchor.
    const page = resume(field, ["X", "B", "C"], [null, "B", "C"]);
    expect(page.start).toBe(0);
    expect(page.counts(0)).toEqual({ pending: 3, checkedBefore: 0 });
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s rejects a live anchor when its previous anchor is gone",
  (field) => {
    // [A, B, C] became [X, B, C]: X replaced the signed predecessor.
    // [A, B, C] became [B, C]: that predecessor is gone. Either way the cursor
    // cannot show what belongs in front of B, so it is rejected.
    for (const keys of [
      ["X", "B", "C"],
      ["B", "C"],
    ])
      expect(() => resume(field, keys, ["A", "B", "C"])).toThrow(
        new RangeError(`Stale ${field}. Restart without a cursor.`),
      );
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s rejects a live anchor when its previous anchor moves to or past it",
  (field) => {
    // Cursor [A, B, C]. Resuming after A would jump past the still-live B.
    for (const keys of [
      ["B", "A", "C"],
      ["B", "C", "A"],
      ["X", "B", "A", "C"],
    ])
      expect(() => resume(field, keys, ["A", "B", "C"])).toThrow(
        new RangeError(`Stale ${field}. Restart without a cursor.`),
      );
  },
);

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s keeps a live anchor when candidates change only after it",
  (field) => {
    // [A, B, C] became [A, B, X, C]. The predecessor still matches, so B, X and C are visited.
    const inserted = resume(field, ["A", "B", "X", "C"], ["A", "B", "C"]);
    expect(inserted.start).toBe(1);
    expect(inserted.counts(1)).toEqual({ pending: 3, checkedBefore: 1 });
    // [Z, A, B, C] became [A, B, C]. Z was before the signed predecessor.
    const removed = resume(field, ["A", "B", "C"], ["A", "B", "C"]);
    expect(removed.start).toBe(1);
    expect(removed.counts(1)).toEqual({ pending: 2, checkedBefore: 1 });
  },
);
