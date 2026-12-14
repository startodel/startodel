import { createHmac, timingSafeEqual } from "node:crypto";
import { isUuid } from "@startodel/core";
import { createError, useRuntimeConfig } from "nuxt/server";
import type { UserData } from "../mcp/register";

const lifetime = 10 * 60_000;

// A ticket pins one learner's exact snapshot. Only the Session preview issues
// the separate approval value, which never appears in a URL or a Tool response.
function sign(purpose: "preview" | "approve", value: string) {
  const secret = useRuntimeConfig().appSecret;
  if (!secret) throw new Error("NUXT_APP_SECRET is required");
  return createHmac("sha256", secret)
    .update("track-reset/v1/" + purpose + "/" + value)
    .digest("base64url");
}

function matches(input: string, expected: string) {
  return /^[\w-]{43}$/.test(input) && timingSafeEqual(Buffer.from(input), Buffer.from(expected));
}

export async function requestTrackReset(data: UserData, trackId: string, origin: string) {
  const plan = await data.previewTrackReset(trackId);
  if (!plan) return;
  const { impact, snapshot } = plan;
  if (impact.status !== "ready") return impact;
  const expires = Date.now() + lifetime;
  const payload = [impact.track.id, expires, snapshot].join(".");
  const ticket = payload + "." + sign("preview", payload);
  const locale = (await data.getProfile())?.preferredLanguage === "ru" ? "/ru" : "";
  return {
    ...impact,
    expiresAt: new Date(expires).toISOString(),
    confirmationUrl: new URL(locale + "/reset-track?request=" + ticket, origin).href,
  };
}

export function resetRequest(ticket: string, sessionId: string, approval?: string) {
  const [trackId, end, snapshot, signature, ...extra] = ticket.split(".");
  if (
    !trackId ||
    !isUuid(trackId) ||
    !end ||
    !/^\d{13}$/.test(end) ||
    !snapshot ||
    !signature ||
    extra.length ||
    Number(end) <= Date.now() ||
    !matches(signature, sign("preview", [trackId, end, snapshot].join(".")))
  )
    throw createError({ status: 404, message: "Not found" });
  if (!sessionId) throw createError({ status: 401, message: "Unauthorized" });
  const proof = sign("approve", sessionId + "/" + ticket);
  if (approval !== undefined && !matches(approval, proof))
    throw createError({ status: 403, message: "Forbidden" });
  return { trackId, expiresAt: Number(end), snapshot, proof };
}
