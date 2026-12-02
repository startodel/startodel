import type { PublicBlock } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { lessonCrumbs, lessonMinutes } from "../app/utils/lesson";
import { lessonEndAction } from "../app/ui-types/lesson";

const words = (n: number) => "слово ".repeat(n);
test("Lesson time rounds 200 prose words per minute upwards with a one-minute minimum", () => {
  expect(lessonMinutes([])).toBe(1);
  const prose = (n: number): PublicBlock => ({ type: "theory", id: "intro", markdown: words(n) });
  expect(lessonMinutes([prose(1)])).toBe(1);
  expect(lessonMinutes([prose(400)])).toBe(2);
  expect(lessonMinutes([prose(401)])).toBe(3);
});

test("Lesson time includes reading and working through code, resources, Quizzes and Exercises", () => {
  const question = { prompt: "Which?", options: ["A", "B"] };
  expect(
    lessonMinutes([
      { type: "code", id: "code", code: "true", language: "js", explanation: words(200) },
    ]),
  ).toBe(2);
  expect(lessonMinutes([{ type: "quiz", id: "quiz", questions: [question, question] }])).toBe(3);
  expect(
    lessonMinutes([{ type: "exercise", id: "try", prompt: words(180), hints: [words(21)] }]),
  ).toBe(5);
  expect(
    lessonMinutes([
      { type: "link", id: "link", title: "docs", url: "https://example.org", note: words(100) },
      { type: "video", id: "video", title: "talk", url: "", note: words(50) },
      { type: "callout", id: "tip", variant: "tip", markdown: words(51) },
    ]),
  ).toBe(2);
});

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
