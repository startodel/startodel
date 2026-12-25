import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Database } from "@startodel/db";
import { expect } from "vite-plus/test";
import { startBuiltServer } from "./built-server";

const report = "get_mcp_diagnostics";
const feedback = "report_friction";
const obstacle = {
  tool: "read_guide",
  category: "guide_too_broad",
  effect: "blocked",
  section: "boards",
};
const canary = "private-canary";
type Fixtures = {
  ownerToken: string;
  ownerOAuth: string;
  regularToken: string;
  readerOAuth: string;
  regular: string;
  reader: string;
};

export async function checkMcpDiagnostics(
  db: Database,
  env: NodeJS.ProcessEnv,
  origin: string,
  f: Fixtures,
) {
  const clients: Client[] = [];
  async function connect(base: string, token: string, revision: "2025-11-25" | "2026-07-28") {
    const client = new Client(
      { name: canary, version: "1" },
      {
        supportedProtocolVersions: [revision],
        versionNegotiation: { mode: revision === "2025-11-25" ? "legacy" : { pin: revision } },
      },
    );
    clients.push(client);
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/mcp", base), {
        requestInit: { headers: { authorization: "Bearer " + token } },
      }),
    );
    expect(client.getNegotiatedProtocolVersion()).toBe(revision);
    return client;
  }
  const invoke = (client: Client, name: string, args: object = {}) =>
    client.callTool({ name, arguments: { ...args } });
  const rows = async () =>
    (await db.$client.query("select * from mcp_outcomes order by day, tool, outcome, user_id"))
      .rows;
  const feedbackRows = async () =>
    (await db.$client.query("select * from mcp_friction order by tool, user_id")).rows;
  const quotas = async () =>
    (await db.$client.query("select * from mcp_friction_limits order by user_id")).rows;
  const servers: Awaited<ReturnType<typeof startBuiltServer>>[] = [];
  try {
    const baseline = await connect(origin, f.regularToken, "2025-11-25");
    const disabledOwner = await connect(origin, f.ownerToken, "2026-07-28");
    await expect(invoke(disabledOwner, report)).rejects.toThrow(/not found/);
    await expect(invoke(baseline, feedback, obstacle)).rejects.toThrow(/not found/);
    await invoke(baseline, "get_profile");
    expect(await rows()).toEqual([]);
    await db.$client.query(
      `insert into mcp_outcomes(user_id,day,tool,outcome,calls,duration_ms)
    values ($1,current_date-30,'get_profile','success',7,12),
           ($1,current_date-29,'get_profile','success',3,40)`,
      [f.regular],
    );
    const enabled = await startBuiltServer({ ...env, NUXT_MCP_DIAGNOSTICS: "enabled" });
    servers.push(enabled);
    await expect.poll(rows).toHaveLength(1);
    const denied = await fetch(enabled.origin + "/mcp", {
      method: "POST",
      headers: { authorization: "Bearer " + canary, "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "get_profile", arguments: {} },
      }),
    });
    expect(denied.status).toBe(401);
    const member = await connect(enabled.origin, f.regularToken, "2025-11-25");
    const reader = await connect(enabled.origin, f.readerOAuth, "2026-07-28");
    const owner = await connect(enabled.origin, f.ownerOAuth, "2026-07-28");
    const operator = await connect(enabled.origin, f.ownerToken, "2025-11-25");
    expect(member.getServerVersion()?.version).not.toBe(baseline.getServerVersion()?.version);
    const enabledTools = (await member.listTools()).tools;
    expect(enabledTools.filter((t) => t.name !== feedback)).toEqual(
      (await baseline.listTools()).tools,
    );
    expect(enabledTools.find((t) => t.name === feedback)?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    expect(owner.getServerVersion()?.version).not.toBe(disabledOwner.getServerVersion()?.version);
    expect(
      (await owner.listTools()).tools.find((t) => t.name === report)?.annotations?.readOnlyHint,
    ).toBe(true);
    for (const client of [member, reader]) {
      await expect(invoke(client, report)).rejects.toThrow(/not found/);
      await expect(invoke(client, canary)).rejects.toThrow(/not found/);
      const profile = await invoke(client, "get_profile");
      expect(profile.isError).toBeFalsy();
      expect(profile.structuredContent).toMatchObject({
        login: client === member ? "member" : "reader",
      });
      expect((await invoke(client, "get_profile", { extra: canary })).isError).toBe(true);
      expect((await invoke(client, "get_track", { slug: canary })).isError).toBe(true);
      expect((await invoke(client, "read_guide", { name: canary })).isError).toBe(true);
    }
    await expect.poll(rows).toHaveLength(9);
    const raw = await rows();
    const expected = [
      ["get_profile", "invalid_input"],
      ["get_profile", "success"],
      ["get_track", "not_found"],
      ["read_guide", "tool_error"],
    ];
    for (const id of [f.regular, f.reader]) {
      expect(raw.slice(1).filter((r) => r.user_id === id)).toEqual(
        expected.map(([tool, outcome]) => ({
          user_id: id,
          day: expect.any(Date),
          tool,
          outcome,
          calls: 1,
          duration_ms: expect.stringMatching(/^\d+$/),
        })),
      );
    }
    expect(JSON.stringify(raw)).not.toContain(canary);
    expect((await invoke(owner, report)).structuredContent).toEqual({
      items: expected.map(([tool, outcome]) => ({
        tool,
        outcome,
        calls: 2,
        durationMs: expect.any(Number),
      })),
    });
    expect((await invoke(operator, report, { daysAgo: 29 })).structuredContent).toEqual({
      items: [{ tool: "get_profile", outcome: "success", calls: 3, durationMs: 40 }],
    });
    expect((await invoke(owner, report, { daysAgo: 30 })).isError).toBe(true);
    expect((await invoke(owner, report, { userId: f.reader })).isError).toBe(true);
    for (const bad of [
      { tool: canary },
      { tool: "constructor" },
      { tool: feedback },
      { tool: report },
      { tool: "get_platform_overview" },
      { section: canary },
      { section: "operator" },
      { category: canary },
      { effect: canary },
      { userId: f.reader },
      { text: canary },
    ]) {
      expect((await invoke(member, feedback, { ...obstacle, ...bad })).isError).toBe(true);
    }
    expect(await feedbackRows()).toEqual([]);
    expect(await quotas()).toEqual([]);
    const lock = await db.$client.connect();
    try {
      await lock.query("begin");
      await lock.query("lock table mcp_friction, mcp_outcomes in access exclusive mode");
      expect(await invoke(member, feedback, obstacle)).toMatchObject({
        isError: true,
        structuredContent: { error: expect.stringContaining("Could not confirm") },
      });
      expect(
        (await invoke(member, "update_profile", { preferredLanguage: "en" })).isError,
      ).toBeFalsy();
      expect((await invoke(member, "get_profile")).structuredContent).toMatchObject({
        preferredLanguage: "en",
      });
      await lock.query("select pg_sleep(0.4)");
    } finally {
      await lock.query("rollback");
      lock.release();
    }
    expect(await feedbackRows()).toEqual([]);
    expect(await quotas()).toEqual([]);
    for (const client of [member, member, reader]) {
      const response = await invoke(client, feedback, obstacle);
      expect(response.isError).toBeFalsy();
      expect(response.structuredContent).toEqual({ saved: true });
    }
    const stored = await feedbackRows();
    expect(stored).toHaveLength(2);
    for (const [id, count] of [
      [f.regular, 2],
      [f.reader, 1],
    ] as const) {
      expect(stored).toContainEqual({
        ...obstacle,
        user_id: id,
        day: expect.any(Date),
        reports: count,
      });
      expect(await quotas()).toContainEqual({
        user_id: id,
        hour_utc: expect.any(Date),
        used: count,
      });
    }
    const totals = { kind: "friction" };
    await expect(invoke(reader, report, totals)).rejects.toThrow(/not found/);
    expect((await invoke(owner, report, { ...totals, userId: f.reader })).isError).toBe(true);
    expect((await invoke(owner, report, { ...totals, daysAgo: 30 })).isError).toBe(true);
    for (const client of [owner, operator])
      expect((await invoke(client, report, totals)).structuredContent).toEqual({
        items: [{ ...obstacle, reports: 3 }],
      });
    // A Platform Owner acting as a learner shares one quota across credentials.
    const term = { tool: "check_track", category: "literal_term_match", effect: "retried_2_to_3" };
    for (let i = 0; i < 10; i++)
      expect((await invoke(i % 2 ? owner : operator, feedback, term)).structuredContent).toEqual({
        saved: true,
      });
    expect(await invoke(owner, feedback, term)).toMatchObject({
      isError: true,
      structuredContent: { error: expect.stringContaining("limit reached") },
    });
    expect((await invoke(operator, report, totals)).structuredContent).toEqual({
      items: [
        { ...term, section: null, reports: 10 },
        { ...obstacle, reports: 3 },
      ],
    });
    expect(JSON.stringify([await feedbackRows(), await quotas()])).not.toContain(canary);
    expect(await rows()).toEqual(raw);
    await invoke(member, "get_profile");
    await expect
      .poll(async () =>
        (await rows()).find(
          (r) => r.user_id === f.regular && r.outcome === "success" && r.calls === 2,
        ),
      )
      .toBeDefined();
    const retained = await rows();
    await db.$client.query(
      `insert into mcp_outcomes(user_id,day,tool,outcome,calls,duration_ms)
      values ($1,current_date-31,'get_profile','success',7,12)`,
      [f.reader],
    );
    const retainedFeedback = await feedbackRows();
    await db.$client.query(
      `insert into mcp_friction(user_id,day,tool,category,effect,reports)
         values ($1,current_date-30,'get_track','missing_projection','blocked',1)`,
      [f.reader],
    );
    const drain = await startBuiltServer({ ...env, NUXT_MCP_DIAGNOSTICS: "drain" });
    servers.push(drain);
    await expect.poll(rows).toEqual(retained);
    const retiring = await connect(drain.origin, f.ownerToken, "2025-11-25");
    await expect(invoke(retiring, report)).rejects.toThrow(/not found/);
    await expect(invoke(retiring, feedback, obstacle)).rejects.toThrow(/not found/);
    await expect.poll(feedbackRows).toEqual(retainedFeedback);
    expect(retiring.getServerVersion()).toEqual(disabledOwner.getServerVersion());
    expect((await invoke(retiring, "get_profile")).isError).toBeFalsy();
    expect(await rows()).toEqual(retained);
  } finally {
    await Promise.all(clients.map((client) => client.close()));
    await Promise.all(servers.map((app) => app.close()));
  }
}
