import type { RecordMcpOutcome } from "@startodel/db";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { expect, onTestFinished, test, vi } from "vite-plus/test";
import { authorDecision, AuthorPhase } from "../server/mcp/author-phases";
import { toolGroups, toolProfile, type Capability } from "../server/mcp/capabilities";
import { guideFor } from "../server/mcp/capability-guide";
import { deriveContractVersion } from "../server/mcp/guide";
import type { PlatformStats } from "../server/mcp/platform";
import type { UserData } from "../server/mcp/register";
import { createToolServer } from "../server/mcp/tools";

const platform = {
  overview: async () => ({ users: 12 }),
  mcpDiagnostics: async () => [],
} as unknown as PlatformStats;

function owner(login = "alice") {
  return {
    reportFriction: vi.fn(async (_input: object) => "saved"),
    getProfileWithLogin: async () => ({ login }),
    updateProfile: vi.fn(async (patch: object) => ({ login, ...patch })),
    getTrack: vi.fn(async () => ({ id: "track", enrolled: false })),
    getTrackAuthoring: vi.fn(async () => ({
      track: {},
      totalTopics: 1,
      emptyTopics: 1,
      next: [{ slug: "empty" }],
    })),
    getGuideSubject: vi.fn(async () => null),
    getGuideAudits: vi.fn(async () => ({})),
    listFlags: () => ({ limit: async () => [] }),
    getNextStepState: vi.fn(async () => ({
      state: { topics: 1 },
      nextStep: {
        kind: "awaiting_author",
        topic: { slug: "empty", title: "Empty", trackId: "track" },
      },
      profile: null,
    })),
  };
}

async function connect(
  capabilities?: readonly Capability[],
  data = owner(),
  stats?: PlatformStats,
  record?: RecordMcpOutcome,
) {
  const server = createToolServer(
    data as unknown as UserData,
    "https://startodel.example",
    stats,
    undefined,
    capabilities,
    record,
  );
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "manifest", version: "1" });
  onTestFinished(async () => {
    await client.close();
    await server.close();
  });
  await server.connect(b);
  await client.connect(a);
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });
  const list = async () => (await client.listTools()).tools;
  const version = client.getServerVersion()?.version;
  return { client, call, list, version };
}

test("every registration belongs to one group and the full unions preserve the wire catalog", async () => {
  const normal = await connect();
  const extended = await connect(undefined, owner(), platform);
  const all = await extended.list();
  expect(all.map((t) => t.name).sort()).toEqual(
    Object.keys(toolGroups)
      .filter((name) => name !== "get_mcp_diagnostics" && name !== "report_friction")
      .sort(),
  );
  expect(all).toHaveLength(105);
  expect(await normal.list()).toHaveLength(97);
  const union = ["boards", "learner", "platform", "author"] as const;
  for (const [full, stats] of [
    [normal, undefined],
    [extended, platform],
  ] as const) {
    const explicit = await connect(union, owner(), stats);
    expect(await explicit.list()).toEqual(await full.list());
    expect(explicit.version).toBe(full.version);
    expect(explicit.client.getInstructions()).toBe(full.client.getInstructions());
    expect(await explicit.client.listResources()).toEqual(await full.client.listResources());
  }
});

