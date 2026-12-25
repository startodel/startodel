import { expect, test } from "vite-plus/test";
import {
  isMcpScope,
  mcpCapabilities,
  mcpScopes,
  parseMcpScope,
  registeredScopeAllows,
  scopeIncludes,
} from "@startodel/core";

test("only exact stored scope and distinct registered subsets select MCP operations", () => {
  expect(mcpCapabilities).toEqual(["learner", "author", "boards", "platform"]);
  expect(new Set(mcpScopes).size).toBe(16);
  for (const stored of mcpScopes) {
    expect(isMcpScope(stored)).toBe(true);
    expect(parseMcpScope(stored)).toBe(stored);
    const reversed = stored.split(" ").reverse().join(" ");
    expect(parseMcpScope(reversed)).toBe(stored);
    expect(isMcpScope(reversed)).toBe(reversed === stored);
    for (const requested of mcpScopes)
      expect(registeredScopeAllows(stored, requested)).toBe(
        requested.split(" ").every((token) => stored.split(" ").includes(token)),
      );
  }
  for (const value of [
    "",
    " ",
    "*",
    "mcp:",
    "mcp:admin",
    "mcp:Author",
    "mcp mcp",
    "mcp mcp:learner",
    "mcp:boards mcp:boards",
    "mcp:author  mcp:boards",
    "mcp:author\tmcp:boards",
    " mcp:author",
    "mcp:learner\n",
    "mcp:boards\u00a0mcp:platform",
  ]) {
    expect(isMcpScope(value)).toBe(false);
    expect(parseMcpScope(value)).toBeUndefined();
    expect(scopeIncludes(value, "boards")).toBe(false);
  }
  for (const value of [[], null, {}, undefined, 0]) expect(isMcpScope(value)).toBe(false);
});
