import type { TranslationStatus } from "@startodel/core";
import type { LinkTarget } from "../ui-types/nav";
import type { TranslationNotice } from "../ui-types/reading";

export function readingHeaders(locale: string, track?: string) {
  const headers: Record<string, string> = {
    "x-startodel-locale": locale === "ru" ? "ru" : "en",
  };
  if (track) headers["x-startodel-track"] = track;
  return headers;
}

/** A stale Translation links to the original when that language is one the Track offers. */
export function originalReadingLink(
  status: TranslationStatus | undefined,
  originalLanguage: string | undefined,
  readingLanguage: string | undefined,
  available: readonly string[] | undefined,
  to: LinkTarget,
): LinkTarget | undefined {
  if (status !== "stale" || !originalLanguage || originalLanguage === readingLanguage) return;
  if (!available?.includes(originalLanguage)) return;
  return to;
}

export function translationNotice(
  status: TranslationStatus | undefined,
  originalTo?: LinkTarget,
): TranslationNotice | undefined {
  if (status !== "missing" && status !== "stale") return;
  return originalTo ? { status, originalTo } : { status };
}

/**
 * `?language=` on a Track, Lesson or Practice page stores the Reading Language, then leaves
 * the address without that parameter.
 */
export async function rememberReadingLanguageFromQuery() {
  const route = useRoute();
  const requested = route.query.language;
  const onTrack = /\/tracks\/[^/]+\/?$/.test(route.path);
  const track =
    typeof route.query.track === "string"
      ? route.query.track
      : onTrack && typeof route.params.slug === "string"
        ? route.params.slug
        : undefined;
  if (typeof requested !== "string" || !requested || !track) return;
  const request = useRequestFetch();
  const nuxtApp = useNuxtApp();
  try {
    await request(`/api/tracks/${encodeURIComponent(track)}/reading-language`, {
      method: "PATCH",
      body: { language: requested },
    });
  } catch {
    // The Track does not offer that language. Show the remembered choice instead.
  }
  const query = { ...route.query };
  delete query.language;
  // The await above leaves the Nuxt context, so the redirect has to run inside it.
  await nuxtApp.runWithContext(() => navigateTo({ path: route.path, query }, { replace: true }));
}
