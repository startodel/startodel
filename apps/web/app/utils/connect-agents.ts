import type { ConnectedAgent } from "../ui-types/connect-agent";

interface ListedConnection {
  id: string;
  name: string | null;
  host: string;
  createdAt: string;
  lastActiveAt: string | null;
  clientName: string | null;
  clientVersion: string | null;
}

interface ListedToken {
  id: string;
  name: string;
  clientName: string | null;
  clientVersion: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** OAuth Connections, then MCP Tokens that have already called the server. */
export function connectedAgents(
  connections: readonly ListedConnection[],
  tokens: readonly ListedToken[],
): ConnectedAgent[] {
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
  const used = tokens
    .filter((token) => !token.revokedAt && token.lastUsedAt)
    .map((token) => ({
      id: token.id,
      via: "token" as const,
      clientName: token.clientName,
      clientVersion: token.clientVersion,
      lastActiveAt: token.lastUsedAt,
      label: token.name,
    }));
  return [...apps, ...used];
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
