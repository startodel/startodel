import {
  applyBoardBatch,
  BoardAgentBatch,
  resolveBoardPlacement,
  SCORECARD_TOOLS,
  type BoardDocument,
} from "@startodel/core";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { expect, test } from "vite-plus/test";
import { advertisedJsonSchema } from "../server/mcp/json-schema";
import { createToolServer } from "../server/mcp/tools";
import type { PlatformStats } from "../server/mcp/platform";
import type { UserData } from "../server/mcp/register";

const banned = ["not", "propertyNames", "$ref", "$defs", "if", "then", "else", "x-mcp-omit"];
const unicodeProperty = /\\[pP]\{/;
const lookbehind = /\(\?<[=!]/;
// Keywords the live learner and Platform Owner tools/list schemas emit.
const ALLOWED_KEYWORDS = new Set([
  "$schema",
  "additionalProperties",
  "anyOf",
  "const",
  "default",
  "description",
  "enum",
  "exclusiveMinimum",
  "format",
  "items",
  "maxItems",
  "maxLength",
  "maximum",
  "minItems",
  "minLength",
  "minimum",
  "oneOf",
  "pattern",
  "properties",
  "required",
  "type",
]);
const schemaValue = new Set([
  "additionalItems",
  "additionalProperties",
  "contains",
  "contentSchema",
  "else",
  "if",
  "items",
  "not",
  "then",
  "unevaluatedItems",
  "unevaluatedProperties",
]);
const schemaList = new Set(["allOf", "anyOf", "oneOf", "prefixItems"]);
const schemaMap = new Set(["dependentSchemas", "patternProperties", "properties"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function at(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!isRecord(current)) return;
    current = current[key];
  }
  return current;
}

function offenders(value: unknown, path = ""): string[] {
  if (Array.isArray(value))
    return value.flatMap((item, index) => offenders(item, path + "[" + index + "]"));
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const here = path + "." + key;
    return [...(banned.includes(key) ? [here] : []), ...offenders(child, here)];
  });
}

function advertisedIssues(value: unknown, path = ""): string[] {
  if (value === true) return [path + " boolean true"];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      typeof item === "boolean" ? [] : advertisedIssues(item, path + "[" + index + "]"),
    );
  }
  if (!isRecord(value)) return [];
  const issues: string[] = [];
  if (typeof value.pattern === "string") {
    if (unicodeProperty.test(value.pattern) || lookbehind.test(value.pattern))
      issues.push(path + ".pattern " + value.pattern);
    try {
      new RegExp(value.pattern);
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid pattern";
      issues.push(path + ".pattern " + message);
    }
  }
  if (typeof value.items === "boolean") issues.push(path + ".items boolean");
  for (const [key, child] of Object.entries(value)) {
    const here = path + "." + key;
    if (child === true && schemaValue.has(key)) issues.push(here + " boolean true");
    if (schemaList.has(key) && Array.isArray(child)) {
      for (const [index, item] of child.entries()) {
        if (item === true) issues.push(here + "[" + index + "] boolean true");
      }
    }
    if (schemaMap.has(key) && isRecord(child)) {
      for (const [name, item] of Object.entries(child)) {
        if (item === true) issues.push(here + "." + name + " boolean true");
      }
    }
    if (typeof child !== "boolean") issues.push(...advertisedIssues(child, here));
  }
  return issues;
}

// Map keys under properties, patternProperties and dependentSchemas are names.
// required, enum, const, default and examples hold instance data, not schemas.
function keywordIssues(value: unknown, path = ""): string[] {
  if (Array.isArray(value) || !isRecord(value)) return [];
  const issues: string[] = [];
  for (const [key, child] of Object.entries(value)) {
    const here = path + "." + key;
    if (!ALLOWED_KEYWORDS.has(key)) issues.push(here);
    if (schemaMap.has(key) && isRecord(child)) {
      for (const [name, item] of Object.entries(child)) {
        issues.push(...keywordIssues(item, here + "." + name));
      }
      continue;
    }
    if (schemaList.has(key) && Array.isArray(child)) {
      for (const [index, item] of child.entries()) {
        issues.push(...keywordIssues(item, here + "[" + index + "]"));
      }
      continue;
    }
    if (schemaValue.has(key)) {
      if (Array.isArray(child)) {
        for (const [index, item] of child.entries()) {
          issues.push(...keywordIssues(item, here + "[" + index + "]"));
        }
      } else {
        issues.push(...keywordIssues(child, here));
      }
    }
  }
  return issues;
}

