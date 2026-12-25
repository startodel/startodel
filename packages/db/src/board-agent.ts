import { and, eq, isNull } from "drizzle-orm";
import { boardVisibleContent, type BoardDocument } from "@startodel/core";
import type { Connection, McpCredential } from "./index.ts";
import { exchangedConnection, grantAllows } from "./oauth.ts";
import { mcpTokens, oauthConnections } from "./schema.ts";

// Hold the active credential through commit so revocation and even receipt
// replays serialize. Authentication already checked the Bearer on this POST.
export async function lockCredential(tx: Connection, userId: string, credential: McpCredential) {
  const token = credential.kind === "token";
  const table = token ? mcpTokens : oauthConnections;
  const active = and(
    eq(table.userId, userId),
    eq(table.id, credential.id),
    token ? isNull(mcpTokens.revokedAt) : and(exchangedConnection, grantAllows("boards")),
  );
  const [row] = await tx.select({ id: table.id }).from(table).where(active).for("share");
  return row;
}

function explanation(content: BoardDocument["nodes"][number]["content"]) {
  return { ...boardVisibleContent(content), evidence: { kind: content.evidence.kind } };
}

export function agentDocument({ v, nodes, edges, focusSteps }: BoardDocument) {
  return {
    v,
    nodes: nodes.map(({ id, kind, size, position: { x, y, manual }, content }) => ({
      id,
      kind,
      position: { x, y, manual },
      ...(size && { size: { width: size.width, height: size.height } }),
      content: explanation(content),
    })),
    edges: edges.map(({ id, kind, from, to, content }) => ({
      id,
      kind,
      from,
      to,
      content: explanation(content),
    })),
    focusSteps: focusSteps.map(({ id, label, targetId }) => ({ id, label, targetId })),
  };
}
