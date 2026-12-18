import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { expect, test } from "vite-plus/test";
import { createToolServer } from "../server/mcp/tools";
import type { PlatformStats } from "../server/mcp/platform";
import type { UserData } from "../server/mcp/register";

const banned = ["not", "propertyNames", "$ref", "$defs", "if", "then", "else", "x-mcp-omit"];

function offenders(value: unknown, path = ""): string[] {
  if (Array.isArray(value))
    return value.flatMap((item, index) => offenders(item, path + "[" + index + "]"));
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const here = path + "." + key;
    return [...(banned.includes(key) ? [here] : []), ...offenders(child, here)];
  });
}

const data = new Proxy({} as UserData, {
  get: () => () => {
    throw new RangeError("handler reached");
  },
});

async function connect(platform?: PlatformStats) {
  const server = createToolServer(data, "https://startodel.example", platform);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "schema", version: "1" });
  await client.connect(clientTransport);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

const lesson = "11111111-1111-4111-8111-111111111111";
const answer = {
  type: "exercise",
  title: "Lake",
  introduction: "Name it.",
  statement: {
    goal: "Name the lake.",
    requirements: [],
    examples: [],
    constraints: [],
    estimatedMinutes: 5,
  },
  difficulty: "easy",
  capstone: false,
  kind: "answer",
  mode: "text",
  acceptedAnswers: ["Baikal"],
  explanation: "It is the deepest.",
  hints: [],
};
const check = {
  id: "pair",
  title: "Adds a pair",
  visibility: "visible",
  onFail: "Check both inputs.",
};

async function toolText(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  expect(result.isError, name).toBe(true);
  const content = result.content[0];
  if (content?.type !== "text") throw new Error("Expected text from " + name);
  expect(content.text, name).toContain("Input validation error");
  expect(content.text, name).not.toContain("handler reached");
  return content.text;
}

async function rejection(
  client: Client,
  name: string,
  args: Record<string, unknown>,
  field: string,
) {
  expect(await toolText(client, name, args), name + " " + field).toContain(field);
}

test("tools/list schemas for a learner and a Platform Owner avoid rejected JSON Schema keywords", async () => {
  const learner = await connect();
  const owner = await connect({} as PlatformStats);
  try {
    const learnerTools = (await learner.client.listTools()).tools;
    const ownerTools = (await owner.client.listTools()).tools;
    const learnerNames = learnerTools.map((tool) => tool.name);
    const ownerNames = ownerTools.map((tool) => tool.name);
    expect(learnerNames).toEqual(
      expect.arrayContaining([
        "create_track_exercise",
        "update_track_exercise",
        "validate_exercise",
        "edit_lesson_blocks",
      ]),
    );
    const exerciseSchema = learnerTools.find((tool) => tool.name === "create_track_exercise")!
      .inputSchema as unknown as {
      properties: { body: { anyOf?: { properties?: Record<string, unknown> }[] } };
    };
    expect(
      exerciseSchema.properties.body.anyOf?.every(
        (branch) => !Object.hasOwn(branch.properties ?? {}, "id"),
      ),
    ).toBe(true);
    const blocks = JSON.stringify(
      learnerTools.find((tool) => tool.name === "edit_lesson_blocks")!.inputSchema,
    );
    expect(blocks).toContain('"set"');
    expect(learnerNames).not.toContain("get_platform_overview");
    expect(ownerNames).toEqual(expect.arrayContaining([...learnerNames, "get_platform_overview"]));
    for (const [label, tools] of [
      ["learner", learnerTools],
      ["owner", ownerTools],
    ] as const) {
      expect(tools.length, label).toBeGreaterThan(10);
      for (const tool of tools) {
        const found = [
          ...offenders(tool.inputSchema, tool.name + ".inputSchema"),
          ...offenders(tool.outputSchema, tool.name + ".outputSchema"),
        ];
        expect(found, label + " " + tool.name).toEqual([]);
      }
    }

    const create = { trackId: lesson, body: answer, unlockedBy: [lesson] };
    await rejection(
      learner.client,
      "create_track_exercise",
      {
        ...create,
        body: { ...answer, rubric: ["Names it."] },
      },
      "rubric",
    );
    await rejection(
      learner.client,
      "create_track_exercise",
      {
        ...create,
        body: { ...answer, id: "lake" },
      },
      "id",
    );
    await rejection(
      learner.client,
      "create_track_exercise",
      {
        ...create,
        body: { ...answer, checks: [check] },
      },
      "checks",
    );
    await rejection(
      learner.client,
      "update_track_exercise",
      {
        exerciseId: lesson,
        body: { ...answer, rubric: ["Names it."] },
      },
      "rubric",
    );
    await rejection(
      learner.client,
      "update_track_exercise",
      {
        exerciseId: lesson,
        body: { ...answer, id: "lake" },
      },
      "id",
    );
    await rejection(
      learner.client,
      "validate_exercise",
      {
        exercise: { ...answer, id: "lake", rubric: ["Names it."] },
      },
      "rubric",
    );
    await rejection(
      learner.client,
      "validate_exercise",
      {
        exercise: { ...answer, id: "lake", checks: [check] },
      },
      "checks",
    );
    const link = { type: "link", title: "Docs" };
    const callout = { type: "callout", title: "Careful", markdown: "Watch this." };
    for (const [label, op] of [
      ["update link", { op: "update", blockId: "intro", block: link }],
      ["update callout", { op: "update", blockId: "intro", block: callout }],
      ["insert link", { op: "insert", block: link }],
      ["unknown op", { op: "rename", blockId: "intro" }],
    ] as const) {
      const text = await toolText(learner.client, "edit_lesson_blocks", {
        lessonId: lesson,
        ops: [op],
      });
      expect(text, label).not.toContain("set:");
      expect(text, label).not.toContain("expected record");
    }
    const emptySet = await toolText(learner.client, "edit_lesson_blocks", {
      lessonId: lesson,
      ops: [{ op: "patch", blockId: "intro", set: {} }],
    });
    expect(emptySet).toContain("set:");
    expect(emptySet).toContain("path");
    const longKey = await toolText(learner.client, "edit_lesson_blocks", {
      lessonId: lesson,
      ops: [{ op: "patch", blockId: "intro", set: { ["a".repeat(201)]: "x" } }],
    });
    expect(longKey).toContain("set.");
    expect(longKey).toContain("Invalid key");

    const saved = await learner.client.callTool({
      name: "create_track_exercise",
      arguments: create,
    });
    const edited = await learner.client.callTool({
      name: "edit_lesson_blocks",
      arguments: {
        lessonId: lesson,
        ops: [{ op: "patch", blockId: "intro", set: { markdown: "Hello" } }],
      },
    });
    for (const result of [saved, edited]) {
      const content = result.content[0];
      if (content?.type !== "text") throw new Error("Expected text");
      expect(content.text).toContain("handler reached");
    }
  } finally {
    await learner.close();
    await owner.close();
  }
});
