import { expect, test, vi } from "vite-plus/test";
import { useIndexTag } from "../app/composables/useIndexTag";
import { russianPlural } from "../shared/locale";
import { createRequire } from "node:module";
import { blockOutlineTitle } from "../app/utils/lesson";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
test("Russian count messages use one, few and many, including teens", () => {
  expect([1, 2, 5, 11, 21, 22, 25].map((n) => russianPlural(n, 3))).toEqual([0, 1, 2, 2, 0, 1, 2]);
});

// Exercise the same message engine and catalogs used by the Nuxt module.
const web = createRequire(new URL("../package.json", import.meta.url));
const { createI18n } = createRequire(web.resolve("@nuxtjs/i18n/package.json"))("vue-i18n");
function messages() {
  return createI18n({
    legacy: false,
    locale: "ru",
    messages: { ru, en },
    pluralRules: { ru: russianPlural },
  }).global;
}

test("Lesson counts render in the selected language", () => {
  const global = messages();
  const counts = [1, 2, 5, 11, 21, 22, 25];
  expect(counts.map((n) => global.t("count.lessons", n))).toEqual([
    "1 урок",
    "2 урока",
    "5 уроков",
    "11 уроков",
    "21 урок",
    "22 урока",
    "25 уроков",
  ]);
  global.locale.value = "en";
  expect([0, 1, 2].map((n) => global.t("count.lessons", n))).toEqual([
    "0 Lessons",
    "1 Lesson",
    "2 Lessons",
  ]);
});

test("Exercise prerequisites distinguish one Lesson from twenty-one", () => {
  const global = messages();
  const unlock = (count: number) =>
    global.t("trackPractice.unlock", {
      count,
      number: "03",
      title: "Node",
      remaining: global.t("trackPractice.lessons", { count, n: String(count) }),
    });
  expect(unlock(1)).toContain("этот урок");
  expect(unlock(2)).toContain("2 урока");
  expect(unlock(21)).toContain("21 урок");
  global.locale.value = "en";
  expect(unlock(1)).toContain("this lesson");
  expect(unlock(2)).toContain("2 lessons");
});

test("Review actions distinguish one Topic from several, and count Topics outside the active Track", () => {
  const i18n = messages();
  const outside = (count: number) => i18n.t("next.reviewOutsideTrack", { count, n: String(count) });
  expect([1, 2, 5, 11, 21].map((n) => i18n.t("next.review", n))).toEqual([
    "Повторить тему",
    "Повторить темы",
    "Повторить темы",
    "Повторить темы",
    "Повторить темы",
  ]);
  expect([1, 2, 5, 11, 21].map(outside)).toEqual([
    "Повторить 1 тему вне активного трека",
    "Повторить 2 темы вне активного трека",
    "Повторить 5 тем вне активного трека",
    "Повторить 11 тем вне активного трека",
    "Повторить 21 тему вне активного трека",
  ]);
  i18n.locale.value = "en";
  expect([1, 2].map((n) => i18n.t("next.review", n))).toEqual([
    "Review due topic",
    "Review due topics",
  ]);
  expect([1, 2].map(outside)).toEqual([
    "1 due topic outside the active Track",
    "2 due topics outside the active Track",
  ]);
});

test("Track completion and ready and blocked counts render in the active locale", () => {
  const global = messages();
  const counts = [1, 2, 5, 0];
  expect(
    counts.map((count) => global.t("board.completedOf", { count, n: String(count), total: 9 })),
  ).toEqual(["Пройдено 1 из 9", "Пройдено 2 из 9", "Пройдено 5 из 9", "Пройдено 0 из 9"]);
  expect(counts.map((count) => global.t("count.ready", { count, n: String(count) }))).toEqual([
    "1 доступна",
    "2 доступны",
    "5 доступно",
    "0 доступно",
  ]);
  expect(counts.map((count) => global.t("count.blocked", { count, n: String(count) }))).toEqual([
    "1 закрыта",
    "2 закрыты",
    "5 закрыто",
    "0 закрыто",
  ]);
  global.locale.value = "en";
  expect(global.t("board.completedOf", { n: 1, total: 7 })).toBe("Topics completed: 1 of 7");
  expect(global.t("count.ready", 1)).toBe("1 available");
  expect(global.t("count.blocked", 6)).toBe("6 locked");
});

test("Lesson headers and Quiz and Exercise outlines follow the interface locale", () => {
  const global = messages();
  const quiz = (count: number) =>
    blockOutlineTitle(
      {
        type: "quiz",
        id: "q",
        questions: Array.from({ length: count }, () => ({ prompt: "?", options: ["A", "B"] })),
      },
      global.t,
    );
  expect(global.t("lesson.minutes", { n: 3 })).toBe("3 мин");
  expect([1, 2, 5].map(quiz)).toEqual(["Тест · 1 вопрос", "Тест · 2 вопроса", "Тест · 5 вопросов"]);
  global.locale.value = "en";
  expect(global.t("lesson.minutes", { n: 3 })).toBe("3 min");
  expect([1, 2].map(quiz)).toEqual(["Quiz · 1 question", "Quiz · 2 questions"]);
});

