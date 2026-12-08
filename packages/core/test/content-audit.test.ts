import { createHash } from "node:crypto";
import { blockHash } from "@startodel/core";
import { expect, test } from "vite-plus/test";

test("the Block Hash uses sorted JSON keys, preserves array order and excludes the Block id", () => {
  const question = { prompt: "π?", options: ["α", "β"], correctIndex: 0 };
  const expected = createHash("sha256")
    .update('{"questions":[{"correctIndex":0,"options":["α","β"],"prompt":"π?"}],"type":"quiz"}')
    .digest("hex");
  expect(blockHash({ type: "quiz", questions: [question], id: "a" })).toBe(expected);
  expect(blockHash({ id: "b", questions: [question], type: "quiz" })).toBe(expected);
  expect(
    blockHash({ type: "quiz", id: "a", questions: [{ ...question, options: ["β", "α"] }] }),
  ).not.toBe(expected);
});
