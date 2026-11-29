import { and, isNull, or, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId } from "./owned.ts";
import { agentClientLimits, mcpTokens, oauthConnections } from "./schema.ts";

export type McpCredential = { kind: "token" | "oauth"; id: string };
export type AgentClient = { name: string; version: string };

function displayText(value: string, limit: number) {
  const text = value.replace(/[\p{Cc}\p{Bidi_Control}]/gu, " ").trim();
  return Array.from(text).slice(0, limit).join("").trimEnd() || null;
}

export function recordMcpActivity(
  db: Connection,
  userId: string,
  credential: McpCredential,
  client?: AgentClient,
) {
  const table = credential.kind === "token" ? mcpTokens : oauthConnections;
  const activeAt =
    credential.kind === "token" ? mcpTokens.lastUsedAt : oauthConnections.lastActiveAt;
  const due = sql`(${activeAt} is null or ${activeAt} <= now() - interval '1 minute')`;
  const timestamp = sql`case when ${due} then clock_timestamp() else ${activeAt} end`;
  const identity = client && {
    clientName: displayText(client.name, agentClientLimits.name),
    clientVersion: displayText(client.version, agentClientLimits.version),
  };
  const changed =
    identity &&
    sql`(${table.clientName} is distinct from ${identity.clientName}
    or ${table.clientVersion} is distinct from ${identity.clientVersion})`;
  const update =
    credential.kind === "token"
      ? db.update(mcpTokens).set({ ...identity, lastUsedAt: timestamp })
      : db.update(oauthConnections).set({
          ...identity,
          lastActiveAt: timestamp,
          lastUsedAt: sql`greatest(${oauthConnections.lastUsedAt}, ${timestamp})`,
        });
  return update.where(
    and(ownedId(table, userId, credential.id), isNull(table.revokedAt), or(due, changed)),
  );
}