test("the outline uses authored titles, Markdown headings or compact opening text for legacy Blocks", () => {
  const global = messages();
  global.locale.value = "en";
  const t = global.t;
  const theory = {
    type: "theory" as const,
    id: "t",
    markdown: "Opening.\n\n## The [`timer`](https://example.org) **queue**",
  };
  expect(blockOutlineTitle(theory, t)).toBe("The timer queue");
  expect(blockOutlineTitle({ ...theory, markdown: "#\n\nStart here. Read more." }, t)).toBe(
    "Start here.",
  );
  expect(blockOutlineTitle({ ...theory, markdown: "# v1. What changed?" }, t)).toBe(
    "v1. What changed?",
  );
  expect(blockOutlineTitle({ ...theory, title: "Timers" }, t)).toBe("Timers");
  expect(blockOutlineTitle({ ...theory, markdown: "___" }, t)).toBe("Theory");
  expect(
    blockOutlineTitle(
      { type: "code", id: "c", title: "timers.cjs", language: "js", code: "setTimeout(fn)" },
      t,
    ),
  ).toBe("timers.cjs");
  expect(
    blockOutlineTitle({ type: "code", id: "c", language: "js", code: "setTimeout(fn)" }, t),
  ).toBe("setTimeout(fn)");
  expect(
    blockOutlineTitle(
      {
        type: "code",
        id: "c",
        language: "js",
        code: "setTimeout(fn)",
        runnable: true,
        runtime: "node-26",
        prediction: "What prints first?",
        explanation: "The timer prints last.",
      },
      t,
    ),
  ).toBe("What prints first?");
  expect(
    blockOutlineTitle(
      { type: "callout", id: "c", variant: "tip", markdown: "Try a timer\nNext line" },
      t,
    ),
  ).toBe("Try a timer");
  const long = blockOutlineTitle({ ...theory, markdown: "Timer callbacks ".repeat(20) }, t);
  expect(long).toMatch(/^Timer callbacks .*…$/);
  expect(long.length).toBeLessThanOrEqual(52);
});

test("Grill progress counts answers and judgments independently in each locale", () => {
  const global = messages();
  const progress = (answered: number, judged: number) =>
    global.t("grill.progress", {
      answered: global.t("grill.answeredOf", { count: answered, n: String(answered), total: "25" }),
      judged: global.t("grill.judgedCount", { count: judged, n: String(judged) }),
    });
  expect(progress(0, 0)).toBe("0 ответов из 25 · 0 оценено");
  expect(progress(2, 1)).toBe("2 ответа из 25 · 1 оценён");
  expect(progress(11, 5)).toBe("11 ответов из 25 · 5 оценено");
  expect(progress(21, 11)).toBe("21 ответ из 25 · 11 оценено");
  expect(progress(25, 22)).toBe("25 ответов из 25 · 22 оценены");
  global.locale.value = "en";
  expect(progress(2, 1)).toBe("2 of 25 answered · 1 judged");
});

test("Grill question tags and pad labels follow the interface locale", () => {
  const global = messages();
  vi.stubGlobal("useI18n", () => global);
  try {
    const indexTag = useIndexTag();
    for (const [locale, first, state] of [
      ["ru", "В01", "Без ответа"],
      ["en", "Q01", "Unanswered"],
    ]) {
      global.locale.value = locale;
      const tag = indexTag("question", 1);
      expect(tag).toBe(first);
      expect(global.t("grill.pad", { tag, state })).toBe(first + ": " + state);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

test("Progress localizes Topic references, completion counts and Grill answer counts", () => {
  const i18n = messages();
  vi.stubGlobal("useI18n", () => i18n);
  try {
    const tag = useIndexTag();
    const args = (count: number) => ({ count, n: String(count), total: "27" });
    expect(tag("topic", 1)).toBe("Т01");
    expect([1, 2, 11, 21, 22].map((n) => i18n.t("progress.masteredOf", args(n)))).toEqual([
      "Пройдено тем: 1 из 27",
      "Пройдено тем: 2 из 27",
      "Пройдено тем: 11 из 27",
      "Пройдено тем: 21 из 27",
      "Пройдено тем: 22 из 27",
    ]);
    expect([1, 2, 5, 11].map((n) => i18n.t("progress.catalog", args(n)))).toEqual([
      "1 тема в вашем каталоге",
      "2 темы в вашем каталоге",
      "5 тем в вашем каталоге",
      "11 тем в вашем каталоге",
    ]);
    const breakdown = () =>
      i18n.t("progress.answerBreakdown", {
        strong: i18n.t("progress.strong", args(21)),
        partial: i18n.t("progress.partial", args(2)),
        weak: i18n.t("progress.weak", args(11)),
      });
    expect(breakdown()).toBe("21 сильный · 2 неполных · 11 слабых");
    i18n.locale.value = "en";
    expect(tag("topic", 1)).toBe("T01");
    expect(i18n.t("progress.masteredOf", args(2))).toBe("2 of 27 Topics completed");
    expect(i18n.t("progress.catalog", args(1))).toBe("1 Topic in your Topic Catalog");
    expect(breakdown()).toBe("21 strong · 2 partial · 11 weak");
  } finally {
    vi.unstubAllGlobals();
  }
});
