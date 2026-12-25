import { requestVisitor } from "./visitor";
import { clientIp } from "./client-ip";
import { signInReturnTo } from "../../shared/return-to";
import { publicOAuthCallback } from "../../shared/oauth-callback";
import { defineHandler, createError, readBody, type RequestEvent } from "nuxt/server";
import { allowAuthRequest, issueEmailChallenge, verifyEmailChallenge } from "@startodel/db";
import { z } from "zod";
import { consentPath, pendingRequest } from "./oauth-http";
import { database } from "./pool";
import { mailTransportMode } from "./mail-transport";
import { sendChallenge } from "./mail";
import { requireUser } from "../utils/require-user";

const requestInput = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  locale: z.enum(["en", "ru"]),
  returnTo: z.unknown().optional(),
});
const codeInput = z.strictObject({ id: z.uuid(), code: z.string().regex(/^\d{6}$/) });
const tokenInput = z.strictObject({ id: z.uuid(), token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/) });

function fail(status: number, reason: string, remaining?: number): never {
  throw createError({ status, message: "Email authentication", data: { reason, remaining } });
}

async function protection(event: RequestEvent, action: "request" | "verify") {
  if (mailTransportMode() === "unavailable") fail(503, "unavailable");
  const secret = useRuntimeConfig().appSecret;
  if (!secret) throw new Error("NUXT_APP_SECRET is required");
  const ip = clientIp(event);
  if (!(await allowAuthRequest(database(), secret, ip, action))) fail(429, "limited");
  // JSON prevents a third-party HTML form from submitting credentials or changing an address.
  if (event.req.headers.get("content-type")?.split(";")[0] !== "application/json")
    fail(415, "invalid");
  return secret;
}

export function requestEmail(change: boolean) {
  return defineHandler(async (event) => {
    const owner = change ? await requireUser(event) : null;
    const secret = await protection(event, "request");
    const input = requestInput.safeParse(await readBody(event));
    if (!input.success) fail(400, "invalid");
    const { email, locale } = input.data;
    const challenge = await issueEmailChallenge(
      database(),
      secret,
      email,
      owner,
      signInReturnTo(input.data.returnTo),
    );
    if (!challenge) fail(429, "limited");
    try {
      // Use the configured public origin for every deliverable email.
      const callback = publicOAuthCallback(useRuntimeConfig().oauth);
      if (!callback && mailTransportMode() === "smtp") throw new Error("Missing public origin");
      const link =
        challenge.token &&
        new URL(
          (locale === "ru" ? "/ru" : "") + "/signin/link#" + challenge.id + "." + challenge.token,
          callback || event.req.url,
        ).href;
      await sendChallenge(email, challenge.code, locale, link);
    } catch {
      console.error("Email Challenge delivery failed");
      fail(503, "delivery");
    }
    return { id: challenge.id };
  });
}

export function verifyEmail(change: boolean) {
  return defineHandler(async (event) => {
    const owner = change ? await requireUser(event) : null;
    const secret = await protection(event, "verify");
    const input = (change ? codeInput : z.union([codeInput, tokenInput])).safeParse(
      await readBody(event),
    );
    if (!input.success) fail(400, "invalid");
    const result = await verifyEmailChallenge(
      database(),
      secret,
      input.data.id,
      input.data,
      owner,
      requestVisitor(event),
    );
    if (result.status === "wrong") fail(400, "wrong", result.remaining);
    if (result.status !== "ok") fail(result.status === "conflict" ? 409 : 400, result.status);
    if (!owner) {
      const session = await getUserSession(event);
      const pending = !session.user ? pendingRequest(session) : undefined;
      await replaceUserSession(event, { user: result.user, secure: { oauthPending: pending } });
      if (pending) return { ok: true, consent: consentPath(pending.id) };
      return { ok: true, returnTo: signInReturnTo(result.returnTo) };
    }
    return { ok: true };
  });
}
