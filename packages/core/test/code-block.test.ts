import { expect, test } from "vite-plus/test";
import {
  Block,
  BlockInput,
  BlockPatchSet,
  applyBlockPatch,
  applyLessonTranslation,
  blockHash,
  lessonSizeMetrics,
  lessonTextLength,
  publicLessonBlock,
  validateBlockTranslation,
} from "@startodel/core";

const single = { type: "code", id: "sample", language: "js", code: "console.log(42)" };
const run = { runnable: true, runtime: "node-26" };
const files = [
  { path: "lib/value.js", code: "export default 42" },
  { path: "main.js", code: "import value from './lib/value.js'" },
];
const group = { type: "code", id: "sample", language: "js", files, entry: "main.js", ...run };

test("a Code Block has a single source or an ordered group, with an explicit runtime only for Run", () => {
  for (const valid of [single, { ...single, ...run }, { ...single, runnable: false }, group]) {
    expect(BlockInput.parse(valid)).toEqual(valid);
    expect(Block.parse(valid)).toEqual(valid);
  }
  for (const invalid of [
    { ...single, runnable: true },
    { ...single, runtime: "node-26" },
    { ...single, ...run, runnable: false },
    { ...single, ...run, runtime: "node-24" },
    { ...single, code: undefined },
    { ...single, entry: "main.js" },
    { ...group, code: "extra" },
    { ...group, entry: undefined },
    { ...group, entry: "Main.js" },
    { ...group, files: [files[0], { ...files[1], extra: true }] },
  ])
    expect(BlockInput.safeParse(invalid).success).toBe(false);
});

test("only JavaScript and TypeScript can run as a single file or a group", () => {
  for (const block of [{ ...single, ...run }, group]) {
    for (const language of ["javascript", "TypeScript", "mjs", "cts"])
      expect(BlockInput.safeParse({ ...block, language }).success).toBe(true);
    for (const language of ["python", "bash", "jsx", "tsx"])
      expect(() => BlockInput.parse({ ...block, language })).toThrow(/JavaScript or TypeScript/);
  }
  expect(BlockInput.safeParse({ ...single, language: "python" }).success).toBe(true);
});

test("group paths are unique relative files within the Runner path and segment byte limits", () => {
  for (const path of [
    "",
    "/tmp/file",
    "D:test",
    "c:/a",
    "a\\b",
    "a//b",
    "a/",
    ".",
    "./a",
    "a/./b",
    "..",
    "a/../b",
    "a\0b",
    "main.js",
    "main.js/a",
    "я".repeat(128),
    "a/".repeat(512) + "b",
  ]) {
    expect(
      Block.safeParse({ ...group, files: [{ path, code: "x" }, files[1]] }).success,
      path,
    ).toBe(false);
  }
  expect(
    Block.safeParse({ ...group, files: [files[1], { path: "main.js/a", code: "x" }] }).success,
  ).toBe(false);
});

test("source bounds apply to every file and to the group as a whole", () => {
  const withLengths = (...lengths: number[]) => ({
    ...group,
    entry: "0",
    files: lengths.map((length, i) => ({ path: String(i), code: "a".repeat(length) })),
  });
  expect(Block.safeParse({ ...single, code: "a".repeat(12000) }).success).toBe(true);
  expect(Block.safeParse({ ...single, code: "a".repeat(12001) }).success).toBe(false);
  expect(Block.safeParse(withLengths(1)).success).toBe(false);
  expect(Block.safeParse(withLengths(1, 12001)).success).toBe(false);
  expect(Block.safeParse(withLengths(1, 2, 3, 4, 5, 6, 7, 8, 9)).success).toBe(false);
  expect(Block.safeParse(withLengths(12000, 12000, 12000, 12000, 500, 500, 500, 500)).success).toBe(
    true,
  );
  expect(Block.safeParse(withLengths(12000, 12000, 12000, 12000, 2001)).success).toBe(false);
});

test("one group counts prose once and hashes every authored field in file order", () => {
  const block = Block.parse({ ...group, title: "Sum", explanation: "Two files" });
  expect(lessonSizeMetrics([block])).toEqual({
    blocks: 1,
    codeBlocks: 1,
    textChars: 12,
    codeChars: 51,
  });
  expect(lessonTextLength([block])).toBe(12);
  expect(blockHash({ ...block, id: "other" })).toBe(blockHash(block));
  for (const set of [
    { files: files.toReversed() },
    { "files[0].path": "a.js" },
    { "files[1].code": "1" },
    { entry: files[0]!.path },
    { language: "ts" },
    { title: "Other" },
    { explanation: "One" },
  ])
    expect(blockHash(Block.parse(applyBlockPatch(block, BlockPatchSet.parse(set))))).not.toBe(
      blockHash(block),
    );
  expect(blockHash(Block.parse(single))).not.toBe(blockHash(Block.parse({ ...single, ...run })));
});

test("translations and public readers keep the original files, entry and runtime", () => {
  const block = Block.parse(group);
  const text = { type: "code", title: "Задача", explanation: "Два файла" };
  const overlay = validateBlockTranslation(block, { ...group, ...text });
  expect(overlay).toEqual(text);
  const reorderedKeys = files.map(({ path, code }) => ({ code, path }));
  expect(validateBlockTranslation(block, { ...text, files: reorderedKeys })).toEqual(text);
  expect(validateBlockTranslation(block, text)).toEqual(text);
  const [presented] = applyLessonTranslation([block], { sample: overlay });
  expect(publicLessonBlock(presented!)).toEqual({ ...group, ...text });
  for (const change of [
    { code: "1" },
    { files: files.toReversed() },
    { files: [{ path: "a.js", code: "1" }, files[1]] },
    { entry: files[0]!.path },
    { language: "ts" },
    { runnable: false },
    { runtime: "other" },
  ])
    expect(() => validateBlockTranslation(block, change)).toThrow(/Translation cannot change/);
});
