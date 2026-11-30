import { expect, test } from "vite-plus/test";
import {
  lessonPublicSeo,
  publicContentPath,
  publicLanguageLinks,
  sitemapLanguageEntries,
  trackPublicSeo,
} from "../shared/public-language";

const path = "/u/ada/loops";
const lesson = path + "/lessons/11111111-1111-4111-8111-111111111111";

test("a Track with English and Russian is self-canonical on both URLs", () => {
  const shared = {
    path,
    primaryLanguage: "en",
    visibleLanguages: ["en", "ru"],
    shownLanguage: "en",
  };
  const english = trackPublicSeo({ ...shared, readingLanguage: "en" });
  const russian = trackPublicSeo({ ...shared, readingLanguage: "ru", shownLanguage: "ru" });
  expect(english).toMatchObject({ canonicalPath: path, indexable: true });
  expect(russian.canonicalPath).toBe("/ru" + path);
  expect(english.alternates).toEqual(russian.alternates);
  expect(english.alternates.map((link) => link.hreflang)).toEqual(["en", "ru", "x-default"]);
  expect(english.alternates.find((link) => link.hreflang === "x-default")?.path).toBe(path);
  expect(publicLanguageLinks(path, ["en", "ru"], "en")).toEqual([
    { code: "en", to: path, locale: "en" },
    { code: "ru", to: path, locale: "ru" },
  ]);
});

test("a Russian-only Track is canonical on /ru, including from the unprefixed URL", () => {
  const shared = {
    path,
    primaryLanguage: "ru",
    visibleLanguages: ["ru"],
    shownLanguage: "ru",
  };
  expect(trackPublicSeo({ ...shared, readingLanguage: "ru" })).toMatchObject({
    canonicalPath: "/ru" + path,
    indexable: true,
    alternates: [],
  });
  expect(trackPublicSeo({ ...shared, readingLanguage: "en" })).toMatchObject({
    canonicalPath: "/ru" + path,
    indexable: false,
    alternates: [],
  });
  expect(publicLanguageLinks(path, ["ru"], "ru")).toEqual([]);
  expect(sitemapLanguageEntries(path, ["ru"], ["ru"], "ru")).toEqual([
    { path: "/ru" + path, alternates: [] },
  ]);
});

test("an untranslated Lesson points at its original URL and a stale one stays canonical", () => {
  const shared = {
    path: lesson,
    primaryLanguage: "en",
    originalLanguage: "en",
    visibleLanguages: ["en", "ru"],
    shownLanguage: "en",
  };
  expect(
    lessonPublicSeo({ ...shared, readingLanguage: "ru", translationLanguages: [] }),
  ).toMatchObject({
    canonicalPath: lesson,
    indexable: false,
    alternates: [],
  });
  const stale = lessonPublicSeo({
    ...shared,
    readingLanguage: "ru",
    translationLanguages: ["ru"],
    shownLanguage: "ru",
  });
  expect(stale.indexable).toBe(true);
  expect(stale.canonicalPath).toBe("/ru" + lesson);
  expect(stale.alternates.map((link) => link.hreflang)).toEqual(["en", "ru", "x-default"]);
  expect(publicContentPath(lesson, "pt-br")).toBe(lesson);
});
