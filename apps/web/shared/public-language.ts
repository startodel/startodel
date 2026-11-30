import {
  lessonAlternateLanguages,
  lessonSearchLanguages,
  publicReadingLanguage,
} from "@startodel/core";
import { basePath, localizedPath } from "./locale";

export { lessonAlternateLanguages, lessonSearchLanguages, publicReadingLanguage };

/** Public path for a content language. Russian uses `/ru`. Every other language uses the unprefixed path. */
export function publicContentPath(path: string, language: string) {
  return localizedPath(basePath(path), language === "ru" ? "ru" : "en");
}

export interface PublicLanguageLink {
  code: string;
  /** Unprefixed path. The locale selects `/ru` or the unprefixed URL. */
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

interface CollapsedLanguage {
  language: string;
  path: string;
}

/** One hreflang per URL. A non-UI Primary Language and English share the unprefixed path; the Primary Language keeps it. */
export function collapseLanguagePaths(
  path: string,
  languages: readonly string[],
  primary: string,
): CollapsedLanguage[] {
  const byPath = new Map<string, string>();
  for (const language of languages) {
    const localized = publicContentPath(path, language);
    const current = byPath.get(localized);
    if (!current || language === primary || (language === "en" && current !== primary))
      byPath.set(localized, language);
  }
  return [...byPath.entries()].map(([localized, language]) => ({ language, path: localized }));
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
  const collapsed = collapseLanguagePaths(path, languages, primary);
  if (collapsed.length < 2) return [];
  const fallback = xDefault(languages, primary);
  return [
    ...collapsed.map((item) => ({ hreflang: item.language, path: item.path })),
    { hreflang: "x-default", path: publicContentPath(path, fallback) },
  ];
}

export function publicLanguageLinks(
  path: string,
  visibleLanguages: readonly string[],
  primary: string,
): PublicLanguageLink[] {
  const collapsed = collapseLanguagePaths(path, visibleLanguages, primary);
  if (collapsed.length < 2) return [];
  const unprefixed = basePath(path);
  return collapsed.map((item) => ({
    code: item.language,
    to: unprefixed,
    locale: item.language === "ru" ? "ru" : "en",
  }));
}

export function trackPublicSeo(input: {
  path: string;
  readingLanguage: string;
  primaryLanguage: string;
  visibleLanguages: readonly string[];
  shownLanguage: string;
}): PublicSeo {
  const self = publicContentPath(input.path, input.readingLanguage);
  const indexable = input.visibleLanguages.includes(input.readingLanguage);
  return {
    canonicalPath: indexable ? self : publicContentPath(input.path, input.primaryLanguage),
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
  const self = publicContentPath(input.path, input.readingLanguage);
  const indexable = search.includes(input.readingLanguage);
  return {
    canonicalPath: indexable ? self : publicContentPath(input.path, input.originalLanguage),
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
  const canonical = collapseLanguagePaths(path, languages, primary);
  const alternates = alternatesFor(path, alternateLanguages, primary);
  return canonical.map((item) => ({ path: item.path, alternates }));
}
