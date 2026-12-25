import { publicOAuthCallback } from "../../shared/oauth-callback";
import {
  defineHandler,
  getCookie,
  setCookie,
  useRuntimeConfig,
  type RequestEvent,
} from "nuxt/server";
import { z } from "zod";
import { authenticateOAuthClient, InvalidOAuthScope } from "@startodel/db";
import { database } from "./pool";
import { OAuthError, parameters } from "./oauth-policy";
import { languageCookie, localizedPath, type UiLocale } from "../../shared/locale";

export function publicOrigin(event: RequestEvent) {
  const callback = publicOAuthCallback(useRuntimeConfig().oauth);
  const url = new URL(callback || event.req.url);
  if (
    !callback &&
    process.env.NODE_ENV === "production" &&
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw new Error("Configure a public OAuth callback URL");
  return url.origin;
}
const signInPages = new Set([
  "signin",
  "dashboard",
  "settings",
  "t",
  "u",
  "tracks",
  "lessons",
  "topics",
  "boards",
  "grills",
  "reviews",
  "progress",
  "flags",
  "consent",
  "terms",
  "privacy",
  "rules",
  "overlay",
  "design",
  "login",
  "reset-track",
]);

/** Locale of a same-origin page, or undefined when the path is not one. */
export function localeOfPage(pathname: string): UiLocale | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  const russian = path === "/ru" || path.startsWith("/ru/");
  const base = russian ? path.slice(3) || "/" : path;
  if (base === "/") return russian ? "ru" : "en";
  const segment = base.split("/")[1];
  if (!segment || !signInPages.has(segment)) return;
  return russian ? "ru" : "en";
}

/**
 * Remember the sign-in page's language for the provider callback.
 * The Referer must use the configured public origin. A proxy can present this
 * request as http while that origin is https.
 * A foreign origin, an unknown path, or a value that is not a URL leaves the cookie
 * alone, so an existing preference on the callback still wins.
 */
export function rememberSignInLocale(event: RequestEvent): UiLocale | undefined {
  const referer = event.req.headers.get("referer");
  if (!referer) return;
  let from: URL;
  try {
    from = new URL(referer);
  } catch {
    return;
  }
  if (from.origin !== publicOrigin(event)) return;
  const locale = localeOfPage(from.pathname);
  if (!locale) return;
  setCookie(event, languageCookie, locale, {
    path: "/",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  return locale;
}

export function localized(event: RequestEvent, path: string, locale?: UiLocale) {
  return localizedPath(path, locale ?? (getCookie(event, languageCookie) === "ru" ? "ru" : "en"));
}
export function consentPath(id: string) {
  return "/consent?request=" + encodeURIComponent(id);
}
export function pendingRequest(session: {
  secure?: { oauthPending?: { id: string; expires: number } | null };
}) {
  const pending = session.secure?.oauthPending;
  return pending && pending.expires > Date.now() ? pending : undefined;
}
export function oauthEndpoint(
  method: "GET" | "POST",
  cors: boolean,
  handle: (event: RequestEvent) => unknown,
) {
  return defineHandler(async (event) => {
    const headers = event.res.headers;
    headers.set("cache-control", "no-store");
    headers.set("referrer-policy", "no-referrer");
    if (cors) {
      headers.set("access-control-allow-origin", "*");
      headers.set("access-control-allow-methods", method + ", OPTIONS");
      headers.set(
        "access-control-allow-headers",
        "Authorization, Content-Type, MCP-Protocol-Version",
      );
      if (event.req.method === "OPTIONS") return new Response(null, { status: 204 });
    }
    if (event.req.method !== method)
      return new Response(null, { status: 405, headers: { Allow: method } });
    try {
      return await handle(event);
    } catch (e) {
      if (e instanceof InvalidOAuthScope) return new OAuthError("invalid_scope").response();
      if (e instanceof OAuthError) return e.response();
      throw e;
    }
  });
}
export async function bodyText(event: RequestEvent, media: string) {
  if (event.req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== media)
    throw new OAuthError("invalid_request", 415);
  const reader = event.req.body?.getReader();
  if (!reader) throw new OAuthError("invalid_request");
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 65536) {
      await reader.cancel();
      throw new OAuthError("invalid_request", 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}
export async function form(event: RequestEvent) {
  return parameters(
    new URLSearchParams(await bodyText(event, "application/x-www-form-urlencoded")),
  );
}
export async function clientAuthentication(
  event: RequestEvent,
  input: Record<string, string | undefined>,
  appSecret: string,
) {
  let id = input.client_id;
  let secret = input.client_secret;
  const header = event.req.headers.get("authorization");
  let method: "none" | "client_secret_basic" | "client_secret_post" =
    secret === undefined ? "none" : "client_secret_post";
  if (header !== null) {
    const encoded = /^Basic ([A-Za-z0-9+/]+=*)$/i.exec(header)?.[1];
    if (!encoded || secret !== undefined) throw new OAuthError("invalid_client", 401);
    const match = /^([^:]*):(.*)$/.exec(Buffer.from(encoded, "base64").toString());
    if (!match) throw new OAuthError("invalid_client", 401);
    try {
      const decode = (s: string) => decodeURIComponent(s.replaceAll("+", " "));
      const basicId = decode(match[1]!);
      if (id !== undefined && basicId !== id) throw new Error();
      id = basicId;
      secret = decode(match[2]!);
    } catch {
      throw new OAuthError("invalid_client", 401);
    }
    method = "client_secret_basic";
  }
  if (
    !id ||
    !z.uuid().safeParse(id).success ||
    !(await authenticateOAuthClient(database(), appSecret, id, method, secret))
  )
    throw new OAuthError("invalid_client", 401);
  return id;
}
