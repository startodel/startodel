import { publicOAuthCallback } from "../../shared/oauth-callback";
import type { TrackLanguage } from "@startodel/core";
import { alternateUrls, localizedPath, openGraphLocale } from "../../shared/locale";

export interface PublicContentHead {
  shownLanguage: TrackLanguage;
  canonicalPath: string;
  alternates?: { hreflang: string; path: string }[];
}

export function usePublicOrigin() {
  return useState("public-origin", () => {
    const callback = import.meta.server ? publicOAuthCallback(useRuntimeConfig().oauth) : "";
    return new URL(callback || useRequestURL().href).origin;
  });
}
export function usePublicHead(
  title: string,
  description: string,
  path: string,
  type: "website" | "article" | "profile" = "website",
  structuredData?: (pageUrl: (path: string) => string) => Record<string, unknown>,
  content?: PublicContentHead,
) {
  const origin = usePublicOrigin().value;
  const { locale, t } = useI18n();
  const alternates = content
    ? (content.alternates ?? []).map(
        (alternate) => [alternate.hreflang, origin + alternate.path] as const,
      )
    : Object.entries(alternateUrls(origin, path));
  const pageUrl = (target: string) =>
    origin + (content ? target : localizedPath(target, locale.value));
  const url = content ? origin + content.canonicalPath : pageUrl(path);
  const image =
    origin +
    "/og" +
    (path.startsWith("/u/") ? path : "/site") +
    ".png?lang=" +
    locale.value +
    (content && useRoute().path.startsWith("/en/") ? "&translation=en" : "");
  const schema = structuredData?.(pageUrl);
  const shown = content?.shownLanguage;
  useHead({
    title,
    htmlAttrs: shown ? { lang: shown } : undefined,
    script: schema
      ? [
          {
            type: "application/ld+json",
            key: "public-resource",
            innerHTML: JSON.stringify({
              "@context": "https://schema.org",
              url,
              inLanguage: shown,
              ...schema,
            }).replaceAll("<", "\\u003c"),
          },
        ]
      : [],
    link: [
      { rel: "canonical", href: url },
      ...alternates.map(([hreflang, href]) => ({
        rel: "alternate" as const,
        type: "text/html",
        hreflang,
        href,
      })),
    ],
  });
  useSeoMeta({
    description,
    ogTitle: title,
    ogDescription: description,
    ogUrl: url,
    ogLocale: openGraphLocale(shown ?? locale.value),
    ogType: type,
    ogSiteName: () => t("brand"),
    ogImage: image,
    ogImageWidth: 1200,
    ogImageHeight: 630,
    twitterCard: "summary_large_image",
    twitterTitle: title,
    twitterDescription: description,
    twitterImage: image,
  });
}
