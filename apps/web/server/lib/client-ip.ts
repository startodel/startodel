import { getRequestIP, type RequestEvent } from "nuxt/server";

export function clientIp(event: RequestEvent) {
  return (
    getRequestIP(event, { xForwardedFor: process.env.TRUST_PROXY_IP !== "false" }) || "unknown"
  );
}
