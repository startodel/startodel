import { hkdfSync } from "node:crypto";
import { env } from "node:process";
import { mcpCapabilities, scopeIncludes, type McpScope } from "@startodel/core";
import { platformOwnerIds } from "./oauth-issuance";
import { boardAlerts, database, diagnosticRecorder, frictionReporter } from "./pool";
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

export { isTrackResetBusy } from "@startodel/db";

export function signIn(
  identity: GitHubIdentity | GoogleIdentity,
  linkOwner?: string,
  visitor?: VisitorInput,
) {
  return "sub" in identity
    ? signInWithGoogle(database(), identity, linkOwner, visitor)
    : signInWithGitHub(database(), identity, linkOwner, visitor);
}

// Keep the initial draw private too: if a learner could reproduce that
// draw, observing a retry would disclose the correct sequence.
function orderSeed(userId: string, secret: string) {
  return (exerciseId: string) => {
    // Match the Practice Quiz fixture mode; real account and Exercise ids
    // are random even for seeded screenshots. Never override production.
    if (env.NODE_ENV === "test" && env.SCREENSHOT_SEED !== undefined) return env.SCREENSHOT_SEED;
    if (!secret) throw new Error("NUXT_APP_SECRET is required");
    // The application secret is the only key material. Learner and
    // Exercise UUIDs are public context, identical for Session and MCP.
    const context = userId + "/" + exerciseId;
    return Buffer.from(hkdfSync("sha256", secret, "exercise-order/v1", context, 32)).toString(
      "hex",
    );
  };
}

export async function userData(event: RequestEvent) {
  const userId = await requireUser(event);
  if (getRequestURL(event).search)
    throw createError({ status: 400, message: "Unexpected query parameters" });
  const secret = useRuntimeConfig().appSecret;
  return forUser(database(), userId, learnerTimeZone(event), orderSeed(userId, secret), secret);
}

// Bind both the wake-up key and all later reads to the Board authorized here.
export async function boardEvents(event: RequestEvent, id: string) {
  const { boards } = await userData(event);
  const revision = () => boards.revision(id);
  if (!(await revision())) return;
  const alerts = boardAlerts();
  return {
    revision,
    subscribe: (wake: () => void, close: () => void) => alerts.subscribe(id, { wake, close }),
  };
}

export async function mcpData(plaintext: string, issuer: string) {
  const db = database();
  const config = useRuntimeConfig();
  const ownerIds = platformOwnerIds();
  function bind(userId: string, credential: McpCredential, scope: McpScope) {
    const operator = ownerIds.includes(userId);
    const capabilities =
      scope === "mcp"
        ? undefined
        : mcpCapabilities.filter(
            (name) => (name !== "platform" || operator) && scopeIncludes(scope, name),
          );
    if (capabilities?.length === 0) return null;
    const host = new URL(issuer).host.replace(/^www\./, "");
    const reportFriction = frictionReporter(userId);
    // Keep the full Session service out of the Tool context.
    const { boards, ...account } = forUser(
      db,
      userId,
      undefined,
      orderSeed(userId, config.appSecret),
      config.appSecret,
    );
    return {
      data: {
        ...account,
        userId,
        boards: boards.forCredential(credential),
        boardReviews: boards.reviewsForCredential(credential),
        ...(reportFriction && { reportFriction }),
      },
      credential,
      capabilities,
      record: diagnosticRecorder(userId),
      platform:
        operator && scopeIncludes(scope, "platform")
          ? platformStats(db, { ownerIds, siteHosts: [host, "www." + host] })
          : undefined,
    };
  }
  if (!plaintext.startsWith("sto_")) {
    const access = await verifyAccess(config.appSecret, issuer, plaintext);
    if (!access) return null;
    const owner = await resolveOAuthAccess(db, access);
    return owner ? bind(owner, { kind: "oauth", id: access.grantId }, access.scope) : null;
  }
  const token = await resolveMcpToken(db, plaintext);
  return token ? bind(token.userId, { kind: "token", id: token.id }, "mcp") : null;
}
