import { resolveTimeZone } from "@startodel/core";
import { timeZoneCookie } from "../../shared/time-zone";

export default defineNuxtPlugin(() => {
  const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!detected) return;
  const cookie = useCookie(timeZoneCookie, { sameSite: "lax", maxAge: 31536000, path: "/" });
  const zone = resolveTimeZone(detected);
  if (cookie.value !== zone) cookie.value = zone;
});
