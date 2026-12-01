import { publicOAuthCallback } from "../../shared/oauth-callback";
import { lessonAlternateLanguages, lessonSearchLanguages } from "@startodel/core";
import { defineHandler, useRuntimeConfig } from "nuxt/server";
import { alternateUrls } from "../../shared/locale";
import { lessonOriginalUrlLanguage, sitemapLanguageEntries } from "../../shared/public-language";
import { publicData } from "../lib/public-reader";
import { escapeXml } from "../lib/xml";

export default defineHandler(async (event) => {
  const origin = new URL(publicOAuthCallback(useRuntimeConfig().oauth) || event.req.url).origin;
  const translated = new Map<string, string | undefined>([
    ["/", undefined],
    ["/rules", undefined],
    ["/terms", undefined],
    ["/privacy", undefined],
    ["/overlay", undefined],
  ]);
  const content: {
    path: string;
    lastmod?: string;
    languages: string[];
    alternates: string[];
    primary: string;
  }[] = [];
  for (const row of await publicData().sitemap()) {
    const profile = "/u/" + encodeURIComponent(row.login);
    if (row.profileEnabled && !translated.has(profile)) translated.set(profile, undefined);
    let profileUpdated: string | undefined;
    for (const track of row.tracks) {
      const date = track.updatedAt.toISOString();
      if (row.profileEnabled && (profileUpdated ?? "") < date) profileUpdated = date;
      const trackPath = profile + "/" + encodeURIComponent(track.slug);
      content.push({
        path: trackPath,
        lastmod: date,
        languages: track.visibleLanguages,
        alternates: track.visibleLanguages,
        primary: track.language,
      });
      for (const lesson of track.lessons) {
        const lessonPath = trackPath + "/lessons/" + encodeURIComponent(lesson.id);
        content.push({
          path: lessonPath,
          lastmod: lesson.updatedAt.toISOString(),
          languages: lessonSearchLanguages(
            lesson.originalLanguage,
            lesson.translationLanguages,
            track.visibleLanguages,
          ).map((language) =>
            language === lesson.originalLanguage
              ? lessonOriginalUrlLanguage(
                  lesson.originalLanguage,
                  track.language,
                  track.availableLanguages,
                )
              : language,
          ),
          alternates: lessonAlternateLanguages(
            lesson.originalLanguage,
            lesson.translationLanguages,
            track.visibleLanguages,
          ),
          primary: track.language,
        });
      }
    }
    if (row.profileEnabled && profileUpdated && (translated.get(profile) ?? "") < profileUpdated)
      translated.set(profile, profileUpdated);
  }
  function entry(loc: string, lastmod?: string, links = "") {
    return `<url><loc>${escapeXml(loc)}</loc>${lastmod ? "<lastmod>" + lastmod + "</lastmod>" : ""}${links}</url>`;
  }
  function linksFor(alternates: { hreflang: string; path: string }[]) {
    return alternates
      .map(
        (alternate) =>
          `<xhtml:link rel="alternate" hreflang="${alternate.hreflang}" href="${escapeXml(origin + alternate.path)}"/>`,
      )
      .join("");
  }
  const urls = Array.from(translated, ([path, lastmod]) => {
    const alternates = alternateUrls(origin, path);
    const links = Object.entries(alternates)
      .map(
        ([lang, url]) =>
          `<xhtml:link rel="alternate" hreflang="${lang}" href="${escapeXml(url)}"/>`,
      )
      .join("");
    return [alternates.en, alternates.ru].map((url) => entry(url, lastmod, links)).join("");
  });
  for (const item of content) {
    for (const localized of sitemapLanguageEntries(
      item.path,
      item.languages,
      item.alternates,
      item.primary,
    )) {
      urls.push(entry(origin + localized.path, item.lastmod, linksFor(localized.alternates)));
    }
  }
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' +
      urls.join("") +
      "</urlset>",
    { headers: { "content-type": "application/xml; charset=utf-8" } },
  );
});
