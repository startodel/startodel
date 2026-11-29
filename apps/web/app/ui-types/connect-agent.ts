export type AgentClient = "chatgpt" | "claude" | "grok" | "other";

/** One agent that has already reached Startodel, listed while another is connected. */
export interface ConnectedAgent {
  id: string;
  via: "oauth" | "token";
  /** Name the client reported in MCP initialize. Empty when it reported none. */
  clientName: string | null;
  clientVersion: string | null;
  lastActiveAt: string | null;
  /** The OAuth app name or the MCP Token name. */
  label: string | null;
  host?: string;
  createdAt?: string;
}
