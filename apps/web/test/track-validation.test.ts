import { createHmac } from "node:crypto";
import { afterEach, expect, test, vi } from "vite-plus/test";
import { validationPage } from "../server/mcp/track-validation";

afterEach(() => vi.unstubAllGlobals());

test.each(["outputCursor", "exerciseCursor"] as const)(
  "%s rejects invalid cursor payloads",
  (field) => {
    const appSecret = "unit-test-only";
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
