import { expect, test } from "vite-plus/test";
import { levelHint } from "../server/mcp/guide";

test("the reported grade takes precedence over years when estimating Lesson depth", () => {
  expect(levelHint("junior", 8)).toBe("beginner");
  expect(levelHint("middle", null)).toBe("intermediate");
  expect(levelHint("senior", 1)).toBe("senior");
  expect(levelHint("lead", null)).toBe("senior");
  expect(levelHint(null, 0)).toBe("beginner");
  expect(levelHint(null, 1)).toBe("beginner");
  expect(levelHint(null, 2)).toBe("intermediate");
  expect(levelHint(null, 4)).toBe("intermediate");
  expect(levelHint(null, 5)).toBe("senior");
  expect(levelHint(null, null)).toBeNull();
});