test.each([
  ["learner", 34, "get_progress", "create_track"],
  ["author", 66, "create_track", "update_profile"],
  ["boards", 10, "create_board", "get_profile"],
  ["platform", 10, "get_platform_overview", "list_boards"],
] as const)(
  "%s registers only its Tools, recommendations and guide resources",
  async (capability, count, included, excluded) => {
    const data = owner();
    const { client, call, list, version } = await connect([capability], data, platform);
    const tools = await list();
    const names = tools.map((t) => t.name);
    const shared = capability === "learner" || capability === "author";
    const expected = Object.entries(toolGroups)
      .filter(([name]) => name !== "get_mcp_diagnostics")
      .filter(([, g]) => g === "common" || g === capability || (g === "learning" && shared))
      .map(([name]) => name);
    expect(names).toHaveLength(count);
    expect([...names].sort()).toEqual(expected.sort());
    expect(names).toContain(included);
    expect(names).not.toContain(excluded);
    const forbidden = Object.keys(toolGroups).filter((name) => !names.includes(name));
    for (const name of forbidden) {
      await expect(call(name)).rejects.toMatchObject({
        code: -32602,
        message: expect.stringContaining(name + " not found"),
      });
    }
    const profile = toolProfile([capability], true);
    const { sections } = guideFor(profile);
    const contractVersion = deriveContractVersion(
      Object.fromEntries(tools.map(({ name, ...tool }) => [name, tool])),
      sections,
    );
    expect(version).toBe("1.0.0+" + contractVersion);
    const resources = (await client.listResources()).resources.map((r) => r.uri);
    expect(resources).toEqual(sections.map((s) => s.uri));
    const read = (await call("read_guide")).structuredContent;
    expect(read).toMatchObject({ items: resources.map((uri) => ({ uri })) });
    for (const section of sections) {
      for (const [link] of section.body.matchAll(/startodel:\/\/guide\/[\w/-]+/g))
        expect(resources).toContain(link);
      expect((await client.readResource({ uri: section.uri })).contents[0]).toMatchObject({
        text: section.body,
      });
      expect((await call("read_guide", { name: section.uri })).structuredContent).toMatchObject({
        body: section.body,
      });
    }
    const hidden = capability === "boards" ? "teaching-plan" : "board-operations";
    const id = "references/" + hidden;
    const uri = "startodel://guide/" + id;
    for (const name of [hidden, id, uri])
      expect((await call("read_guide", { name })).isError).toBe(true);
    await expect(client.readResource({ uri })).rejects.toThrow();
    const guide = (await call("get_guide")).structuredContent;
    expect(guide).toMatchObject({ contractVersion });
    const visible = JSON.stringify([
      client.getInstructions(),
      guide,
      read,
      sections,
      tools.map((t) => t.description),
    ]);
    expect(visible.match(new RegExp("\\b(" + forbidden.join("|") + ")\\b", "g"))).toBeNull();
    if (capability === "platform")
      expect((await call(included)).structuredContent).toEqual({ users: 12 });
    if (capability !== "learner") expect(data.getNextStepState).not.toHaveBeenCalled();
    expect(await list()).toEqual(tools);
  },
);

test.each([false, true])(
  "feedback and trusted report contracts match the full catalog (platform %s)",
  async (trusted) => {
    const stats = trusted ? platform : undefined;
    const off = await connect(undefined, owner(), stats);
    const on = await connect(undefined, owner(), stats, vi.fn());
    const before = await off.list();
    const after = await on.list();
    if (trusted) expect(after.map((t) => t.name).sort()).toEqual(Object.keys(toolGroups).sort());
    expect(
      after.filter((t) => t.name !== "get_mcp_diagnostics" && t.name !== "report_friction"),
    ).toEqual(before);
    expect(after).toHaveLength(trusted ? 107 : 98);
    expect(on.version).not.toBe(off.version);
    for (const [connection, listed] of [
      [off, before],
      [on, after],
    ] as const) {
      const tools = Object.fromEntries(listed.map(({ name, ...rest }) => [name, rest]));
      const { sections } = guideFor(toolProfile(undefined, trusted));
      const contractVersion = deriveContractVersion(tools, sections);
      expect(connection.version).toBe("1.0.0+" + contractVersion);
      expect((await connection.call("get_guide")).structuredContent).toMatchObject({
        contractVersion,
      });
    }
  },
);

test("diagnostics require the platform group, trusted reader and switch together, including on a warm cache", async () => {
  const record = vi.fn();
  const name = "get_mcp_diagnostics";
  const off = await connect(["platform"], owner(), platform);
  const on = await connect(["platform"], owner(), platform, record);
  expect(on.version).not.toBe(off.version);
  expect(await on.list()).toHaveLength(11);
  expect((await on.call(name)).structuredContent).toEqual({ items: [] });
  await on.call("get_platform_overview");
  expect(record).not.toHaveBeenCalled();
  const after = await connect(["platform"], owner(), platform);
  expect(after.version).toBe(off.version);
  const ordinary = await connect(undefined, owner(), undefined, record);
  expect(ordinary.version).not.toBe((await connect()).version);
  const boards = await connect(["boards"], owner(), platform, record);
  expect(boards.version).not.toBe((await connect(["boards"])).version);
  for (const client of [
    off,
    after,
    ordinary,
    boards,
    await connect(["learner", "platform"], owner(), undefined, record),
  ]) {
    expect((await client.list()).some((t) => t.name === name)).toBe(false);
    await expect(client.call(name)).rejects.toThrow(/not found/);
  }
  expect(record).not.toHaveBeenCalled();
  await ordinary.call("get_profile");
  expect(record).toHaveBeenCalledExactlyOnceWith("get_profile", "success", expect.any(Number));
});

