import { createRequire } from "node:module";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { expect, test } from "vite-plus/test";
import { russianPlural } from "../shared/locale";
import { dashboardNext, type DashboardBoardStep } from "../app/ui-types/dashboard-next";
import { needsLearnerAgent } from "../app/utils/connect-agents";
import { openExerciseCount } from "../app/ui-types/track-finish";

const web = createRequire(new URL("../package.json", import.meta.url));
const { createI18n } = createRequire(web.resolve("@nuxtjs/i18n/package.json"))("vue-i18n");

function i18n(locale: "en" | "ru") {
  return createI18n({
    legacy: false,
    locale,
    messages: { en, ru },
    pluralRules: { ru: russianPlural },
  }).global;
}

test("the enrolled learner prompt trusts a scoped result even when the author status differs", () => {
  const old = { tracks: [{ enrolled: true }], hasConnectedAgent: true };
  expect(needsLearnerAgent(old)).toBe(false);
  expect(needsLearnerAgent({ ...old, hasConnectedAgent: false })).toBe(true);
  expect(needsLearnerAgent({ ...old, hasLearnerAgent: false })).toBe(true);
  expect(needsLearnerAgent({ ...old, hasConnectedAgent: false, hasLearnerAgent: true })).toBe(
    false,
  );
  expect(needsLearnerAgent({ ...old, tracks: [{ enrolled: false }], hasLearnerAgent: false })).toBe(
    false,
  );
});
const browseTo = "/u/lab";
const practice = { slug: "queues", title: "Queues", unsolved: 2 };
const blocked: DashboardBoardStep = { kind: "plan" };
const due: DashboardBoardStep = {
  kind: "review",
  topicId: "events",
  title: "Events",
  href: "/reviews/events/practice?track=queues",
};
const finished: DashboardBoardStep = { kind: "complete", practice };
const quiet: DashboardBoardStep = { kind: "complete", practice: null };

function copy(locale: "en" | "ru") {
  const { t, n } = i18n(locale);
  const shared = {
    t,
    n,
    dueReviewsCount: 1,
    secondaryReview: null,
    browseTo,
    agentConnected: false,
  };
  return {
    t,
    blocked: dashboardNext(blocked, shared),
    due: dashboardNext(due, shared),
    finished: dashboardNext(finished, {
      ...shared,
      reviewDate: "19 December",
      agentConnected: true,
    }),
    quiet: dashboardNext(quiet, { ...shared, reviewDate: null }),
    unknown: dashboardNext(quiet, shared),
  };
}

test("a finished Track, a blocked Track and a Review due now stay distinct in English", () => {
  const { blocked: held, due: now, finished: done, quiet: rest, unknown } = copy("en");
  expect(held).toEqual({
    title: en.next.plan,
    prompt: en.next.planPrompt,
  });
  expect(now).toMatchObject({
    mode: "review",
    title: "Events",
    kind: en.next.reviewKind,
    action: "Review due topic",
    to: due.href,
  });
  expect(now).not.toHaveProperty("prompt");
  expect(done).toMatchObject({
    title: en.track.allRead,
    why: "2 exercises still open",
    action: en.track.openPractice,
    to: "/tracks/queues/exercises",
    reviewTo: "/reviews",
    reviewAction: "Next review, 19 December",
    prompt: en.next.planPrompt,
    promptLabel: en.next.planOptional,
  });
  expect(done?.title).not.toBe(en.dashboard.completed);
  expect(rest).toMatchObject({
    title: en.dashboard.completed,
    why: en.next.completeQuiet,
    action: en.homeStart.browse,
    to: browseTo,
  });
  expect(rest?.title).not.toBe(en.track.allRead);
  expect(rest).not.toHaveProperty("prompt");
  expect(rest).not.toHaveProperty("reviewTo");
  expect(unknown).toMatchObject({ title: en.dashboard.completed, action: en.homeStart.browse });
  expect(unknown?.why).toBeUndefined();
});

test("the same dashboard states stay distinct in Russian, without dashes or мы/наш", () => {
  const { t, blocked: held, due: now, finished: done, quiet: rest } = copy("ru");
  expect(held?.title).toBe(ru.next.plan);
  expect(held?.prompt).toBe(ru.next.planPrompt);
  expect(now).toMatchObject({ mode: "review", action: "Повторить тему" });
  expect(done).toMatchObject({
    title: "Все уроки прочитаны",
    why: "Осталось 2 задачи",
    action: "Открыть задачи",
    reviewAction: "Следующее повторение, 19 December",
    promptLabel: ru.next.planOptional,
  });
  expect(rest).toMatchObject({
    title: "Трек пройден",
    why: "На сегодня повторений нет.",
    action: "Открыть публичный трек",
  });
  expect(rest?.title).not.toBe("Все уроки прочитаны");
  expect(rest?.prompt).toBeUndefined();
  const fresh = [
    t("track.allRead"),
    t("track.practiceLeft", { count: 1, n: "1" }),
    t("track.practiceLeft", { count: 2, n: "2" }),
    t("track.practiceLeft", { count: 5, n: "5" }),
    t("track.openPractice"),
    t("next.plan"),
    t("next.planOptional"),
    t("next.completeQuiet"),
    t("next.completeReview", { date: "19 декабря" }),
  ].join("\n");
  expect(fresh).not.toMatch(/[–—]/);
  expect(fresh).not.toMatch(/(?<!\p{L})(?:мы|наш[аеи]?|ии)(?!\p{L})/iu);
  expect(t("track.practiceLeft", { count: 1, n: "1" })).toBe("Осталась 1 задача");
  expect(t("track.practiceLeft", { count: 5, n: "5" })).toBe("Осталось 5 задач");
});

test("TrackOverview keeps reading, solved practice and a Track with no Exercises apart", () => {
  expect(openExerciseCount(undefined)).toBe(0);
  expect(openExerciseCount([])).toBe(0);
  expect(openExerciseCount([{ outcome: "solved" }, { outcome: "solved-with-help" }])).toBe(0);
  expect(
    openExerciseCount([
      { outcome: "not-started" },
      { outcome: "solved" },
      { outcome: "not-started" },
    ]),
  ).toBe(2);
});
