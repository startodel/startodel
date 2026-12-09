import type { RequestEvent } from "nuxt/server";
import { clientIp } from "./client-ip";

export function requestVisitor(event: RequestEvent) {
  const userAgent = event.req.headers.get("user-agent")?.trim();
  if (
    !userAgent ||
    /bot|crawler|spider|preview|headless|facebookexternalhit|lighthouse/i.test(userAgent)
  )
    return;
  return { ip: clientIp(event), userAgent, host: event.url.host };
}
