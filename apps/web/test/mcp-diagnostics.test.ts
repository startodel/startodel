import type { RecordMcpOutcome } from "@startodel/db";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { expect, test } from "vite-plus/test";
import { z } from "zod";
import { toolProfile } from "../server/mcp/capabilities";
import { registerTools } from "../server/mcp/register";

async function exercise(mode: "off" | "on" | "failure") {
  const server = new McpServer({ name: "fixture", version: "1" });
  const calls: Parameters<RecordMcpOutcome>[] = [];
  const register = registerTools(
    server,
    toolProfile(undefined, false),
    undefined,
    mode === "off"
      ? undefined
      : (...fields) => {
          calls.push(fields);
          if (mode === "failure") {
            if (calls.length % 2) throw new Error("sink failure");
            return Promise.reject(new Error("async failure"));
          }
        },
  );
  let inputs = 0,
    executions = 0,
    outputs = 0;
  const input = z.strictObject({ text: z.string() }).superRefine(({ text }, ctx) => {
    inputs++;
    if (text === "bad") ctx.addIssue({ code: "custom", message: "secret-validation" });
    if (text === "throw") throw new Error("secret-throw");
  });
  register(
    "get_profile",
    "Observe validation",
    input,
    async ({ text }) => {
      executions++;
      if (text === "missing") return;
      if (text === "error") throw new RangeError("secret-error");
      if (text === "null") return null;
      return { text };
    },
    undefined,
    z.object({
      text: z.string().refine((text) => {
        outputs++;
        if (text === "exception") throw new Error("secret-output");
        return text !== "wrong";
      }),
    }),
  );
  const [left, right] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "secret-client", version: "1" });
  try {
    await server.connect(right);
    await client.connect(left);
    await client.listTools();
    expect(calls).toEqual([]);
    const invoke = (text: string) => client.callTool({ name: "get_profile", arguments: { text } });
    const cases = [
      ["bad", "invalid_input"],
      ["throw", "invalid_input"],
      ["missing", "not_found"],
      ["error", "tool_error"],
      ["null", "invalid_output"],
      ["wrong", "invalid_output"],
      ["exception", "invalid_output"],
      ["secret-success", "success"],
    ] as const;
    const results = [];
    for (const [text, outcome] of cases) {
      const result = await invoke(text);
      expect(!!result.isError, text).toBe(outcome !== "success");
      results.push(result);
      if (mode !== "off")
        expect(calls.at(-1)).toEqual(["get_profile", outcome, expect.any(Number)]);
    }
    expect(calls).toHaveLength(mode === "off" ? 0 : cases.length);
    expect(executions).toBe(6);
    expect(JSON.stringify(calls)).not.toContain("secret");
    const concurrent = await Promise.all([invoke("one"), invoke("bad"), invoke("two")]);
    expect(concurrent.map((r) => !!r.isError)).toEqual([false, true, false]);
    if (mode !== "off")
      expect(
        calls
          .slice(-3)
          .map((r) => r[1])
          .sort(),
      ).toEqual(["invalid_input", "success", "success"]);
    return { inputs, executions, outputs, results, concurrent };
  } finally {
    await client.close();
    await server.close();
  }
}

test("the SDK observes one terminal outcome per call without extra validation or changing results", async () => {
  const baseline = await exercise("off");
  expect(await exercise("on")).toEqual(baseline);
  expect(await exercise("failure")).toEqual(baseline);
});
