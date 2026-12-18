const LOCAL_DEF = /^#\/(\$defs|definitions)\/([^/~%]*)$/;
const UNICODE_PROPERTY_ESCAPE = /\\[pP]\{/;
const SCHEMA_VALUE = new Set([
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
const SCHEMA_LIST = new Set(["allOf", "anyOf", "oneOf", "prefixItems"]);
const SCHEMA_MAP = new Set(["dependentSchemas", "patternProperties", "properties"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function defName(ref: string) {
  if (ref === "#") return "#";
  const match = LOCAL_DEF.exec(ref);
  const segment = match?.[2];
  if (segment === undefined) return;
  return segment.replace(/~1/g, "/").replace(/~0/g, "~");
}

/**
 * Shape a Zod JSON Schema for tools/list.
 * z.record advertises key checks as propertyNames, and recursive JSON uses $ref
 * and $defs. ChatGPT Apps rejects those keywords, Unicode property escapes in
 * pattern, and a boolean true subschema. Local references are inlined and a
 * cycle becomes {}. propertyNames is omitted, and a pattern containing \p{ or
 * \P{ is omitted. The Zod schema still checks keys and patterns at runtime.
 * additionalProperties: false is kept. An unresolved $ref is kept so a catalog
 * test can see it.
 */
export function advertisedJsonSchema(schema: unknown): unknown {
  const defs: Record<string, unknown> = {};
  if (isRecord(schema)) {
    if (isRecord(schema.$defs)) Object.assign(defs, schema.$defs);
    if (isRecord(schema.definitions)) Object.assign(defs, schema.definitions);
    defs["#"] = schema;
  }
  const visiting = new Set<string>();

  function walk(node: unknown): unknown {
    if (Array.isArray(node)) return node.map((item) => walk(item));
    if (!isRecord(node)) return node;
    const ref = typeof node.$ref === "string" ? node.$ref : undefined;
    if (ref) {
      const name = defName(ref);
      if (name === undefined || !Object.hasOwn(defs, name)) {
        return { ...walkFields(node), $ref: ref };
      }
      if (visiting.has(name)) return {};
      visiting.add(name);
      try {
        const { $ref: _ref, ...rest } = node;
        const inlined = walk(defs[name]);
        const siblings = walkFields(rest);
        if (Object.keys(siblings).length === 0) return inlined;
        if (!isRecord(inlined)) return siblings;
        return { ...inlined, ...siblings };
      } finally {
        visiting.delete(name);
      }
    }
    return walkFields(node);
  }

  function constrain(value: unknown) {
    const node = walk(value);
    return node === true ? {} : node;
  }

  function walkFields(node: Record<string, unknown>) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === "$defs" || key === "definitions" || key === "propertyNames") continue;
      if (key === "pattern" && typeof value === "string" && UNICODE_PROPERTY_ESCAPE.test(value))
        continue;
      if (SCHEMA_VALUE.has(key)) {
        out[key] = constrain(value);
        continue;
      }
      if (SCHEMA_LIST.has(key) && Array.isArray(value)) {
        out[key] = value.map((item) => constrain(item));
        continue;
      }
      if (SCHEMA_MAP.has(key) && isRecord(value)) {
        const mapped: Record<string, unknown> = {};
        for (const [name, child] of Object.entries(value)) mapped[name] = constrain(child);
        out[key] = mapped;
        continue;
      }
      out[key] = walk(value);
    }
    const properties = out.properties;
    if (!isRecord(properties)) return out;
    for (const [key, value] of Object.entries(properties)) {
      if (isRecord(value) && value["x-mcp-omit"] === true) delete properties[key];
    }
    return out;
  }

  return constrain(schema);
}
