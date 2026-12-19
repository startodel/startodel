import { isUuid, TrackSlug, type TranslationStatus } from "@startodel/core";
import type { LinkTarget } from "../ui-types/nav";
import type { TranslationNotice } from "../ui-types/reading";

export function readingHeaders(locale: string, track?: string) {
  const headers: Record<string, string> = {
    "x-startodel-locale": locale === "ru" ? "ru" : "en",
  };
  if (track && (isUuid(track) || TrackSlug.safeParse(track).success))
    headers["x-startodel-track"] = track;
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
export async function rememberReadingLanguageFromQuery(refresh: () => Promise<void>) {
  const route = useRoute();
  const request = useRequestFetch();
  const nuxtApp = useNuxtApp();
  async function remember(target: Pick<typeof route, "path" | "query" | "params" | "hash">) {
    const requested = target.query.language;
    const onTrack = /\/tracks\/[^/]+(?:\/exercises)?\/?$/.test(target.path);
    const track =
      typeof target.query.track === "string"
        ? target.query.track
        : onTrack && typeof target.params.slug === "string"
          ? target.params.slug
          : undefined;
    if (typeof requested !== "string" || !requested || !track) return;
    try {
      await request(`/api/tracks/${encodeURIComponent(track)}/reading-language`, {
        method: "PATCH",
        body: { language: requested },
      });
    } catch {
      // The Track does not offer that language. Show the remembered choice instead.
    }
    const query = { ...target.query };
    delete query.language;
    return { path: target.path, query, hash: target.hash, replace: true };
  }

  if (import.meta.client) {
    onBeforeRouteUpdate(async (to, from) => {
      if (to.path !== from.path || !to.query.language) return;
      const clean = await remember(to);
      if (clean) {
        await refresh();
        return clean;
      }
    });
  }
  if (route.query.language) {
    const clean = await remember(route);
    if (clean) await nuxtApp.runWithContext(() => navigateTo(clean, { replace: true }));
  }
}
