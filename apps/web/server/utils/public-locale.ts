import { createError, getQuery, type RequestEvent } from "nuxt/server";

/** `locale` selects the public URL language. Omitted means the Track's Primary Language. */
export function publicUrlLocale(event: RequestEvent): "en" | "ru" | undefined {
  const value = getQuery(event).locale;
  if (value === undefined) return undefined;
  if (value === "en" || value === "ru") return value;
  throw createError({ status: 400, message: "Invalid locale" });
}
