import { publicOAuthCallback } from "../../shared/oauth-callback";
import { defineHandler, useRuntimeConfig } from "nuxt/server";
import { alternateUrls } from "../../shared/locale";
import {
  publicLessonLanguages,
  publicTrackPath,
  sitemapLanguageEntries,
} from "../../shared/public-language";
import { publicData } from "../lib/public-reader";
import { escapeXml } from "../lib/xml";

export default defineHandler(async (event) => {
  const origin = new URL(publicOAuthCallback(useRuntimeConfig().oauth) || event.req.url).origin;
  const translated = new Map<string, string | undefined>([
    ["/", undefined],
    ["/story", undefined],
    ["/rules", undefined],
    ["/terms", undefined],
    ["/privacy", undefined],
    ["/overlay", undefined],
  ]);
  const content: {
    path: string;
    lastmod?: string;
    languages: string[];
  }[] = [];
  for (const row of await publicData().sitemap()) {
    const profile = "/u/" + encodeURIComponent(row.login);
    if (row.profileEnabled && !translated.has(profile)) translated.set(profile, undefined);
    let profileUpdated: string | undefined;
    for (const track of row.tracks) {
      const date = track.updatedAt.toISOString();
      if (row.profileEnabled && (profileUpdated ?? "") < date) profileUpdated = date;
      const trackPath = publicTrackPath(track.slug);
      content.push({
        path: trackPath,
        lastmod: date,
        languages: track.visibleLanguages,
      });
      for (const lesson of track.lessons) {
        const lessonPath = trackPath + "/lessons/" + encodeURIComponent(lesson.id);
        content.push({
          path: lessonPath,
          lastmod: lesson.updatedAt.toISOString(),
          languages: publicLessonLanguages(lesson, track.visibleLanguages),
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
    for (const localized of sitemapLanguageEntries(item.path, item.languages)) {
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
