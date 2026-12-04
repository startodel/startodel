import { database } from "./pool";
import {
  forUser,
  resolveOAuthAccess,
  resolveMcpToken,
  signInWithGitHub,
  signInWithGoogle,
  type GoogleIdentity,
  type GitHubIdentity,
} from "@startodel/db";
import { createError, getRequestURL, type RequestEvent } from "nuxt/server";
import { verifyAccess } from "./oauth-jwt";
import { requireUser } from "../utils/require-user";
import { learnerTimeZone } from "./time-zone";

export function signIn(identity: GitHubIdentity | GoogleIdentity, linkOwner?: string) {
  return "sub" in identity
    ? signInWithGoogle(database(), identity, linkOwner)
    : signInWithGitHub(database(), identity, linkOwner);
}

export async function userData(event: RequestEvent) {
  const userId = await requireUser(event);
  if (getRequestURL(event).search)
    throw createError({ status: 400, message: "Unexpected query parameters" });
  return forUser(database(), userId, learnerTimeZone(event));
}

export async function mcpData(plaintext: string, issuer: string) {
  const db = database();
  if (!plaintext.startsWith("sto_")) {
    const access = await verifyAccess(useRuntimeConfig().appSecret, issuer, plaintext);
    if (!access) return null;
    const owner = await resolveOAuthAccess(db, access);
    return owner
      ? { data: forUser(db, owner), credential: { kind: "oauth" as const, id: access.grantId } }
      : null;
  }
  const token = await resolveMcpToken(db, plaintext);
  return token
    ? { data: forUser(db, token.userId), credential: { kind: "token" as const, id: token.id } }
    : null;
}
