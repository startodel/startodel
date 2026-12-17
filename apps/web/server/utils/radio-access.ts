import { createError, useRuntimeConfig, type RequestEvent } from "nuxt/server";
import { requireUser } from "./require-user";

export async function radioDirectory(event: RequestEvent) {
  event.res.headers.set("cache-control", "private, no-store");
  event.res.headers.append("vary", "Cookie");
  const config = useRuntimeConfig();
  if (String(config.public.learningRadio) !== "true")
    throw createError({ status: 404, message: "Not Found" });
  await requireUser(event);
  return config.learningRadioDir;
}
