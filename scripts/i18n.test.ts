import { expect, test } from "vite-plus/test";
import { checkMessages } from "./i18n.mjs";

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
