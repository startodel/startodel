import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema.ts";

export function createDatabase(url: string) {
  return drizzle({
    connection: { connectionString: url, connectionTimeoutMillis: 2000 },
    schema,
  });
}

export type Database = ReturnType<typeof createDatabase>;
export {
  signInWithGitHub,
  signInWithGoogle,
  type GoogleIdentity,
  SignInConflict,
  normalizeEmail,
  type GitHubIdentity,
} from "./sign-in.ts";
export { recordPageVisit, type VisitorInput } from "./traffic.ts";
export {
  frictionCategories,
  frictionEffects,
  mcpDiagnostics,
  type McpOutcome,
  type RecordMcpOutcome,
} from "./mcp-diagnostics.ts";
export { platformStats } from "./platform-stats.ts";
export { boardListener } from "./board-listener.ts";
export { codeExperimentsWritable } from "./code-experiments.ts";
export { boardDetailsWritable, boardVisualsWritable } from "./board-details.ts";
export { forUser } from "./for-user.ts";
export { isTrackResetBusy, trackResetBusy } from "./track-reset.ts";
export type { McpCredential } from "./mcp-activity.ts";
export { resolveMcpToken } from "./mcp-tokens.ts";

// Both the pool and an open transaction implement this query interface.
export type Connection = Omit<Database, "$client">;
export type { PublicLinkResource } from "./public-links.ts";
export { publicReader } from "./public.ts";

export {
  allowAuthRequest,
  allowAuthRequest as allowEmailRequest,
  issueEmailChallenge,
  verifyEmailChallenge,
} from "./email-challenge.ts";
export {
  type AccessGrant,
  type OAuthIssuance,
  InvalidOAuthScope,
  authenticateOAuthClient,
  beginAuthorization,
  exchangeOAuthCode,
  oauthClient,
  refreshOAuthGrant,
  registerOAuthClient,
  revokeOAuthAccess,
  revokeOAuthRefresh,
  resolveOAuthAccess,
} from "./oauth.ts";
export { publicOverlayActivity } from "./public-overlay.ts";