test("feedback only accepts visible non-administrative Tools and guide names, even after a wider catalog", async () => {
  const record = vi.fn();
  const name = "report_friction";
  for (const [scope, tool, section, hidden, hiddenSection] of [
    ["learner", "get_progress", "review-loop", "create_track", "teaching-plan"],
    ["author", "check_track", "teaching-plan", "list_boards", "board-operations"],
    ["boards", "get_board", "board-operations", "get_profile", "review-loop"],
  ] as const) {
    const data = owner();
    const c = await connect([scope, "platform"], data, platform, record);
    const tools = await c.list();
    const schema = tools.find((t) => t.name === name)?.inputSchema;
    expect(schema).toBeDefined();
    const good = { tool, section, category: "missing_projection", effect: "worked_around" };
    for (const bad of [
      { tool: hidden },
      { section: hiddenSection },
      { section: "operator" },
      { tool: "get_mcp_diagnostics" },
      { tool: "get_traffic" },
      { tool: name },
    ]) {
      expect((await c.call(name, { ...good, ...bad })).isError).toBe(true);
      expect(JSON.stringify(schema)).not.toContain(JSON.stringify(Object.values(bad)[0]));
    }
    expect(data.reportFriction).not.toHaveBeenCalled();
    expect((await c.call(name, good)).structuredContent).toEqual({ saved: true });
    expect(data.reportFriction).toHaveBeenCalledExactlyOnceWith(good);
    expect(record).not.toHaveBeenCalled();
    const off = await connect([scope, "platform"], data, platform);
    await expect(off.call(name, good)).rejects.toThrow(/not found/);
  }
  const noReporter = owner();
  Reflect.deleteProperty(noReporter, "reportFriction");
  for (const c of [
    await connect(["platform"], owner(), platform, record),
    await connect(undefined, noReporter, undefined, record),
  ]) {
    expect((await c.list()).some((t) => t.name === name)).toBe(false);
    await expect(c.call(name)).rejects.toThrow(/not found/);
  }
});

test("forbidden guide modes fail before Track lookup, learning state or authoring", async () => {
  for (const capability of ["learner", "author", "boards", "platform"] as const) {
    const data = owner();
    const { call } = await connect([capability], data, platform);
    for (const mode of ["learn", "author", "boards", "platform"]) {
      if (mode === (capability === "learner" ? "learn" : capability)) continue;
      expect((await call("get_guide", { mode, track: "mine" })).isError).toBe(true);
    }
    expect(data.getTrack).not.toHaveBeenCalled();
    expect(data.getNextStepState).not.toHaveBeenCalled();
    expect(data.getTrackAuthoring).not.toHaveBeenCalled();
    if (capability === "author") {
      const result = await call("get_guide", { track: "mine" });
      expect(result.structuredContent).toMatchObject({ authoring: { emptyTopics: 1 } });
      expect(data.getNextStepState).not.toHaveBeenCalled();
    } else if (capability === "learner") {
      const result = await call("get_guide", { track: "mine" });
      expect(result.isError).toBeFalsy();
      expect(JSON.stringify(result.structuredContent)).not.toMatch(
        /authoring|Write Lessons|create_lesson|check_track/,
      );
      expect(data.getTrackAuthoring).not.toHaveBeenCalled();
    }
  }
});

test("capabilities are fixed at construction, canonical across reconnects and independent of Owner data", async () => {
  const requested: Capability[] = ["boards", "learner", "boards"];
  const data = owner();
  const first = await connect(requested, data, platform);
  requested.push("author", "platform");
  const before = await first.list();
  expect(before).toHaveLength(42);
  expect((await first.call("get_guide", { mode: "boards" })).isError).toBeFalsy();
  expect(data.getNextStepState).not.toHaveBeenCalled();
  expect(
    (await first.call("update_profile", { preferredLanguage: "ru" })).structuredContent,
  ).toMatchObject({ login: "alice", preferredLanguage: "ru" });
  expect(data.updateProfile).toHaveBeenCalledOnce();
  expect(await first.list()).toEqual(before);
  const again = await connect(["learner", "boards", "platform"], owner("bob"));
  expect(again.version).toBe(first.version);
  expect(await again.list()).toEqual(before);
  expect((await again.call("get_profile")).structuredContent).toEqual({ login: "bob" });
  await expect(again.call("get_platform_overview")).rejects.toThrow(/not found/);
  expect(() => toolProfile(["platform"], false)).toThrow();
  expect(() => toolProfile([], true)).toThrow();
  expect(() => toolProfile(["unknown" as Capability], true)).toThrow();
});

