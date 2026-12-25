// Files in public/ never reach this middleware. Cache those with routeRules in nuxt.config.ts.
import { defineHandler, getRequestURL } from "nuxt/server";
import { hasSessionCookie } from "../utils/require-user";
import { basePath } from "../../shared/locale";
import { isBoardLink, isPublicPage } from "../../shared/public-pages";

export default defineHandler((event) => {
  const { pathname } = getRequestURL(event);
  const path = basePath(pathname);
  const headers = event.res.headers;
  if (isBoardLink(pathname)) {
    headers.set("cache-control", "private, no-store");
    headers.set("x-robots-tag", "noindex, nofollow, noarchive");
    headers.set("referrer-policy", "no-referrer");
  } else if (/^\/(?:consent|reset-track)\/?$/i.test(path)) {
    headers.set("cache-control", "private, no-store");
    headers.set("content-security-policy", "frame-ancestors 'none'");
    headers.set("x-frame-options", "DENY");
    headers.set("referrer-policy", "strict-origin");
  } else if (
    (event.req.method === "GET" && pathname === "/api/github-stars") ||
    pathname === "/sitemap.xml" ||
    pathname === "/robots.txt" ||
    pathname.startsWith("/og/")
  ) {
    headers.set("cache-control", "public, max-age=300, stale-while-revalidate=3600");
  } else if (isPublicPage(pathname) || /^\/login\/?$/.test(path)) {
    headers.append("vary", "Cookie, Accept-Encoding");
    headers.set(
      "cache-control",
      hasSessionCookie(event)
        ? "private, no-store"
        : /^\/overlay\/?$/.test(path)
          ? "public, max-age=5"
          : "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
    );
  } else if (
    path !== pathname ||
    /^\/(app|signin|auth|dashboard|settings|onboarding|tracks|lessons|exercises|topics|boards|grills|reviews|progress|flags|mcp|api)(\/|$)/i.test(
      path,
    )
  ) {
    headers.set("cache-control", "private, no-store");
  }
});
