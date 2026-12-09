import { database } from "./pool";
import {
  forUser,
  platformStats,
  resolveOAuthAccess,
  resolveMcpToken,
  signInWithGitHub,
  signInWithGoogle,
  type McpCredential,
  type VisitorInput,
  type GoogleIdentity,
  type GitHubIdentity,
} from "@startodel/db";
import { createError, getRequestURL, type RequestEvent } from "nuxt/server";
import { verifyAccess } from "./oauth-jwt";
import { requireUser } from "../utils/require-user";
import { learnerTimeZone } from "./time-zone";

export function signIn(
  identity: GitHubIdentity | GoogleIdentity,
  linkOwner?: string,
  visitor?: VisitorInput,
) {
  return "sub" in identity
    ? signInWithGoogle(database(), identity, linkOwner, visitor)
    : signInWithGitHub(database(), identity, linkOwner, visitor);
}

export async function userData(event: RequestEvent) {
  const userId = await requireUser(event);
  if (getRequestURL(event).search)
    throw createError({ status: 400, message: "Unexpected query parameters" });
  return forUser(database(), userId, learnerTimeZone(event));
}

export async function mcpData(plaintext: string, issuer: string) {
  const db = database();
  const config = useRuntimeConfig();
  function bind(userId: string, credential: McpCredential) {
    const ids = config.platformOwnerIds;
    const isPlatformOwner =
      typeof ids === "string" && ids.split(",").some((id) => id.trim().toLowerCase() === userId);
    return {
      data: forUser(db, userId),
      credential,
      platform: isPlatformOwner ? platformStats(db) : undefined,
    };
  }
  if (!plaintext.startsWith("sto_")) {
    const access = await verifyAccess(config.appSecret, issuer, plaintext);
    if (!access) return null;
    const owner = await resolveOAuthAccess(db, access);
    return owner ? bind(owner, { kind: "oauth", id: access.grantId }) : null;
  }
  const token = await resolveMcpToken(db, plaintext);
  return token ? bind(token.userId, { kind: "token", id: token.id }) : null;
}
