import { createRequire } from "node:module";
import en from "../i18n/locales/en.json";
import { expect, test } from "vite-plus/test";
import { lessonCrumbs } from "../app/utils/lesson";
import { lessonEndAction } from "../app/ui-types/lesson";

const web = createRequire(new URL("../package.json", import.meta.url));
const { createI18n } = createRequire(web.resolve("@nuxtjs/i18n/package.json"))("vue-i18n");
const { t } = createI18n({ legacy: false, locale: "en", messages: { en } }).global;
const context = {
  lessonId: "first",
  topic: { id: "events", title: "Events" },
  track: { slug: "node", title: "Node" },
  step: { kind: "study", lessonId: "second", title: "Timers" },
} as const;

test.each([
  [false, false, false, undefined],
  [true, false, true, "Lesson read · Quiz not yet passed"],
  [true, false, false, "Lesson read"],
  [true, true, true, "Lesson read · Quiz not yet passed"],
  [true, true, false, "Lesson read · Topic completed"],
] as const)(
  "Lesson read=%s, Topic complete=%s, Quiz pending=%s",
  (read, topicComplete, quizPending, status) => {
    expect(lessonEndAction({ ...context, read, topicComplete, quizPending }, t)).toEqual({
      status,
      description: "Next Lesson: Timers",
      review: undefined,
      to: { path: "/lessons/second", query: { track: "node" } },
      back: "/topics/events",
      marks: !read,
    });
  },
);

test.each([true, false])(
  "Next and the secondary Review have distinct targets when read=%s",
  (read) => {
    const review = { title: "Events", href: "/reviews/events/practice?track=node" };
    expect(lessonEndAction({ ...context, read, secondaryReview: review }, t)).toMatchObject({
      description: "Next Lesson: Timers",
      to: { path: "/lessons/second", query: { track: "node" } },
      review: { label: "Review: Events", to: review.href },
      marks: !read,
    });
  },
);

test("a stale study target pointing to this Lesson and a finished graph lead back to the Track", () => {
  for (const step of [{ ...context.step, lessonId: "first" }, { kind: "plan" }] as const) {
    for (const read of [true, false]) {
      expect(lessonEndAction({ ...context, read, step }, t)).toMatchObject({
        description: "Track: Node",
        to: "/tracks/node",
        back: "/topics/events",
      });
    }
  }
  expect(
    lessonEndAction({ ...context, track: undefined, step: { kind: "plan" } }, t),
  ).toMatchObject({
    description: "Topic: Events",
    to: "/topics/events",
    back: "/topics/events",
  });
});

test("an awaiting-author step opens its Track and names the chosen Topic", () => {
  expect(
    lessonEndAction({ ...context, step: { kind: "awaiting_author", title: "Scheduling" } }, t),
  ).toMatchObject({
    description: "Awaiting a Lesson: Scheduling",
    to: "/tracks/node",
    back: "/topics/events",
  });
});

test("Lesson breadcrumbs link to the Track and Topic, or the Topic alone", () => {
  const topic = { label: "Timers", to: { path: "/t/node", hash: "#topic-timers" } };
  const track = { label: "Node.js", to: "/t/node" };
  expect(lessonCrumbs(topic, track)).toEqual([track, topic]);
  expect(lessonCrumbs(topic)).toEqual([topic]);
});
