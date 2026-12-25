import type { McpScope } from "@startodel/core";
export type AgentClient = "chatgpt" | "claude" | "grok" | "other";

/** Current access to the Owner's learning data, including tokens awaiting their first use. */
export type AgentConnection = {
  id: string;
  clientName: string | null;
  clientVersion: string | null;
  createdAt: string;
  lastActiveAt: string | null;
} & (
  | {
      via: "oauth";
      scope?: McpScope;
      exchangedAt?: string | null;
      label: string | null;
      host: string;
    }
  | { via: "token"; label: string; prefix: string }
);
