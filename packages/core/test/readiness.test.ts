import { expect, test } from "vite-plus/test";
import {
  classifyReading,
  isTopicBlocked,
  unmetPrerequisites,
  trackNextAction,
} from "@startodel/core";

const topics = [
  { id: "a", level: 1, lessonCount: 2, readCount: 2 },
  { id: "b", level: 2, lessonCount: 0, readCount: 0 },
  { id: "c", level: 1, lessonCount: 2, readCount: 1 },
  { id: "d", level: 0, lessonCount: 0, readCount: 0 },
  { id: "e", level: 0, lessonCount: 0, readCount: 0 },
];
// a → b → d, a → c → d, d → e. Given order is not the study order.
const shuffled = ["e", "d", "c", "b", "a"].map((id) => topics.find((topic) => topic.id === id)!);
const edges = [
  { from: "a", to: "b" },
  { from: "a", to: "c" },
  { from: "b", to: "d" },
  { from: "c", to: "d" },
  { from: "d", to: "e" },
];

test("reading completion ignores optional Exercises and empty Topics", () => {
  expect(classifyReading([])).toBe("empty");
  expect(classifyReading([{ lessonCount: 0, readCount: 0 }])).toBe("empty");
  expect(classifyReading([{ lessonCount: 2, readCount: 1 }])).toBe("blocked");
  expect(
    classifyReading([
      { lessonCount: 2, readCount: 2 },
      { lessonCount: 1, readCount: 0 },
    ]),
  ).toBe("blocked");
  expect(
    classifyReading([
      { lessonCount: 2, readCount: 2 },
      { lessonCount: 0, readCount: 0 },
    ]),
  ).toBe("complete");
});

test("a Topic with no incoming TopicEdge is ready", () => {
  expect(isTopicBlocked("a", (id) => topics.find((topic) => topic.id === id), edges)).toBe(false);
  expect(unmetPrerequisites("a", topics, edges)).toEqual([]);
});

test("readiness requires every incoming source in the Track to be satisfied", () => {
  const topicOf = (id: string) => topics.find((topic) => topic.id === id);
  expect(isTopicBlocked("b", topicOf, edges)).toBe(false);
  expect(isTopicBlocked("c", topicOf, edges)).toBe(false);
  expect(isTopicBlocked("d", topicOf, edges)).toBe(true);
  expect(unmetPrerequisites("d", shuffled, edges).map((topic) => topic.id)).toEqual(["c"]);
  expect(unmetPrerequisites("e", shuffled, edges).map((topic) => topic.id)).toEqual(["d"]);
});

test("several unmet prerequisites stay in study order and a repeated edge counts once", () => {
  const chain = [
    { id: "c", level: 0, lessonCount: 0, readCount: 0 },
    { id: "a", level: 0, lessonCount: 0, readCount: 0 },
    { id: "b", level: 1, lessonCount: 2, readCount: 1 },
  ];
  const links = [
    { from: "a", to: "c" },
    { from: "b", to: "c" },
    { from: "a", to: "b" },
    { from: "a", to: "c" },
  ];
  expect(unmetPrerequisites("c", chain, links).map((topic) => topic.id)).toEqual(["a", "b"]);
});

test("a missing source blocks, and Mastery 2 satisfies a source with no Lessons", () => {
  const known = [{ id: "d", level: 0, lessonCount: 0, readCount: 0 }];
  const topicOf = (id: string) => known.find((topic) => topic.id === id);
  expect(isTopicBlocked("d", topicOf, [{ from: "missing", to: "d" }])).toBe(true);
  expect(unmetPrerequisites("d", known, [{ from: "missing", to: "d" }])).toEqual([]);
  expect(
    unmetPrerequisites(
      "d",
      [
        { id: "b", level: 2, lessonCount: 0, readCount: 0 },
        { id: "d", level: 0, lessonCount: 0, readCount: 0 },
      ],
      [{ from: "b", to: "d" }],
    ),
  ).toEqual([]);
});

test("every small three-Topic DAG has a next action throughout reading", () => {
  const links = [
    { from: "a", to: "b" },
    { from: "b", to: "c" },
    { from: "a", to: "c" },
  ];
  for (let mask = 0; mask < 8; mask++) {
    const edges = links.filter((_, i) => mask & (1 << i));
    for (let state = 0; state < 64; state++) {
      const topics = ["a", "b", "c"].map((id, i) => {
        const progress = (state >> (i * 2)) & 3;
        return {
          id,
          level: progress === 3 ? 2 : 0,
          lessonCount: Number(progress !== 0),
          readCount: Number(progress === 2),
          firstUnreadId: progress % 2 ? id : null,
        };
      });
      const action = trackNextAction(
        topics.map((t) => ({
          ...t,
          blocked: isTopicBlocked(t.id, (id) => topics.find((s) => s.id === id), edges),
        })),
      );
      if (topics.every((t) => t.readCount === 1)) expect(action).toEqual({ kind: "finished" });
      else expect(["lesson", "awaiting_author"]).toContain(action.kind);
      if (action.kind === "lesson") {
        expect(topics.find((t) => t.id === action.lessonId)?.readCount).toBe(0);
        const prerequisites = edges
          .filter((e) => e.to === action.lessonId)
          .map((e) => topics.find((t) => t.id === e.from)!);
        expect(prerequisites.every((t) => t.readCount || t.level === 2)).toBe(true);
      }
    }
  }
});
