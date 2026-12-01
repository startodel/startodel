import { lessonAlternateLanguages, lessonSearchLanguages } from "@startodel/core";
import { basePath, pageLocale } from "./locale";

/** The Track owns its unprefixed URL. Translations add their language to that same path. */
export function publicContentPath(path: string, language: string, primary: string) {
  const base = basePath(path);
  return language !== primary && (language === "en" || language === "ru")
    ? "/" + language + base
    : base;
}

export function publicContentLink(path: string, language: string, primary: string) {
  const to = publicContentPath(path, language, primary);
  return { to, locale: pageLocale(to) };
}

/** Keep the historical redirect for redundant English URLs. Availability can change. */
export function englishContentRedirect(primary: string, available: readonly string[]) {
  if (primary === "en") return 301;
  if (!available.includes("en")) return 302;
}

/** A reused English Lesson falls back to the unprefixed URL when the Track does not offer English. */
export function lessonOriginalUrlLanguage(
  original: string,
  primary: string,
  available: readonly string[],
) {
  return original === "en" && !available.includes("en") ? primary : original;
}

export interface PublicLanguageLink {
  code: string;
  to: string;
  locale: "en" | "ru";
}

export interface PublicAlternate {
  hreflang: string;
  path: string;
}

export interface PublicSeo {
  canonicalPath: string;
  /** Self-canonical. Untranslated and non-visible URLs point elsewhere and stay out of the sitemap. */
  indexable: boolean;
  alternates: PublicAlternate[];
  shownLanguage: string;
}

function xDefault(languages: readonly string[], primary: string) {
  if (languages.includes("en")) return "en";
  if (languages.includes(primary)) return primary;
  return languages[0] ?? primary;
}

function alternatesFor(
  path: string,
  languages: readonly string[],
  primary: string,
): PublicAlternate[] {
  if (languages.length < 2) return [];
  return [...languages, "x-default"].map((hreflang) => ({
    hreflang,
    path: publicContentPath(
      path,
      hreflang === "x-default" ? xDefault(languages, primary) : hreflang,
      primary,
    ),
  }));
}

export function publicLanguageLinks(
  path: string,
  visibleLanguages: readonly string[],
  primary: string,
): PublicLanguageLink[] {
  if (visibleLanguages.length < 2) return [];
  return visibleLanguages.map((code) => ({ code, ...publicContentLink(path, code, primary) }));
}

export function trackPublicSeo(input: {
  path: string;
  readingLanguage: string;
  primaryLanguage: string;
  visibleLanguages: readonly string[];
  shownLanguage: string;
}): PublicSeo {
  const self = publicContentPath(input.path, input.readingLanguage, input.primaryLanguage);
  const indexable = input.visibleLanguages.includes(input.readingLanguage);
  return {
    canonicalPath: indexable ? self : basePath(input.path),
    indexable,
    alternates: indexable
      ? alternatesFor(input.path, input.visibleLanguages, input.primaryLanguage)
      : [],
    shownLanguage: input.shownLanguage,
  };
}

export function lessonPublicSeo(input: {
  path: string;
  readingLanguage: string;
  primaryLanguage: string;
  originalLanguage: string;
  translationLanguages: readonly string[];
  availableLanguages: readonly string[];
  visibleLanguages: readonly string[];
  shownLanguage: string;
}): PublicSeo {
  const alternates = lessonAlternateLanguages(
    input.originalLanguage,
    input.translationLanguages,
    input.visibleLanguages,
  );
  const search = lessonSearchLanguages(
    input.originalLanguage,
    input.translationLanguages,
    input.visibleLanguages,
  );
  const indexable = search.includes(input.readingLanguage);
  const canonicalLanguage =
    indexable && input.readingLanguage !== input.originalLanguage
      ? input.readingLanguage
      : lessonOriginalUrlLanguage(
          input.originalLanguage,
          input.primaryLanguage,
          input.availableLanguages,
        );
  return {
    canonicalPath: publicContentPath(input.path, canonicalLanguage, input.primaryLanguage),
    indexable,
    alternates:
      indexable && alternates.includes(input.readingLanguage)
        ? alternatesFor(input.path, alternates, input.primaryLanguage)
        : [],
    shownLanguage: input.shownLanguage,
  };
}

/** The sitemap lists each distinct canonical URL. Single-language entries have no alternates. */
export function sitemapLanguageEntries(
  path: string,
  languages: readonly string[],
  alternateLanguages: readonly string[],
  primary: string,
) {
  const canonical = new Set(
    languages.map((language) => publicContentPath(path, language, primary)),
  );
  const alternates = alternatesFor(path, alternateLanguages, primary);
  return Array.from(canonical, (path) => ({ path, alternates }));
}
