import { createError, parseCookies, useRuntimeConfig, type RequestEvent } from "nuxt/server";

export function hasSessionCookie(event: RequestEvent) {
  const cookies = parseCookies(event);
  const configured = useRuntimeConfig().session.name;
  return (
    Object.hasOwn(cookies, USER_SESSION_COOKIE_NAME) ||
    (configured !== undefined && Object.hasOwn(cookies, configured))
  );
}

export async function requireUser(event: RequestEvent) {
  const { user } = await getUserSession(event);
  if (!user?.id) throw createError({ status: 401, message: "Unauthorized" });
  return user.id;
}