const data = new Proxy({} as UserData, {
  get: () => () => {
    throw new RangeError("handler reached");
  },
});

async function connect(platform?: PlatformStats, user = data) {
  const server = createToolServer(user, "https://startodel.example", platform);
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

test("advertised schemas omit unicode property patterns and boolean true subschemas", () => {
  expect(
    advertisedJsonSchema({
      type: "object",
      additionalProperties: false,
      properties: {
        answer: { type: "string", pattern: "[^\\s\\p{P}]", minLength: 1 },
        other: { type: "string", pattern: "\\P{L}+" },
        kept: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
        flag: { const: true },
      },
      anyOf: [
        true,
        { type: "array", items: true, uniqueItems: true },
        { additionalProperties: true },
      ],
    }),
  ).toEqual({
    type: "object",
    additionalProperties: false,
    properties: {
      answer: { type: "string", minLength: 1 },
      other: { type: "string" },
      kept: { type: "string", pattern: "^[A-Za-z0-9_-]+$" },
      flag: { const: true },
    },
    anyOf: [{}, { type: "array", items: {}, uniqueItems: true }, { additionalProperties: {} }],
  });
});

test("keyword allowlist rejects an unexpected JSON Schema keyword", () => {
  expect(
    keywordIssues({ type: "object", patternProperties: { "^a": { type: "string" } } }, "schema"),
  ).toEqual(["schema.patternProperties"]);
  expect(keywordIssues({ type: "object", unevaluatedProperties: false }, "schema")).toEqual([
    "schema.unevaluatedProperties",
  ]);
  expect(
    keywordIssues(
      { type: "object", examples: [{ patternProperties: "name", unevaluatedProperties: true }] },
      "schema",
    ),
  ).toEqual(["schema.examples"]);
  expect(
    keywordIssues(
      {
        type: "object",
        properties: { title: { type: "string", unevaluatedProperties: false } },
      },
      "schema",
    ),
  ).toEqual(["schema.properties.title.unevaluatedProperties"]);
});

test("keyword allowlist ignores property names and instance values", () => {
  expect(
    keywordIssues(
      {
        type: "object",
        properties: { patternProperties: { type: "string" } },
        required: ["patternProperties", "unevaluatedProperties"],
        enum: [{ unevaluatedProperties: true }],
        const: { patternProperties: 1 },
        default: { unevaluatedProperties: false },
      },
      "schema",
    ),
  ).toEqual([]);
});

test("advertised patterns reject lookbehind", () => {
  expect(advertisedIssues({ type: "string", pattern: "(?<=a)b" }, "schema")).toEqual([
    "schema.pattern (?<=a)b",
  ]);
  expect(advertisedIssues({ type: "string", pattern: "(?<!a)b" }, "schema")).toEqual([
    "schema.pattern (?<!a)b",
  ]);
  expect(advertisedIssues({ type: "string", pattern: "(?:a)b" }, "schema")).toEqual([]);
});

test("Board Tools advertise bounded graph changes in both catalogs", async () => {
  for (const platform of [undefined, {} as PlatformStats]) {
    const { client, close } = await connect(platform);
    try {
      const tools = (await client.listTools()).tools.filter((t) => t.name.includes("board"));
      expect(tools.map((tool) => tool.name)).toEqual([
        "create_board",
        "get_board",
        "apply_board_ops",
        "list_boards",
        "rename_board",
        "get_board_review",
        "record_board_review",
        "compact_board",
      ]);
      for (const { inputSchema } of tools) {
        expect([
          ...offenders(inputSchema),
          ...advertisedIssues(inputSchema),
          ...keywordIssues(inputSchema),
        ]).toEqual([]);
        expect(inputSchema.additionalProperties).toBe(false);
      }
      expect(tools[0]!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
      expect(tools[0]!.inputSchema).toMatchObject({ required: ["title", "requestId"] });
      expect(tools[1]!.annotations).toMatchObject({ readOnlyHint: true });
      expect(tools[2]!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
      expect(tools[3]!.annotations).toMatchObject({ readOnlyHint: true });
      expect(tools[3]!.inputSchema).toMatchObject({
        properties: { query: { maxLength: 100 }, before: { type: "string" } },
      });
      expect(tools[4]!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true });
      expect(tools[4]!.inputSchema).toMatchObject({
        required: ["boardId", "title", "baseRevision", "requestId"],
        properties: { title: { minLength: 1, maxLength: 100 }, baseRevision: { minimum: 0 } },
      });
      expect(tools[7]!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
      const compact = tools[7]!.inputSchema;
      expect(Object.keys(compact.properties!).sort()).toEqual([
        "baseRevision",
        "boardId",
        "requestId",
        "targetAspect",
      ]);
      expect([...compact.required!].sort()).toEqual(Object.keys(compact.properties!).sort());
      expect(compact.properties!.targetAspect).toMatchObject({ enum: ["16:9", "4:3", "9:16"] });
      const schema = tools[2]!.inputSchema;
      for (const op of [
        "editNode",
        "editEdge",
        "editFocusStep",
        "removeNode",
        "removeEdge",
        "removeFocusStep",
      ])
        expect(JSON.stringify(schema)).toContain(op);
      expect(schema).toMatchObject({ properties: { ops: { minItems: 1, maxItems: 32 } } });
      expect(JSON.stringify(schema)).not.toMatch(
        /"(?:presenterNote|moveNode|resizeNode|compactBoard|targetAspect|renameBoard|ownerId|userId|publish|undo)"/,
      );
      expect(tools[5]).toMatchObject({
        annotations: { readOnlyHint: true },
        inputSchema: {
          required: ["boardId"],
          properties: {
            layout: {
              required: ["width", "height"],
              additionalProperties: false,
              properties: {
                width: { minimum: 240, maximum: 8192 },
                height: { minimum: 240, maximum: 8192 },
              },
            },
          },
        },
      });
      expect(tools[6]).toMatchObject({
        annotations: { readOnlyHint: false, destructiveHint: false },
        inputSchema: {
          required: ["requestId", "findings", "boardId"],
          properties: {
            findings: {
              minItems: 1,
              maxItems: 32,
              items: {
                additionalProperties: false,
                required: ["id", "token", "assessment", "reason"],
                properties: {
                  assessment: { enum: ["acceptable", "revise", "uncertain"] },
                  reason: { minLength: 1, maxLength: 400 },
                },
              },
            },
          },
        },
      });
    } finally {
      await close();
    }
  }
});

test("a client can discover and execute the Board reference without repository access", async () => {
  let document: BoardDocument = { v: 1, nodes: [], edges: [], focusSteps: [] };
  let revision = 0;
  const calls = new Set<string>();
  const user = {
    boards: {
      apply: async (_id, raw) => {
        const batch = BoardAgentBatch.parse(raw);
        expect(batch.baseRevision).toBe(revision);
        for (const op of batch.ops) calls.add(op.op);
        const ops = resolveBoardPlacement(document, revision, batch);
        const next = applyBoardBatch(document, revision, {
          requestId: batch.requestId,
          baseRevision: batch.baseRevision,
          ops,
        }).document;
        if (batch.dryRun)
          return {
            revision,
            dryRun: true,
            writeBlocked: null,
            items: [],
            pagination: "notMeasured",
          };
        document = next;
        return { revision: ++revision, replayed: false };
      },
    },
  } satisfies { boards: Pick<UserData["boards"], "apply"> };
  const { client, close } = await connect(undefined, user as UserData);
  try {
    const guide = async (name: string) => {
      const result = await client.callTool({ name: "read_guide", arguments: { name } });
      expect(result.isError).not.toBe(true);
      return isRecord(result.structuredContent) ? result.structuredContent.body : undefined;
    };
    expect(await guide("boards")).toContain("startodel://guide/references/board-operations");
    const ref = await guide("board-operations");
    if (typeof ref !== "string") throw new Error("Missing Board operation reference");
    const tool = (await client.listTools()).tools.find(
      (entry) => entry.name === "apply_board_ops",
    )!;
    expect(tool.description).toContain("board-operations");
    const items = (
      tool.inputSchema.properties!.ops as {
        items: {
          oneOf: {
            properties: { op: { const: string } };
            required: string[];
            additionalProperties: boolean;
          }[];
        };
      }
    ).items;
    for (const variant of items.oneOf) {
      expect(variant.additionalProperties).toBe(false);
      expect(variant.required).toContain("op");
      const signature = ref
        .split("\n")
        .find((line) => line.startsWith(variant.properties.op.const + " {"));
      for (const name of Object.keys(variant.properties).filter((key) => key !== "op")) {
        expect(signature).toContain(name + (variant.required.includes(name) ? ":" : "?:"));
      }
    }
    const ids = new Set<string>();
    for (const [, json] of ref.matchAll(/```json\n([\s\S]*?)\n```/g)) {
      const args = JSON.parse(json!);
      expect(ids.has(args.requestId)).toBe(false);
      ids.add(args.requestId);
      const result = await client.callTool({ name: "apply_board_ops", arguments: args });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({ revision });
      if (args.dryRun)
        expect(result.structuredContent).toMatchObject({ dryRun: true, pagination: "notMeasured" });
    }
    // Execute the compact inline examples from the generated operation reference too.
    const patterns = [];
    for (const [, json] of ref.matchAll(
      /`(\{"type":"(?:measure|accent|compare|tabular|sequence|relation)"[^`]+\})`/g,
    )) {
      const example = JSON.parse(json!);
      patterns.push(example.variant);
      const result = await client.callTool({
        name: "apply_board_ops",
        arguments: {
          requestId: crypto.randomUUID(),
          boardId: crypto.randomUUID(),
          baseRevision: revision,
          dryRun: true,
          ops: [{ op: "editNode", id: "whole", content: { details: [example] } }],
        },
      });
      expect(result.isError).not.toBe(true);
      expect(result.structuredContent).toMatchObject({ revision: 3, dryRun: true });
    }
    expect(patterns).toEqual([
      "fact",
      "pair",
      "bars",
      "share",
      "range",
      "callout",
      "checklist",
      "before-after",
      "options",
      "tradeoff",
      "matrix",
      "table",
      "key-value",
      "steps",
      "timeline",
      "decision",
      "pipeline",
      "group",
      "hierarchy",
    ]);
    expect(ids.size).toBe(4);
    expect(revision).toBe(3);
    expect(document.nodes[0]!.content.details).toBeUndefined();
    expect([...calls].sort()).toEqual(items.oneOf.map((item) => item.properties.op.const).sort());
    expect(document.nodes.map(({ id }) => id)).toEqual(["whole"]);
    expect(document.edges).toHaveLength(0);
    expect(document.focusSteps).toHaveLength(0);
  } finally {
    await close();
  }
});

test("Board review Tools reject supplied authority, attestations and invalid batches before dispatch", async () => {
  const { client, close } = await connect();
  try {
    const boardId = "11111111-1111-4111-8111-111111111111";
    const finding = {
      id: "link",
      token: "a".repeat(64),
      assessment: "uncertain",
      reason: "Unclear",
    };
    const batch = { boardId, requestId: boardId, findings: [finding] };
    for (const extra of [{ userId: boardId }, { credential: boardId }, { policy: "other" }]) {
      await toolText(client, "get_board_review", { boardId, ...extra });
      await toolText(client, "record_board_review", { ...batch, ...extra });
    }
    for (const layout of [
      true,
      {},
      { width: 1280 },
      { width: 390.5, height: 844 },
      { width: 239, height: 720 },
      { width: 720, height: 8193 },
      { width: 1280, height: 720, ownerId: boardId },
    ])
      await toolText(client, "get_board_review", { boardId, layout });
    const many = Array.from({ length: 33 }, (_, i) => ({ ...finding, id: "link" + i }));
    for (const findings of [
      [],
      [finding, finding],
      many,
      many.slice(1).map((item) => ({ ...item, reason: "字".repeat(400) })),
      [{ ...finding, assessment: "verified" }],
      [{ ...finding, sourceReading: "attested" }],
      [{ ...finding, reason: " " }],
      [{ ...finding, token: "short" }],
    ])
      await toolText(client, "record_board_review", { ...batch, findings });
  } finally {
    await close();
  }
});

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
        "start_track_verification",
        "get_track_verification",
        "cancel_track_verification",
        "edit_lesson_blocks",
        "get_lesson_review_view",
        "check_teaching_plan",
        "record_probe_evidence",
        "retract_probe_isolation",
        "record_probe_validity",
        "get_probe_validity",
        "get_probe_evidence",
        "get_probe_packet",
        "list_track_probes",
      ]),
    );
    expect(learnerNames).toEqual(expect.arrayContaining(Object.values(SCORECARD_TOOLS)));
    expect(learnerTools.find((tool) => tool.name === "get_track_scorecard")).toMatchObject({
      description: expect.stringMatching(
        /every original Lesson and the whole Track.*4\/5.*editorial\.issues/,
      ),
      annotations: { readOnlyHint: true },
      inputSchema: {
        additionalProperties: false,
        required: ["trackId"],
        properties: { targetLanguages: { minItems: 1, maxItems: 10 } },
      },
    });
    const exerciseSchema = learnerTools.find((tool) => tool.name === "create_track_exercise")!
      .inputSchema as unknown as {
      properties: { body: { anyOf?: { properties?: Record<string, unknown> }[] } };
    };
    expect(
      exerciseSchema.properties.body.anyOf?.every(
        (branch) => !Object.hasOwn(branch.properties ?? {}, "id"),
      ),
    ).toBe(true);
    const blocksSchema = learnerTools.find(
      (tool) => tool.name === "edit_lesson_blocks",
    )!.inputSchema;
    const blocks = JSON.stringify(blocksSchema);
    expect(blocks).toContain('"set"');
    expect(learnerNames).not.toContain("get_platform_overview");
    expect(ownerNames).toEqual(expect.arrayContaining([...learnerNames, "get_platform_overview"]));
    const expectedCount = { learner: 97, owner: 105 } as const;
    for (const [label, tools] of [
      ["learner", learnerTools],
      ["owner", ownerTools],
    ] as const) {
      expect(tools, label).toHaveLength(expectedCount[label]);
      for (const tool of tools) {
        const found = [
          ...offenders(tool.inputSchema, tool.name + ".inputSchema"),
          ...offenders(tool.outputSchema, tool.name + ".outputSchema"),
          ...advertisedIssues(tool.inputSchema, tool.name + ".inputSchema"),
          ...advertisedIssues(tool.outputSchema, tool.name + ".outputSchema"),
          ...keywordIssues(tool.inputSchema, tool.name + ".inputSchema"),
          ...keywordIssues(tool.outputSchema, tool.name + ".outputSchema"),
        ];
        expect(found, label + " " + tool.name).toEqual([]);
      }
    }
    const branches = at(blocksSchema, ["properties", "ops", "items", "anyOf"]);
    const setBranch = Array.isArray(branches)
      ? branches.find((branch) => isRecord(at(branch, ["properties", "set"])))
      : undefined;
    const setVariants = at(setBranch, ["properties", "set", "additionalProperties", "anyOf"]);
    expect(isRecord(setBranch) && setBranch.additionalProperties).toBe(false);
    expect(Array.isArray(setVariants)).toBe(true);
    if (!Array.isArray(setVariants)) throw new Error("expected set variants");
    expect(setVariants[4]).toMatchObject({ type: "array", items: {} });
    expect(setVariants[5]).toMatchObject({ type: "object", additionalProperties: {} });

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
    for (const sample of ["...", "!!!"]) {
      const text = await toolText(learner.client, "create_track_exercise", {
        ...create,
        body: { ...answer, acceptedAnswers: [sample] },
      });
      expect(text, sample).toContain("acceptedAnswers");
      expect(text, sample).toContain("Supply a non-empty answer before trailing punctuation");
    }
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
