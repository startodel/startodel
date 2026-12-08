import { createError, getRequestIP, type RequestEvent } from "nuxt/server";
import { allowAuthRequest } from "@startodel/db";
import { database } from "./pool";
import { requireUser } from "../utils/require-user";

export async function limitInviteRedemption(event: RequestEvent) {
  const secret = useRuntimeConfig().appSecret;
  if (!secret) throw new Error("NUXT_APP_SECRET is required");
  const address =
    getRequestIP(event, { xForwardedFor: process.env.TRUST_PROXY_IP !== "false" }) || "unknown";
  const account = await requireUser(event);
  const db = database();
  if (
    !(await allowAuthRequest(db, secret, account, "invite-account")) ||
    !(await allowAuthRequest(db, secret, address, "invite-address"))
  )
    throw createError({ status: 429, message: "Too many attempts" });
}
