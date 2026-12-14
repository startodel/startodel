import { trackReturnTo } from "../../shared/return-to";
import { cabinetResourceKind, isPublicPage } from "../../shared/public-pages";
import {
  basePath,
  localizedPath,
  pageLocale,
  languageCookie,
  privateTrackPath,
} from "../../shared/locale";
const connectionSettings = /^\/settings(?:\/connect)?\/?$/;

export default defineNuxtRouteMiddleware(async (to, from) => {
  const path = basePath(to.path);
  if (/^\/api(?:\/|$)/i.test(path)) return;
  if (!to.matched.length) {
    // Let Nuxt raise its route 404 and serve the same document to browsers and crawlers.
    if (import.meta.server) useRequestEvent()!.context.unmatchedPage = true;
    return;
  }
  const locale =
    to.path === "/" && useCookie(languageCookie).value === "ru" ? "ru" : pageLocale(to.path);
  const target = (value: string) => localizedPath(value, locale);
  const { session, loggedIn } = useUserSession();
  const redirectEntry = (value: string) =>
    navigateTo({ path: target(value), query: to.query, hash: to.hash });
  if (path === "/" && loggedIn.value) return redirectEntry("/dashboard");
  if (to.path === "/" && locale === "ru") return redirectEntry("/");
  if (path === "/signin/link") return;
  if (path === "/signin") {
    if (!loggedIn.value) return;
    if (to.query.returnTo === undefined) return redirectEntry("/dashboard");
    return navigateTo(trackReturnTo(to.query.returnTo) ?? target("/dashboard"));
  }
  if (isPublicPage(to.path)) {
    // Keep the sealed Session's contents out of public hydration payloads.
    if (import.meta.server) {
      useRequestEvent()!.context.publicSignedIn = loggedIn.value;
      session.value = null;
    }
    return;
  }
  // The design showcase holds no learner data. It is served only in development or behind a flag.
  if (
    isDesignShowcasePath(to.path) &&
    designShowcaseEnabled(import.meta.dev, useRuntimeConfig().public.designShowcase)
  ) {
    if (import.meta.server) session.value = null;
    return;
  }
  const me = useMe();
  const kind = cabinetResourceKind(to.path);
  if (kind) {
    const ref = String(kind === "lessons" ? to.params.id : to.params.slug);
    const language = to.query.language;
    const requested = language === "en" || language === "ru" ? language : locale;
    const member = typeof to.query.track === "string" ? to.query.track : undefined;
    const destination = await useRequestFetch()(`/api/cabinet/${kind}/${encodeURIComponent(ref)}`, {
      headers: readingHeaders(requested, member),
    });
    if (!destination.owned) {
      if (destination.publicPath)
        return navigateTo(destination.publicPath + to.hash, { redirectCode: 302, replace: true });
      if (loggedIn.value) throw createError({ statusCode: 404, statusMessage: "Not Found" });
    } else if ("slug" in destination && destination.slug !== ref) {
      // Preserve the original query encoding and repeated keys in legacy UUID bookmarks.
      const tail = import.meta.server ? useRequestURL().search : to.fullPath.slice(to.path.length);
      return navigateTo(privateTrackPath(destination.slug, locale) + tail, {
        external: true,
        redirectCode: 301,
        replace: true,
      });
    }
  }
  if (path === "/reset-track") return;
  if (!loggedIn.value) {
    me.value = undefined;
    if (/^\/login\/?$/.test(path)) return redirectEntry("/");
    return navigateTo(target("/"), { external: true, redirectCode: 302 });
  }
  if (path === "/consent" || path === "/flags") return;
  const account = await fetchMe();
  me.value = account;
  if (kind || to.meta.trackAuthorPage) return;
  // An OAuth Client can connect before onboarding. Its Owner can manage connections in Settings.
  if (!account.onboarded && connectionSettings.test(path)) {
    // Keep the current Settings visit open after the Owner disconnects the last app.
    if (import.meta.client && connectionSettings.test(basePath(from.path))) return;
    const connections = await useRequestFetch()("/api/connections");
    if (connections.length) return;
  }
  if (
    !account.onboarded &&
    !["/onboarding", "/onboarding/connect"].includes(path.replace(/\/$/, ""))
  )
    return navigateTo(target("/onboarding"));
  if (/^\/login\/?$/.test(path)) return redirectEntry("/dashboard");
});
