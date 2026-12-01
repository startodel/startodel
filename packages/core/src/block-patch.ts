import { z } from "zod";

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

function assignPath(root: unknown, path: string, value: unknown) {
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
    cursor[last] = value;
    return;
  }
  if (!isRecord(cursor)) throw new RangeError(`Patch path "${path}" does not exist`);
  Object.defineProperty(cursor, last, {
    value,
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
  for (const path of paths) assignPath(next, path, set[path]);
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
