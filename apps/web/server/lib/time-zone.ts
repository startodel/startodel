import { resolveTimeZone } from "@startodel/core";
import { getRequestHeader, parseCookies, type RequestEvent } from "nuxt/server";
import { timeZoneCookie } from "../../shared/time-zone";

/** The learner's IANA time zone from the request header or cookie, else UTC. */
export function learnerTimeZone(event: RequestEvent) {
  const header = getRequestHeader(event, "x-time-zone");
  return resolveTimeZone(header || parseCookies(event)[timeZoneCookie]);
}
