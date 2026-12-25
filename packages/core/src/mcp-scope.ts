/** The order is part of the stored grant and the MCP catalog contract. */
export const mcpCapabilities = Object.freeze(["learner", "author", "boards", "platform"] as const);
export type McpCapability = (typeof mcpCapabilities)[number];

// Every nonempty subsequence of the manifest, in order.
type OrderedScopes<T extends readonly string[]> = T extends readonly [
  infer Name extends string,
  ...infer Rest extends string[],
]
  ? `mcp:${Name}` | `mcp:${Name} ${OrderedScopes<Rest>}` | OrderedScopes<Rest>
  : never;
export type McpScope = "mcp" | OrderedScopes<typeof mcpCapabilities>;

function serialize(names: readonly McpCapability[]) {
  return names.map((name) => "mcp:" + name).join(" ") as McpScope;
}

const subsets: McpCapability[][] = [[]];
for (const name of mcpCapabilities) {
  subsets.push(...subsets.map((set) => [...set, name]));
}
export const mcpScopes: readonly McpScope[] = Object.freeze([
  "mcp",
  ...subsets.slice(1).map(serialize),
]);

/** Stored scope and signed claims must already be canonical. Never default a missing claim. */
export function isMcpScope(value: unknown): value is McpScope {
  return typeof value === "string" && mcpScopes.some((scope) => scope === value);
}

/** At registration and authorization only, accept a permutation of distinct scope tokens. */
export function parseMcpScope(value: string): McpScope | undefined {
  if (value === "mcp") return value;
  const tokens = value.split(" ");
  const names = mcpCapabilities.filter((name) => tokens.includes("mcp:" + name));
  if (names.length === tokens.length) return serialize(names);
}

export function scopeIncludes(scope: unknown, name: McpCapability) {
  if (!isMcpScope(scope)) return false;
  return scope === "mcp" || scope.split(" ").includes("mcp:" + name);
}

export function registeredScopeAllows(registered: McpScope, requested: McpScope) {
  if (registered === "mcp" || requested === "mcp") return registered === requested;
  return requested.split(" ").every((token) => registered.split(" ").includes(token));
}
