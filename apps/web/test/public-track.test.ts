import { expect, test } from "vite-plus/test";
import { finalTopics, publicTrackTopics, totalEffort } from "../app/utils/public-track";

const tag = (_: string, n: number) => "T" + n;
const lesson = (id: string, minutes?: number) => ({
  id,
  title: "Lesson " + id,
  effort: minutes ? { minutes, questions: 2, exercises: 1 } : undefined,
});
const topics = [
  {
    slug: "streams",
    title: "Streams",
    summary: "Read in chunks.",
    objectives: ["Trace a chunk"],
    lessons: [lesson("c", 9)],
  },
  {
    slug: "loop",
    title: "Event loop",
    summary: null,
    objectives: [],
    lessons: [lesson("a", 5), lesson("b", 7), lesson("draft")],
  },
  { slug: "timers", title: "Timers", summary: null, objectives: [], lessons: [] },
];
const edges = [
  { from: "loop", to: "streams" },
  { from: "loop", to: "timers" },
];

test("Public Track Topics come in study order with their Lessons, links and study time", () => {
  const ordered = publicTrackTopics(tag, topics, edges, (id) => ({ to: "/lessons/" + id }));
  expect(ordered.map(({ id, tag }) => [id, tag])).toEqual([
    ["loop", "T1"],
    ["streams", "T2"],
    ["timers", "T3"],
  ]);
  expect(ordered[1]!.objectives).toEqual(["Trace a chunk"]);
  expect(ordered[0]!.effort).toEqual({ minutes: 12, questions: 4, exercises: 2 });
  expect(ordered[0]!.lessons).toEqual([
    { id: "a", title: "Lesson a", minutes: 5, to: "/lessons/a" },
    { id: "b", title: "Lesson b", minutes: 7, to: "/lessons/b" },
    { id: "draft", title: "Lesson draft", minutes: undefined, to: "/lessons/draft" },
  ]);
  expect(ordered[2]!.effort).toEqual({ minutes: 0, questions: 0, exercises: 0 });
  expect(totalEffort(ordered.map((topic) => topic.effort))).toEqual({
    minutes: 21,
    questions: 6,
    exercises: 3,
  });
});

test("a Track leads to the Topics that nothing else depends on", () => {
  const ordered = publicTrackTopics(tag, topics, edges, () => undefined);
  expect(finalTopics(ordered, edges).map((topic) => topic.id)).toEqual(["streams", "timers"]);
  const chain = [...edges, { from: "streams", to: "timers" }];
  expect(finalTopics(ordered, chain).map((topic) => topic.id)).toEqual(["timers"]);
});

test("a Track without edges or with a cycle leads to its last Topic", () => {
  const ordered = publicTrackTopics(tag, topics, [], () => undefined);
  expect(finalTopics(ordered, []).map((topic) => topic.id)).toEqual([ordered.at(-1)!.id]);
  expect(finalTopics([], [])).toEqual([]);
  const pair = ordered.slice(0, 2);
  const cycle = [
    { from: pair[0]!.id, to: pair[1]!.id },
    { from: pair[1]!.id, to: pair[0]!.id },
  ];
  expect(finalTopics(pair, cycle)).toEqual([pair[1]]);
});
