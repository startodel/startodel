import { basePath, localizedPath, pageLocale } from "../shared/locale";
import { cabinetResourceKind, isBoardLink } from "../shared/public-pages";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";

// Keep request URLs, diagnostics and hydration data out of public 404s.
export default defineNitroErrorHandler(async (error, event) => {
  const path = getRequestURL(event).pathname;
  if (error.statusCode !== 404) return;
  const json = path.startsWith("/api/public/") || path.startsWith("/og/");
  const cabinet = cabinetResourceKind(path);
  const version = isBoardLink(path);
  if (
    !version &&
    !json &&
    !cabinet &&
    !event.context.unmatchedPage &&
    !/^\/(u|t)\//.test(basePath(path))
  )
    return;
  const lang = pageLocale(path);
  const { brand, common, legal } = lang === "en" ? en : ru;
  const body = json
    ? '{"message":"Not found"}'
    : `<!doctype html><html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<link rel="stylesheet" href="/error-assets/page.css">
<meta name="robots" content="noindex">
<title>${common.notFound} · ${brand}</title>
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" type="image/svg+xml" href="/brand/favicon.svg">
<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
</head>
<body class="s-root">
<div class="s-page s-stack" style="padding-block: var(--s-16)">
<main class="s-stack"><h1 class="s-title">${common.notFound}</h1><a class="s-link" href="${localizedPath("/", lang)}">${brand}</a></main>
<footer><a class="s-link" href="${localizedPath("/terms", lang)}">${legal.terms}</a> · <a class="s-link" href="${localizedPath("/privacy", lang)}">${legal.privacy}</a> · <a class="s-link" href="${localizedPath("/rules", lang)}">${legal.rules}</a></footer>
</div>
</body></html>`;
  await sendWebResponse(
    event,
    new Response(body, {
      status: 404,
      headers: {
        ...((cabinet || version) && { "cache-control": "private, no-store" }),
        "x-robots-tag": "noindex",
        ...(version && { "referrer-policy": "no-referrer" }),
        "content-type": json ? "application/json" : "text/html; charset=utf-8",
      },
    }),
  );
});
