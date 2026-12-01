import { lessonSearchLanguages } from "@startodel/core";
import { localizedPath, type UiLocale } from "./locale";

export function publicTrackPath(slug: string) {
  return "/t/" + encodeURIComponent(slug);
}

export const publicContentPath = localizedPath;

export function publicContentLink(path: string, language: UiLocale) {
  return { to: publicContentPath(path, language), locale: language };
}

function publicLocales(languages: readonly string[]) {
  return (["en", "ru"] as const).filter((code) => languages.includes(code));
}

export function publicReadingLocale(languages: readonly string[], requested: string) {
  const locales = publicLocales(languages);
  return locales.find((locale) => locale === requested) ?? locales[0];
}

export interface PublicLanguageLink {
  code: string;
  to: string;
  locale: UiLocale;
}

function publicVersions(path: string, languages: readonly string[]) {
  const links = publicLocales(languages).map((code) => ({
    code,
    ...publicContentLink(path, code),
  }));
  const first = links[0];
  const alternates: { hreflang: string; path: string }[] = links.map(({ code, to }) => ({
    hreflang: code,
    path: to,
  }));
  if (first) alternates.push({ hreflang: "x-default", path: first.to });
  return { links, alternates };
}

export function sitemapLanguageEntries(path: string, languages: readonly string[]) {
  const { links, alternates } = publicVersions(path, languages);
  return links.map(({ to }) => ({ path: to, alternates }));
}

export function trackPublicSeo(path: string, visible: readonly string[], requested: string) {
  const { links, alternates } = publicVersions(path, visible);
  const target = links.find((link) => link.code === requested) ?? links[0];
  if (target)
    return { shownLanguage: target.code, canonicalPath: target.to, alternates, languages: links };
}

export function publicLessonLanguages(
  lesson: {
    originalLanguage: string;
    translationLanguages: readonly string[];
  },
  visible: readonly string[],
) {
  if (!publicLocales(visible).length) return [];
  return lessonSearchLanguages(lesson.originalLanguage, lesson.translationLanguages, visible);
}
