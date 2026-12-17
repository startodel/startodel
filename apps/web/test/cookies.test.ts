import { expect, test } from "vite-plus/test";
import { cookie, cookieHeader, cookieValue, setCookies } from "./cookies";

function response(...headers: string[]) {
  const result = new Response();
  for (const header of headers) result.headers.append("Set-Cookie", header);
  return result;
}

test("finds the named cookie in either order and preserves its complete value", () => {
  const state = "nuxt-auth-state=abc==; Path=/; HttpOnly";
  const locale = "startodel_language=ru; Path=/";
  const extra = "provider-extra=x; Path=/";
  for (const headers of [
    [locale, extra, state],
    [state, extra, locale],
  ]) {
    const start = response(...headers);
    expect(cookie(start, "nuxt-auth-state")).toBe("nuxt-auth-state=abc==");
    expect(cookieValue(start, "nuxt-auth-state")).toBe("abc==");
    expect(setCookies(start).get("nuxt-auth-state")).toBe(state);
  }
});

test("reports a missing cookie by name, listing only the names that were set", () => {
  const start = response("startodel_language=ru; Path=/", "extra=private; HttpOnly");
  expect(cookieValue(start, "nuxt-auth-state")).toBeUndefined();
  expect(() => cookie(start, "nuxt-auth-state")).toThrow(
    /^Missing cookie nuxt-auth-state; cookies set: startodel_language, extra$/,
  );
});

test("joins the last cookie of each name with extras, without response attributes", () => {
  const start = response("a=old; Path=/", "b=; HttpOnly", "a=a=b; Path=/");
  expect(cookieHeader(start, "extra=c")).toBe("a=a=b; b=; extra=c");
  expect(cookieValue(start, "b")).toBe("");
  expect(cookieHeader(response())).toBe("");
});