test("a change to the actual Board Tool description has a distinct contract", async () => {
  try {
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "0");
    const reader = await connect(["boards"]);
    vi.stubEnv("TEST_BOARD_DETAILS_WRITES", "1");
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "0");
    const writer = await connect(["boards"]);
    expect(writer.version).not.toBe(reader.version);
    expect(await writer.list()).not.toEqual(await reader.list());
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", undefined);
    const visuals = await connect(["boards"]);
    expect(visuals.version).not.toBe(writer.version);
    expect((await visuals.list()).find((t) => t.name === "apply_board_ops")!.description).toContain(
      "Visual writes enabled",
    );
    vi.stubEnv("TEST_BOARD_VISUAL_WRITES", "0");
    expect((await connect(["boards"])).version).toBe(writer.version);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("author phases give one bounded decision and only reachable reading on the current connection", async () => {
  for (const capabilities of [undefined, ["author"], ["learner", "author"]] as const) {
    const data = owner();
    const { call, list, client, version } = await connect(capabilities, data);
    const tools = await list();
    const names = tools.map((t) => t.name);
    const resources = (await client.listResources()).resources.map((r) => r.uri);
    const phases = AuthorPhase.options;
    const forbidden = Object.keys(toolGroups).filter((name) => !names.includes(name));
    expect(tools.find((t) => t.name === "get_guide")!.inputSchema.properties).toMatchObject({
      phase: { enum: phases },
    });
    for (const phase of phases) {
      const response = await call("get_guide", { mode: "author", track: "timers", phase });
      expect(response.isError).toBeFalsy();
      const guidance = response.structuredContent as {
        nextSteps: { tools: string[] }[];
        guideSections: { id: string; uri: string; heading?: string }[];
      };
      expect(guidance).toMatchObject({
        contractVersion: version!.split("+")[1],
        phase,
        nextSteps: [{ id: phase, trackId: "track" }],
      });
      const text = JSON.stringify(guidance);
      expect(text.length).toBeLessThan(1600);
      expect(text).not.toContain('"body"');
      expect(text).not.toMatch(new RegExp("\\b(" + forbidden.join("|") + ")\\b"));
      if (!capabilities) {
        const expected = authorDecision(phase, "track").reading;
        expect(
          guidance.guideSections.map(({ id, heading }) => (heading ? [id, heading] : [id])),
        ).toEqual(expected);
      }
      if (phase !== "repository") expect(text).not.toContain("build-track-from-repo");
      if (phase === "edit") expect(text).not.toMatch(/audit|probe|scorecard|rebuild/);
      for (const name of guidance.nextSteps[0]!.tools) expect(names).toContain(name);
      expect(guidance.guideSections.length).toBeGreaterThan(0);
      for (const { id, uri, heading } of guidance.guideSections) {
        expect(resources).toContain(uri);
        const excerpt = (await call("read_guide", { name: id, heading })).structuredContent as {
          body: string;
        };
        expect(excerpt).toMatchObject({ uri, body: expect.any(String) });
        if (heading) {
          expect(excerpt).toMatchObject({ heading });
          expect(excerpt.body.match(/^## .+$/gm)).toEqual(["## " + heading]);
          if (heading === "Translations") {
            for (const field of [
              "update_lesson",
              "translation.expectedHash",
              "pair.changedQuestions",
              "affectedAnswers",
            ])
              expect(excerpt.body).toContain(field);
          }
        }
      }
    }
    expect(data.getNextStepState).not.toHaveBeenCalled();
    expect(data.getTrackAuthoring).not.toHaveBeenCalled();
    expect(data.getGuideAudits).not.toHaveBeenCalled();
    expect(data.getGuideSubject).not.toHaveBeenCalled();
    expect(await list()).toEqual(tools);
  }
});

test("phase errors precede any reads and heading lookup cannot expand a scoped introduction", async () => {
  for (const capability of ["learner", "platform", "boards"] as const) {
    const data = owner();
    const { call, list } = await connect([capability], data, platform);
    expect(
      (await list()).find((t) => t.name === "get_guide")!.inputSchema.properties,
    ).not.toHaveProperty("phase");
    expect((await call("get_guide", { phase: "edit" })).isError).toBe(true);
    expect(data.getNextStepState).not.toHaveBeenCalled();
    expect(
      (await call("read_guide", { name: "lessons-and-blocks", heading: "Edit one Block" })).isError,
    ).toBe(true);
  }
  const data = owner();
  const { call } = await connect(undefined, data);
  for (const args of [
    { phase: "edit" },
    { mode: "learn", phase: "edit" },
    { mode: "author", phase: "other" },
  ])
    expect((await call("get_guide", { track: "timers", ...args })).isError).toBe(true);
  expect(data.getTrack).not.toHaveBeenCalled();
  expect(data.getNextStepState).not.toHaveBeenCalled();
  for (const args of [
    { heading: "Edit one Block" },
    { name: "lessons-and-blocks", heading: "Edit.*" },
    { name: "lessons-and-blocks", heading: "" },
  ])
    expect((await call("read_guide", args)).isError).toBe(true);
  const author = await connect(["author"]);
  expect(
    (await author.call("read_guide", { name: "lessons-and-blocks", heading: "Edit one Block" }))
      .isError,
  ).toBe(true);
  expect((await author.call("get_guide", { phase: "edit" })).structuredContent).toMatchObject({
    nextSteps: [{ tools: ["list_tracks"] }],
    guideSections: [],
  });
});
