import { platformHome, productReturnTo, signInReturnTo } from "../../shared/return-to";
import { cabinetResourceKind, isPublicPage } from "../../shared/public-pages";
import {
  basePath,
  localizedPath,
  pageLocale,
  languageCookie,
  privateTrackPath,
  trackExercisesPath,
} from "../../shared/locale";

export default defineNuxtRouteMiddleware(async (to) => {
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
  if (to.path === "/" && locale === "ru") return redirectEntry("/");
  if (path === "/signin/link") return;
  if (path === "/signin") {
    if (!loggedIn.value) return;
    return navigateTo(signInReturnTo(to.query.returnTo) ?? target(platformHome));
  }
  // Old bookmarks carry a fragment, invisible to SSR. Hydrate the original page
  // before replacing it. The public catalogue has no separate Exercises list.
  if (import.meta.client && to.hash === "#exercises" && /^\/(tracks|t)\/[^/]+\/?$/.test(path)) {
    const destination = {
      path: path.startsWith("/tracks/")
        ? trackExercisesPath(String(to.params.slug), locale)
        : to.path,
      query: to.query,
    };
    if (!useNuxtApp().isHydrating) return navigateTo(destination, { replace: true });
    const router = useRouter();
    onNuxtReady(() => {
      if (router.currentRoute.value.fullPath === to.fullPath) void router.replace(destination);
    });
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
      const trackPath = to.meta.trackExercises ? trackExercisesPath : privateTrackPath;
      return navigateTo(trackPath(destination.slug, locale) + tail, {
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
    const returnTo = productReturnTo(to.path.replace(/\/$/, ""));
    if (returnTo) return navigateTo({ path: target("/signin"), query: { returnTo } });
    return navigateTo(target("/"), { external: true, redirectCode: 302 });
  }
  if (path === "/consent" || path === "/flags" || path === platformHome) return;
  // The Track programme and Exercises use their graph; the shell uses the Session.
  // Their cabinet lookup above still checks access on every navigation.
  if (kind === "tracks") return;
  me.value = await fetchMe();
  if (kind || to.meta.trackAuthorPage) return;
  if (/^\/login\/?$/.test(path)) return redirectEntry(platformHome);
});
