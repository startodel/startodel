import type { McpTokenRow } from "../ui-types/mcp";
import type { AgentConnection } from "../ui-types/connect-agent";

interface ListedConnection {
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
