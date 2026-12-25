import type { RecordMcpOutcome } from "@startodel/db";
import { observeTool, type ObserveValidation } from "./observe";
import type { McpServer } from "@modelcontextprotocol/server";
import type { mcpData } from "../lib/database";
import { RunnerError } from "../lib/runner";
import {
  BoardConflict,
  isUuid,
  LessonTerm,
  MasteryLevel,
  TopicSlug,
  TrackSlug,
} from "@startodel/core";
import { z } from "zod";
import { toolDescription, toolGroups, type ToolName, type ToolProfile } from "./capabilities";
import { advertisedJsonSchema } from "./json-schema";

export type UserData = NonNullable<Awaited<ReturnType<typeof mcpData>>>["data"];
export const id = z.guid();
export const topicProgressResult = z.looseObject({
  id,
  slug: TopicSlug,
  level: MasteryLevel,
});
// Full reads may combine a stale Translation and fallback Terms. Keep every stable id readable.
export const lessonResult = z.looseObject({
  id,
  title: z.string(),
  revision: z.int(),
  terms: z.array(LessonTerm).max(20),
});
export const lessonCardResult = lessonResult.partial({ terms: true });
export const trackRef = z.union([id, TrackSlug]);
export const topicRef = z.union([id, TopicSlug]).describe("Topic Slug or ID in your Topic Catalog");
export const expectedRevision = z.int().positive().optional();
export function exactlyOneOf<Key extends string>(...fields: [Key, Key, ...Key[]]) {
  const choices = new Intl.ListFormat("en", { type: "disjunction" }).format(fields);
  return (input: Partial<Record<Key, string>>, ctx: z.RefinementCtx) => {
    const supplied = fields.filter((field) => input[field] !== undefined);
    if (supplied.length === 1) return;
    const values = supplied.map((field) => `${field} ${JSON.stringify(input[field])}`);
    const received = values.length
      ? `Received ${new Intl.ListFormat("en").format(values)}.`
      : "No selector was supplied.";
    ctx.addIssue({
      code: "custom",
      path: [supplied[0] ?? fields[0]],
      message: `Supply exactly one of ${choices}. ${received}`,
    });
  };
}

export const trackLookup = z
  .strictObject({ trackId: id.optional(), track: trackRef.optional() })
  .superRefine(exactlyOneOf("trackId", "track"));
export const lessonLookup = z
  .strictObject({ id: id.optional(), lessonId: id.optional() })
  .superRefine(exactlyOneOf("id", "lessonId"));

export function catalogKey({ id, slug }: { id?: string; slug?: string }) {
  return id ?? { slug: slug! };
}

export { NonemptyText as title } from "@startodel/core";
export const empty = z.strictObject({});
export const summary = z.string().nullable().optional();
export const limit = z.int().min(1).max(100);

export async function resolveTopic(data: UserData, ref: string) {
  if (id.safeParse(ref).success) {
    const topic = await data.getTopic(ref);
    if (topic) return topic;
  }
  return data.getTopicBySlug(ref);
}

export async function resolveTrack<T>(
  ref: string,
  read: (key: string | { slug: string }) => Promise<T | undefined>,
) {
  if (isUuid(ref)) {
    const track = await read(ref);
    if (track) return track;
  }
  return read({ slug: ref });
}

export async function authoringHint(data: UserData, trackId: string) {
  const authoring = await data.getTrackAuthoring(trackId);
  if (!authoring) return;
  const { emptyTopics, totalTopics, next } = authoring;
  // A new Track, and Topics saved before attach_topics_to_track, both report zero Topics.
  const message =
    totalTopics === 0
      ? "No Topics are attached. Next: call upsert_topics to create Topics or list_topics to reuse them, then attach_topics_to_track."
      : emptyTopics
        ? `${emptyTopics} of ${totalTopics} ${totalTopics === 1 ? "Topic" : "Topics"} ${emptyTopics === 1 ? "has" : "have"} no Lessons. Read teaching-plan via read_guide and use check_teaching_plan before you call create_lesson for ${next[0]!.slug}. Do not finish until emptyTopics is 0, or tell the user which Topics remain and give a continue prompt.`
        : "Every Topic has Lessons. Use get_guide in author mode for this Track. Recheck the saved reading with check_teaching_plan. Follow teaching-review across Topics before grading and check_track.";
  return { ...authoring, message };
}

export function entityUrl(origin: string, collection: "topics" | "lessons" | "grills", id: string) {
  return new URL(`/${collection}/${id}`, origin).href;
}

