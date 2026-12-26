import { readFile, writeFile } from "node:fs/promises";
import { BoardAgentBatch } from "../packages/core/src/board.ts";
import { advertisedJsonSchema } from "../apps/web/server/mcp/json-schema.ts";

// Use the same input conversion as tools/list. A code-mode client can lose
// object unions even though the wire schema and runtime validator have them.
function boardOperationSignatures() {
  const schema = advertisedJsonSchema(
    BoardAgentBatch["~standard"].jsonSchema.input({ target: "draft-2020-12" }),
  );
  const variants = schema.properties.ops.items.oneOf;
  const aliases = new Map();
  function type(value) {
    const alias = aliases.get(JSON.stringify(value));
    if (alias) return alias;
    if (value.const !== undefined) return JSON.stringify(value.const);
    if (value.enum) return value.enum.map((v) => JSON.stringify(v)).join(" | ");
    if (value.oneOf) return value.oneOf.map(type).join(" | ");
    if (value.anyOf) return [...new Set(value.anyOf.map(type))].join(" | ");
    if (value.type === "array") return "Array<" + type(value.items) + ">";
    if (value.type === "null") return "null";
    if (value.type === "object") return fields(value);
    if (["string", "integer", "number", "boolean"].includes(value.type)) return value.type;
    throw new Error("Unrepresented Board field: " + JSON.stringify(value));
  }
  function fields(value, omit) {
    return (
      "{ " +
      Object.entries(value.properties)
        .filter(([name]) => name !== omit)
        .map(([name, v]) => name + (value.required?.includes(name) ? ": " : "?: ") + type(v))
        .join(", ") +
      " }"
    );
  }
  const lines = [];
  function define(name, value) {
    lines.push(name + " = " + type(value));
    aliases.set(JSON.stringify(value), name);
  }
  const content = variants.find((v) => v.properties.op.const === "addNode").properties.content;
  const patch = variants.find((v) => v.properties.op.const === "editNode").properties.content;
  define(
    "Source",
    content.properties.evidence.oneOf.find((v) => v.properties.source).properties.source,
  );
  define("Evidence", content.properties.evidence);
  define("Detail", content.properties.details.items);
  define("Content", content);
  define("ContentPatch", patch);
  lines.push("", ...variants.map((v) => v.properties.op.const + " " + fields(v, "op")));
  return ["```text", ...lines, "```"].join("\n");
}

export async function syncBoardOperationSignatures(path, check) {
  const original = await readFile(path, "utf8");
  const marker = /(<!-- Generated Board signatures -->)\n[\s\S]*?\n(<!-- End Board signatures -->)/;
  if (!marker.test(original)) throw new Error("Missing Board signature markers in " + path);
  const updated = original.replace(marker, (_, start, end) =>
    [start, "", boardOperationSignatures(), "", end].join("\n"),
  );
  if (updated === original) return;
  if (check) throw new Error("Board operation signatures are stale. Run pnpm guide:build.");
  await writeFile(path, updated);
}
