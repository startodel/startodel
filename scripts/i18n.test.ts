import { expect, test } from "vite-plus/test";
import { checkMessages } from "./i18n.mjs";
import en from "../apps/web/i18n/locales/en.json";
import ru from "../apps/web/i18n/locales/ru.json";

test("Mastery 1 hints identify Quizzes as the only automatic route to level 2", () => {
  expect(en.mastery.evidence1).toContain("Only Quiz results");
  expect(ru.mastery.evidence1).toContain("Только результаты тестов");
  expect(en.mastery.evidence1).not.toContain("Exercise");
  expect(ru.mastery.evidence1).not.toContain("задач");
});

test("Mastery 2 hints give the passing score for each Quiz in both languages", () => {
  for (const hint of [en.review.levelTwoHint, en.mastery.evidence2]) {
    expect(hint).toContain("at least 80%");
    expect(hint).toContain("latest attempt at each Lesson Quiz");
  }
  for (const hint of [ru.review.levelTwoHint, ru.mastery.evidence2]) {
    expect(hint).toContain("не менее 80 %");
    expect(hint).toContain("последней попытке каждого теста");
  }
  expect(en.mastery.evidence2).toContain("at least one Quiz");
  expect(en.mastery.evidence2).not.toContain("Exercise");
  expect(ru.mastery.evidence2).toContain("хотя бы один тест");
  expect(ru.mastery.evidence2).not.toContain("задач");
});

test("reports missing, extra, empty, unknown and unused messages", () => {
  expect(
    checkMessages(
      { ui: { label: "Тема", missing: "Трек", empty: "", unused: "Урок" } },
      { ui: { label: "Topic", extra: "Extra", empty: "Empty", unused: "Lesson" } },
      ["ui.label", "ui.missing", "ui.empty", "ui.extra", "ui.unknown"],
    ),
  ).toEqual(
    expect.arrayContaining([
      "en: missing ui.missing",
      "ru: missing ui.extra",
      "ru: empty ui.empty",
      "unknown key ui.unknown",
      "unused key ui.unused",
    ]),
  );
});

test("a bare @ identifies the locale, key and literal escape", () => {
  const messages = { field: { email: "name@example.com" } };
  expect(
    checkMessages(messages, { field: { email: "name{'@'}example.com" } }, ["field.email"]),
  ).toEqual(["ru: bare @ in field.email (write {'@'} for a literal @)"]);
  const linked = { label: "@:name / @.lower:name", name: "Name" };
  expect(checkMessages(linked, linked, ["label", "name"])).toEqual([]);
});

test("allow-unused keeps missing translations and unknown references strict", () => {
  expect(
    checkMessages({ pending: "Урок", missing: "Тема" }, { pending: "Lesson" }, ["unknown"], {
      allowUnused: true,
    }),
  ).toEqual(["en: missing missing", "unknown key unknown"]);
});