// These Profile and Track responses have existing clients that compare the Owner field.
const retainsOwner = new Set([
  "get_profile",
  "update_profile",
  "list_tracks",
  "get_track",
  "create_track",
  "update_track",
  "set_track_visibility",
]);
type ToolValue = Record<string, unknown> | unknown[] | null;
function toolResult(name: string, value: ToolValue, isError = false) {
  const text = JSON.stringify(
    value,
    retainsOwner.has(name) ? undefined : (key, field) => (key === "userId" ? undefined : field),
  );
  // Normalize Dates and omitted fields exactly as the legacy JSON text does.
  const json: ToolValue = JSON.parse(text);
  return {
    ...(isError && { isError }),
    content: [{ type: "text" as const, text }],
    ...(json !== null && { structuredContent: Array.isArray(json) ? { items: json } : json }),
  };
}

// MCP requires an object at the schema root. Clients validate structured errors as well
// as successful results, so describe both variants of the existing wire format.
function resultSchema(success: z.ZodObject) {
  const error = z.strictObject({ error: z.string() });
  const result = z.union([success, error]);
  return success
    .partial()
    .extend({ error: error.shape.error.optional() })
    .refine((value) => result.safeParse(value).success)
    .meta({ anyOf: [{ required: z.toJSONSchema(success).required }, { required: ["error"] }] });
}

export type ToolCatalog = Record<
  string,
  { description?: string; inputSchema: object; outputSchema?: object; annotations?: object }
>;

type ListedSchema = {
  "~standard": {
    jsonSchema: {
      input: (params?: { target?: string }) => object;
      output: (params?: { target?: string }) => object;
    };
  };
};

// tools/list converts the schema the SDK stores. Wrap it so that conversion
// matches the catalog hash and omits keywords ChatGPT Apps rejects.
function advertise<T extends z.ZodType>(schema: T, observe?: ObserveValidation): T & ListedSchema {
  const original = schema["~standard"] as unknown as ListedSchema["~standard"] &
    Record<string, unknown>;
  const cache = new Map<"input" | "output", object>();
  const convert = (io: "input" | "output") => {
    const cached = cache.get(io);
    if (cached) return structuredClone(cached);
    const json = advertisedJsonSchema(original.jsonSchema[io]({ target: "draft-2020-12" }));
    if (!json || typeof json !== "object" || Array.isArray(json))
      throw new Error("MCP tool schema must be a JSON object");
    cache.set(io, json);
    return structuredClone(json);
  };
  const standard = {
    ...original,
    ...(observe && { validate: observe(schema["~standard"].validate) }),
    jsonSchema: {
      input: () => convert("input"),
      output: () => convert("output"),
    },
  };
  return new Proxy(schema, {
    get(target, prop, receiver) {
      if (prop === "~standard") return standard;
      return Reflect.get(target, prop, receiver);
    },
  }) as T & ListedSchema;
}

export function registerTools(
  server: McpServer,
  profile: ToolProfile,
  catalog?: ToolCatalog,
  record?: RecordMcpOutcome,
) {
  return function register<Shape extends z.ZodRawShape>(
    name: ToolName,
    description: string,
    inputSchema: z.ZodObject<Shape, z.core.$strict>,
    run: (args: z.output<typeof inputSchema>) => PromiseLike<ToolValue | undefined>,
    annotations?: { readOnlyHint: boolean; destructiveHint?: boolean },
    outputSchema?: z.ZodObject,
  ) {
    // SDK 2.4.0 dispatches tools/call from the same registry as tools/list.
    if (!profile.allows(name)) return;
    const observer =
      record && toolGroups[name] !== "platform" && toolGroups[name] !== "feedback"
        ? observeTool(name, record)
        : undefined;
    const listedInput = advertise(inputSchema, observer?.input);
    const listedOutput = outputSchema && advertise(resultSchema(outputSchema), observer?.output);
    const config = {
      description: toolDescription(profile, name, description),
      inputSchema: listedInput,
      annotations,
      outputSchema: listedOutput,
    };
    if (catalog) {
      catalog[name] = {
        ...config,
        inputSchema: listedInput["~standard"].jsonSchema.input(),
        outputSchema: listedOutput?.["~standard"].jsonSchema.output(),
      };
    }
    server.registerTool<z.ZodObject, typeof listedInput>(name, config, async (args) => {
      function complete(value: ToolValue, error?: "not_found" | "tool_error") {
        const result = toolResult(name, value, !!error);
        observer?.complete(args, error, !!listedOutput, result.structuredContent);
        return result;
      }
      try {
        const value = await run(args);
        if (value !== undefined) return complete(value);
        return complete({ error: "Not found" }, "not_found");
      } catch (error) {
        if (error instanceof BoardConflict) {
          const { code, currentRevision, field } = error;
          return complete({ error: code, currentRevision, field }, "tool_error");
        }
        if (error instanceof RunnerError)
          return complete(
            { error: error.message, retryAfterSeconds: error.retryAfterSeconds },
            "tool_error",
          );
        const message = error instanceof RangeError ? error.message : "Tool operation failed";
        return complete({ error: message }, "tool_error");
      }
    });
  };
}
export type Register = ReturnType<typeof registerTools>;
