import { expect, test } from "vite-plus/test";
import { initialPracticeQueue, afterPracticeAnswer } from "../src/practice-queue.ts";

test("a missed question follows two others in the supplied shuffled order and recurs once", () => {
  const queue = initialPracticeQueue(4);
  const later = afterPracticeAnswer(queue, false, [2, 0, 1]);
  expect(later.map((q) => q.index)).toEqual([1, 2, 0, 3]);
  const again = later.slice(2);
  expect(again[0]).toEqual({ index: 0, reask: true, variant: 2 });
  expect(afterPracticeAnswer(again, false, [1])).toEqual(queue.slice(3));
  expect(afterPracticeAnswer(queue, true, [1])).toEqual(queue.slice(1));
});

test("short queues use the end and fall back to the original wording", () => {
  for (const length of [1, 2]) {
    const queue = initialPracticeQueue(length);
    expect(afterPracticeAnswer(queue, false, [])).toEqual([
      ...queue.slice(1),
      { index: 0, reask: true, variant: null },
    ]);
  }
});
