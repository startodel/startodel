import { expect, test } from "vite-plus/test";
import { lessonCrumbs } from "../app/utils/lesson";
import { lessonEndAction } from "../app/ui-types/lesson";

test("the main button at the end of an unread Lesson marks it read and goes to the next Lesson", () => {
  const next = { label: "02 Render", to: "/lessons/2" };
  const previous = { label: "00 Intro", to: "/lessons/0" };
  expect(lessonEndAction({ previous, next, topicTo: "/topics/1" })).toEqual({
    to: "/lessons/2",
    label: "02 Render",
    marks: true,
    hint: true,
    back: true,
  });
  // Once read the hint goes and the button only navigates.
  expect(lessonEndAction({ read: true, previous, next, topicTo: "/topics/1" })).toMatchObject({
    to: "/lessons/2",
    marks: false,
    hint: false,
  });
});

test("after the last Lesson the main button goes back to the Topic, and a lone Lesson drops the back link", () => {
  const previous = { label: "02 Render", to: "/lessons/2" };
  expect(lessonEndAction({ previous, topicTo: "/topics/1" })).toEqual({
    to: "/topics/1",
    label: undefined,
    marks: true,
    hint: true,
    back: true,
  });
  expect(lessonEndAction({ read: true, topicTo: "/topics/1" })).toMatchObject({
    to: "/topics/1",
    hint: false,
    back: false,
  });
});

test("Lesson breadcrumbs link to the Track and Topic, or the Topic alone", () => {
  const topic = { label: "Timers", to: { path: "/t/node", hash: "#topic-timers" } };
  const track = { label: "Node.js", to: "/t/node" };
  expect(lessonCrumbs(topic, track)).toEqual([track, topic]);
  expect(lessonCrumbs(topic)).toEqual([topic]);
});
