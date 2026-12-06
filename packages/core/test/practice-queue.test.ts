import { expect, test } from "vite-plus/test";
import {
  initialPracticeQueue,
  afterPracticeAnswer,
  shufflePractice,
} from "../src/practice-queue.ts";

test("a missed question follows two others in the supplied shuffled order and recurs once", () => {
  const queue = initialPracticeQueue(4);
  const later = afterPracticeAnswer(queue, false, 2);
  expect(later.map((q) => q.index)).toEqual([1, 2, 0, 3]);
  const again = later.slice(2);
  expect(again[0]).toEqual({ index: 0, reask: true, variant: 2 });
  expect(afterPracticeAnswer(again, false, 1)).toEqual(queue.slice(3));
  expect(afterPracticeAnswer(queue, true, null)).toEqual(queue.slice(1));
});

test("short queues use the end and fall back to the original wording", () => {
  for (const length of [1, 2]) {
    const queue = initialPracticeQueue(length);
    expect(afterPracticeAnswer(queue, null, null)).toEqual([
      ...queue.slice(1),
      { index: 0, reask: true, variant: null },
    ]);
  }
});

test("a seeded draw shuffles the opening deck without changing authored order", () => {
  const authored = ["A", "B", "C", "D"];
  const draw = (seed: number) => (limit: number) => {
    seed = (seed * 7 + 1) % 31;
    return seed % limit;
  };
  expect(shufflePractice(authored, draw(1))).toEqual(["B", "D", "C", "A"]);
  expect(shufflePractice(authored, draw(2))).not.toEqual(shufflePractice(authored, draw(1)));
  expect(authored).toEqual(["A", "B", "C", "D"]);
});
