import { isBoardLink } from "../../shared/public-pages";
import { defineHandler } from "nuxt/server";
import { recordPageVisit } from "@startodel/db";
import { basePath } from "../../shared/locale";
import { database } from "../lib/pool";
import { requestVisitor } from "../lib/visitor";

export default defineHandler((event) => {
  if (import.meta.prerender || event.req.method !== "GET") return;
  const headers = event.req.headers;
  const acceptsHtml = headers
    .get("accept")
    ?.split(",")
    .some(
      (range) =>
        /^\s*text\/html\s*(?:;|$)/i.test(range) && !/;\s*q\s*=\s*0(?:\.0*)?\s*(?:;|$)/i.test(range),
    );
  if (
    !acceptsHtml ||
    [headers.get("sec-purpose"), headers.get("purpose")].some((value) =>
      /\bprefetch\b/i.test(value ?? ""),
    )
  )
    return;
  const url = event.url;
  if (isBoardLink(url.pathname)) return;
  if (
    /^\/(?:api|mcp|oauth|\.well-known|auth|_nuxt|__nuxt_error)(?:\/|$)/i.test(
      basePath(url.pathname),
    )
  )
    return;
  const visitor = requestVisitor(event);
  if (!visitor) return;
  const referrer = URL.parse(headers.get("referer") ?? "");
  const utm = (key: string) =>
    Array.from((url.searchParams.get(key) ?? "").replaceAll("\0", "").trim())
      .slice(0, 128)
      .join("") || null;
  const ua = visitor.userAgent;
  const device = /ipad|tablet|android(?!.*mobile)/i.test(ua)
    ? "tablet"
    : /mobile|iphone|ipod/i.test(ua)
      ? "mobile"
      : "desktop";
  event.context.recordPageVisit = () =>
    recordPageVisit(database(), visitor, {
      path: url.pathname,
      referrerHost:
        referrer && /^https?:$/.test(referrer.protocol) && referrer.host !== url.host
          ? referrer.host
          : null,
      utmSource: utm("utm_source"),
      utmMedium: utm("utm_medium"),
      utmCampaign: utm("utm_campaign"),
      device,
    });
});
