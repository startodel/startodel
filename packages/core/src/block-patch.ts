import { z } from "zod";
import { MAX_EXPECTED_OUTPUT_BYTES } from "./runner.ts";

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*/;

/**
 * Paths in one patch. Enough to correct several fields of one Block,
 * and small enough to validate with the Block schema once.
 */
export const MAX_BLOCK_PATCH_PATHS = 50;

export const BlockPatchSet = z
  .record(z.string().min(1).max(200), z.json())
  .refine((set) => Object.keys(set).length >= 1, "Patch set needs at least one path")
  .refine(
    (set) => Object.keys(set).length <= MAX_BLOCK_PATCH_PATHS,
    `Patch set accepts at most ${MAX_BLOCK_PATCH_PATHS} paths`,
  );
export type BlockPatchSet = z.infer<typeof BlockPatchSet>;

function replacementLimit(path: string) {
  return path === "expectedOutput" ? MAX_EXPECTED_OUTPUT_BYTES : 50_000;
}

export const BlockPatchReplace = z
  .strictObject({
    path: z.string().min(1).max(200),
    find: z.string().min(1).max(MAX_EXPECTED_OUTPUT_BYTES),
    with: z.string().max(MAX_EXPECTED_OUTPUT_BYTES),
    count: z.int().nonnegative().optional(),
  })
  .refine(
    (r) => Math.max(r.find.length, r.with.length) <= replacementLimit(r.path),
    "Replacement exceeds the field limit",
  );
export type BlockPatchReplace = z.infer<typeof BlockPatchReplace>;

/** Dotted names and bracket indexes, such as `markdown` or `questions[1].options[2]`. */
export function parsePatchPath(path: string): Array<string | number> {
  if (path.length === 0 || path.length > 200) throw new RangeError(`Invalid patch path "${path}"`);
  const parts = path.split(".");
  if (parts.some((part) => part.length === 0)) throw new RangeError(`Invalid patch path "${path}"`);
  const tokens: Array<string | number> = [];
  for (const part of parts) {
    const ident = IDENT.exec(part);
    if (!ident || ident.index !== 0) throw new RangeError(`Invalid patch path "${path}"`);
    const name = ident[0];
    if (name === "id") throw new RangeError("Patch cannot change id");
    if (name === "type") throw new RangeError("Patch cannot change type");
    if (name === "__proto__" || name === "constructor" || name === "prototype") {
      throw new RangeError(`Invalid patch path "${path}"`);
    }
    tokens.push(name);
    let rest = part.slice(name.length);
    while (rest.length > 0) {
      const index = /^\[(\d+)\]/.exec(rest);
      const digits = index?.[1];
      const matched = index?.[0];
      if (!matched || digits === undefined || digits.length > 4) {
        throw new RangeError(`Invalid patch path "${path}"`);
      }
      tokens.push(Number(digits));
      rest = rest.slice(matched.length);
    }
  }
  return tokens;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function updatePath(root: unknown, path: string, update: (value: unknown) => unknown) {
  const tokens = parsePatchPath(path);
  let cursor = root;
  for (let i = 0; i < tokens.length - 1; i++) {
    const token = tokens[i]!;
    if (typeof token === "number") {
      if (!Array.isArray(cursor) || token >= cursor.length) {
        throw new RangeError(`Patch path "${path}" does not exist`);
      }
      cursor = cursor[token];
      continue;
    }
    if (!isRecord(cursor) || !Object.hasOwn(cursor, token)) {
      throw new RangeError(`Patch path "${path}" does not exist`);
    }
    cursor = cursor[token];
  }
  const last = tokens[tokens.length - 1]!;
  if (typeof last === "number") {
    if (!Array.isArray(cursor) || last >= cursor.length) {
      throw new RangeError(`Patch path "${path}" does not exist`);
    }
    cursor[last] = update(cursor[last]);
    return;
  }
  if (!isRecord(cursor)) throw new RangeError(`Patch path "${path}" does not exist`);
  Object.defineProperty(cursor, last, {
    value: update(Object.hasOwn(cursor, last) ? cursor[last] : undefined),
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

/**
 * Apply a path set to a copy of one Block. Paths run in key order.
 * A later path sees earlier writes. An array index must already exist.
 * `id` and `type` cannot change. The caller validates the result as a Block.
 */
export function applyBlockPatch(block: unknown, set: BlockPatchSet): unknown {
  const paths = Object.keys(set);
  if (!isRecord(block)) throw new RangeError("Expected a Block");
  const next = structuredClone(block);
  for (const path of paths) updatePath(next, path, () => set[path]);
  if (block.type === "exercise" && Array.isArray(block.steps)) {
    const steps = next.steps;
    if (
      !Array.isArray(steps) ||
      steps.length !== block.steps.length ||
      block.steps.some((step, i) => isRecord(step) && step.id !== steps[i]?.id)
    )
      throw new RangeError(
        "Exercise patches must preserve Step ids and order. Use the update op to change Steps.",
      );
  }
  if (block.type === "quiz" && Array.isArray(block.questions)) {
    const questions = next.questions;
    if (
      !Array.isArray(questions) ||
      questions.length !== block.questions.length ||
      block.questions.some((question, index) => {
        const replacement: unknown = questions[index];
        return (
          isRecord(question) &&
          Array.isArray(question.options) &&
          (!isRecord(replacement) ||
            !Array.isArray(replacement.options) ||
            replacement.options.length !== question.options.length)
        );
      })
    )
      throw new RangeError(
        "Quiz patches must preserve question and option counts. Use the update op to resize a Quiz.",
      );
  }
  return next;
}

/** Replace non-overlapping literal occurrences in one existing string field. */
export function applyBlockReplacement(block: unknown, replacement: BlockPatchReplace): unknown {
  const { path, find, with: value, count = 1 } = BlockPatchReplace.parse(replacement);
  const next = structuredClone(block);
  const optionText =
    isRecord(block) && block.type === "quiz" && /^questions\[\d+\]\.options\[\d+\]$/.test(path);
  updatePath(next, optionText ? path + ".text" : path, (current) => {
    if (typeof current !== "string")
      throw new RangeError(`Patch path "${path}" must name a string`);
    const parts = current.split(find);
    const actual = parts.length - 1;
    if (actual !== count)
      throw new RangeError(
        `Patch path "${path}" has ${actual} occurrence${actual === 1 ? "" : "s"}, expected ${count}`,
      );
    // Bound the allocation before validating the result against its field's own limit.
    const limit = replacementLimit(path);
    if (current.length + actual * (value.length - find.length) > limit)
      throw new RangeError(`Patch path "${path}" would exceed ${limit} characters`);
    return parts.join(value);
  });
  return next;
}
