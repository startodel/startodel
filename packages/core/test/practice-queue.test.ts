import { expect, test } from "vite-plus/test";
import { initialQuizQueue, afterQuizAnswer, shufflePractice } from "../src/practice-queue.ts";

test("a missed question follows two others in the supplied shuffled order and recurs once", () => {
  const queue = initialQuizQueue(4);
  const later = afterQuizAnswer("practice", queue, false, 2);
  expect(later.map((q) => q.index)).toEqual([1, 2, 0, 3]);
  const again = later.slice(2);
  expect(again[0]).toEqual({ index: 0, reask: true, variant: 2 });
  expect(afterQuizAnswer("practice", again, false, 1)).toEqual(queue.slice(3));
  expect(afterQuizAnswer("practice", queue, true, null)).toEqual(queue.slice(1));
});

test("short queues use the end and fall back to the original wording", () => {
  for (const length of [1, 2]) {
    const queue = initialQuizQueue(length);
    expect(afterQuizAnswer("practice", queue, null, null)).toEqual([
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

test("a Lesson checks each authored question once, including a gap and a wrong choice", () => {
  const opening = initialQuizQueue(3);
  const second = afterQuizAnswer("lesson", opening, null, null);
  const third = afterQuizAnswer("lesson", second, false, null);
  expect(second).toEqual(opening.slice(1));
  expect(third).toEqual(opening.slice(2));
  expect(afterQuizAnswer("lesson", third, true, null)).toEqual([]);
});
