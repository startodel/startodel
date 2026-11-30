import { expect, test } from "vite-plus/test";
import { isTopicBlocked, unmetPrerequisites } from "@startodel/core";

const topics = [
  { id: "a", level: 3 },
  { id: "b", level: 2 },
  { id: "c", level: 1 },
  { id: "d", level: 0 },
  { id: "e", level: 0 },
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

test("a Topic with no incoming TopicEdge is ready", () => {
  expect(isTopicBlocked("a", (id) => topics.find((topic) => topic.id === id)?.level, edges)).toBe(
    false,
  );
  expect(unmetPrerequisites("a", topics, edges)).toEqual([]);
});

test("readiness requires every incoming source in the Track to be at Mastery 2", () => {
  const level = (id: string) => topics.find((topic) => topic.id === id)?.level;
  expect(isTopicBlocked("b", level, edges)).toBe(false);
  expect(isTopicBlocked("c", level, edges)).toBe(false);
  expect(isTopicBlocked("d", level, edges)).toBe(true);
  expect(unmetPrerequisites("d", shuffled, edges).map((topic) => topic.id)).toEqual(["c"]);
  expect(unmetPrerequisites("e", shuffled, edges).map((topic) => topic.id)).toEqual(["d"]);
});

test("several unmet prerequisites stay in study order and a repeated edge counts once", () => {
  const chain = [
    { id: "c", level: 0 },
    { id: "a", level: 0 },
    { id: "b", level: 1 },
  ];
  const links = [
    { from: "a", to: "c" },
    { from: "b", to: "c" },
    { from: "a", to: "b" },
    { from: "a", to: "c" },
  ];
  expect(unmetPrerequisites("c", chain, links).map((topic) => topic.id)).toEqual(["a", "b"]);
});

test("a source outside the Track still blocks, and a source at Mastery 2 does not", () => {
  const known = [{ id: "d", level: 0 }];
  const level = (id: string) => known.find((topic) => topic.id === id)?.level;
  expect(isTopicBlocked("d", level, [{ from: "missing", to: "d" }])).toBe(true);
  expect(unmetPrerequisites("d", known, [{ from: "missing", to: "d" }])).toEqual([]);
  expect(
    unmetPrerequisites(
      "d",
      [
        { id: "b", level: 2 },
        { id: "d", level: 0 },
      ],
      [{ from: "b", to: "d" }],
    ),
  ).toEqual([]);
});
