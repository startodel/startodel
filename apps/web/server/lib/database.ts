import { isUuid } from "@startodel/core";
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
  const ownerIds =
    typeof config.platformOwnerIds === "string"
      ? config.platformOwnerIds
          .split(",")
          .map((id) => id.trim().toLowerCase())
          .filter(isUuid)
      : [];
  function bind(userId: string, credential: McpCredential) {
    const host = new URL(issuer).host.replace(/^www\./, "");
    return {
      data: { ...forUser(db, userId), userId },
      credential,
      platform: ownerIds.includes(userId)
        ? platformStats(db, { ownerIds, siteHosts: [host, "www." + host] })
        : undefined,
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
