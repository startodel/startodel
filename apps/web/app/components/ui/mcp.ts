/** An MCP Token as its Owner sees it. The secret is not part of it. */
export interface McpTokenRow {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}
