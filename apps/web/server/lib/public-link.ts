import type { PublicLinkResource } from "@startodel/db";
import {
  publicContentLink,
  publicLessonLanguages,
  publicReadingLocale,
  publicTrackPath,
} from "../../shared/public-language";
import { publicData } from "./public-reader";

/** Cabinet redirects and Share use the language versions served by the public page. */
export async function publicLink(ref: PublicLinkResource, requested: string) {
  const targets = await publicData().linkTargets(ref, requested === "ru" ? "ru" : "en");
  for (const { slug, visibleLanguages, lesson, title, translatedTitle } of targets) {
    const languages = lesson ? publicLessonLanguages(lesson, visibleLanguages) : visibleLanguages;
    const locale = publicReadingLocale(languages, requested);
    if (locale) {
      const path = publicTrackPath(slug) + (lesson ? "/lessons/" + lesson.id : "");
      return {
        ...publicContentLink(path, locale),
        title: locale === requested ? (translatedTitle ?? title) : title,
      };
    }
  }
}
