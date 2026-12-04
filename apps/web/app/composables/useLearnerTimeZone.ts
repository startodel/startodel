import { resolveTimeZone } from "@startodel/core";
import { timeZoneCookie } from "../../shared/time-zone";

/** The learner's IANA time zone: the browser zone, stored in a cookie for the server. */
export function useLearnerTimeZone() {
  const cookie = useCookie(timeZoneCookie, { sameSite: "lax", maxAge: 31536000, path: "/" });
  if (import.meta.client) {
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected) {
      const zone = resolveTimeZone(detected);
      if (cookie.value !== zone) cookie.value = zone;
    }
  }
  return computed(() => resolveTimeZone(cookie.value));
}

/**
 * Refetch after mount when the cookie now holds a zone the server had not seen.
 * Snapshot the request cookie before {@link useLearnerTimeZone} writes the browser zone.
 */
export function refreshWhenTimeZoneArrives(refresh: () => unknown) {
  const cookie = useCookie(timeZoneCookie, { sameSite: "lax", maxAge: 31536000, path: "/" });
  const ssrZone = resolveTimeZone(cookie.value);
  const timeZone = useLearnerTimeZone();
  onMounted(() => {
    if (timeZone.value !== ssrZone) void refresh();
  });
}
