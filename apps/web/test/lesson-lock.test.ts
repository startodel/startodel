import { expect, test } from "vite-plus/test";
import type { BoardEdge, BoardTopic } from "../app/ui-types/board";
import { lessonLock } from "../app/utils/lesson-lock";

const topic = (id: string, level: number, hasUnreadLessons = false): BoardTopic => ({
  id,
  tag: id.toUpperCase(),
  title: id,
  level,
  lessonCount: 1,
  readCount: !hasUnreadLessons && level > 0 ? 1 : 0,
});

const edges: BoardEdge[] = [
  { from: "a", to: "b" },
  { from: "a", to: "c" },
  { from: "b", to: "d" },
  { from: "c", to: "d" },
];

test("a blocked Lesson names the unmet prerequisites in study order", () => {
  const topics = [topic("d", 0), topic("c", 1, true), topic("b", 2), topic("a", 3)];
  expect(lessonLock("d", topics, edges, false)?.map((item) => item.id)).toEqual(["c"]);
});

test("a ready Lesson, a Topic with no prerequisites, and a remembered open show nothing", () => {
  const topics = [topic("a", 2), topic("b", 0), topic("c", 0)];
  expect(lessonLock("b", topics, edges, false)).toBeUndefined();
  expect(lessonLock("a", topics, [], false)).toBeUndefined();
  expect(lessonLock("c", [topic("c", 0), topic("a", 0)], edges, true)).toBeUndefined();
});

test("a complete Topic stays open when a prerequisite falls behind, and an unread one does not", () => {
  const behind: BoardEdge[] = [{ from: "a", to: "b" }];
  expect(lessonLock("b", [topic("a", 0), topic("b", 4)], behind, false)).toBeUndefined();
  expect(
    lessonLock("b", [topic("a", 0), topic("b", 4, true)], behind, false)?.map((item) => item.id),
  ).toEqual(["a"]);
});
