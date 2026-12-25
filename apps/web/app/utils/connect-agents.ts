import { isMcpScope, mcpCapabilities, scopeIncludes, type McpScope } from "@startodel/core";
import type { McpTokenRow } from "../ui-types/mcp";
import type { AgentConnection } from "../ui-types/connect-agent";

export function accessLabels(scope: McpScope | undefined) {
  // A pre-upgrade Settings response has no scope. Do not infer a badge.
  if (!isMcpScope(scope)) return [];
  return scope === "mcp"
    ? ["full" as const]
    : mcpCapabilities.filter((name) => scopeIncludes(scope, name));
}

export function readyAgent(agent: AgentConnection, firstTrack: boolean) {
  if (agent.via === "token") return !!agent.lastActiveAt;
  // A pre-0075 server listed OAuth approvals without either field. Preserve
  // that display only during the flag-off rollout. Never infer a scope.
  if (!Object.hasOwn(agent, "scope") && !Object.hasOwn(agent, "exchangedAt")) return true;
  return (
    isMcpScope(agent.scope) &&
    typeof agent.exchangedAt === "string" &&
    Number.isFinite(Date.parse(agent.exchangedAt)) &&
    (!firstTrack || scopeIncludes(agent.scope, "author"))
  );
}

export function needsLearnerAgent(data: {
  tracks: readonly { enrolled: boolean }[];
  hasConnectedAgent: boolean;
  hasLearnerAgent?: boolean;
}) {
  return (
    data.tracks.some((track) => track.enrolled) && !(data.hasLearnerAgent ?? data.hasConnectedAgent)
  );
}

interface ListedConnection {
  scope?: McpScope;
  exchangedAt?: string | null;
  id: string;
  name: string | null;
  host: string;
  createdAt: string;
  lastActiveAt: string | null;
  clientName: string | null;
  clientVersion: string | null;
}

/** List current access from newest to oldest, regardless of the connection method. */
export function activeConnections(
  connections: readonly ListedConnection[],
  tokens: readonly McpTokenRow[],
): AgentConnection[] {
  const apps = connections.map((app) => ({
    id: app.id,
    via: "oauth" as const,
    ...(Object.hasOwn(app, "scope") && { scope: app.scope }),
    ...(Object.hasOwn(app, "exchangedAt") && { exchangedAt: app.exchangedAt }),
    clientName: app.clientName,
    clientVersion: app.clientVersion,
    lastActiveAt: app.lastActiveAt,
    label: app.name,
    host: app.host,
    createdAt: app.createdAt,
  }));
  const activeTokens = tokens
    .filter((token) => !token.revokedAt)
    .map((token) => ({
      id: token.id,
      via: "token" as const,
      clientName: token.clientName,
      clientVersion: token.clientVersion,
      lastActiveAt: token.lastUsedAt,
      label: token.name,
      createdAt: token.createdAt,
      prefix: token.prefix,
    }));
  return [...apps, ...activeTokens].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id),
  );
}

/**
 * The empty dashboard opens Connect with this query. Settings opens the same page without it,
 * so adding another client keeps the Settings ending.
 */
export const firstTrackConnectTo = {
  path: "/settings/connect",
  query: { learn: "1" },
} as const;

export function isFirstTrackConnect(learn: unknown) {
  return learn === "1" || (Array.isArray(learn) && learn.includes("1"));
}

/**
 * Keep asking while no agent is connected, and while the learner is adding another.
 * A hidden tab and an in-flight token write wait.
 */
export function pollsForAnotherAgent(input: {
  connected: boolean;
  adding: boolean;
  busy: boolean;
  hidden: boolean;
}): boolean {
  if (input.busy || input.hidden) return false;
  return !input.connected || input.adding;
}
