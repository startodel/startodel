import { expect, test } from "vite-plus/test";
import {
  Block,
  BlockInput,
  BlockUpdatePayload,
  overlayPublicBlocks,
  untranslatedBlockIds,
  BlockPatchSet,
  applyBlockPatch,
  applyBlockReplacement,
  applyLessonTranslation,
  blockHash,
  compareExpectedOutput,
  type RunResult,
  lessonEffort,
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

test("only runnable Code Blocks accept a mode and omitted modes preserve existing Block Hashes", () => {
  const program = { ...single, ...run };
  const original = Block.parse(program);
  expect(blockHash(original)).toBe(
    "6ef8cc1b821b94c367b0220a59ed8f3933641418314ac153b4978157cab5b0ce",
  );
  expect(blockHash(Block.parse({ ...program, prediction: "What prints?" }))).toBe(
    "28f54f05dde3fa8f4dd20a2adbd03dd580f3e11797ade194581a862ccdeeda98",
  );
  for (const mode of ["predict-output", "run-only", "edit-code"]) {
    expect(BlockInput.parse({ ...program, mode })).toEqual({ ...program, mode });
    expect(blockHash(Block.parse(applyBlockPatch(original, { mode })))).not.toBe(
      blockHash(original),
    );
  }
  expect(BlockInput.safeParse({ ...group, mode: "guess" }).success).toBe(false);
  expect(BlockInput.safeParse({ ...single, mode: "run-only" }).error?.issues[0]?.path).toEqual([
    "mode",
  ]);
});

test("one nonblank Prediction of up to 500 characters belongs to a runnable example", () => {
  for (const program of [{ ...single, ...run }, group]) {
    const input = { ...program, prediction: "x".repeat(500) };
    expect(BlockInput.parse(input)).toEqual(input);
    expect(Block.parse(input)).toEqual(input);
    for (const prediction of ["", " \n ", "x".repeat(501), { prompt: "What prints?" }])
      expect(BlockInput.safeParse({ ...program, prediction }).success).toBe(false);
    for (const runnable of [undefined, false])
      expect(
        Block.safeParse({ ...input, runnable, runtime: undefined }).error?.issues[0]?.path,
      ).toEqual(["prediction"]);
  }
});

test("patching a Prediction changes the Block Hash and counts the question once as prose", () => {
  const original = Block.parse({ ...group, title: "Sum", explanation: "Two files" });
  const block = Block.parse(applyBlockPatch(original, { prediction: "What prints?" }));
  expect(blockHash(block)).not.toBe(blockHash(original));
  expect(lessonSizeMetrics([block])).toEqual({
    blocks: 1,
    codeBlocks: 1,
    textChars: 24,
    codeChars: 51,
  });
  expect(lessonTextLength([block])).toBe(24);
  const intro = { type: "theory", markdown: "word ".repeat(196) };
  expect(lessonEffort([intro, block])).toEqual({ minutes: 2, questions: 0 });
  const edited = Block.parse(
    applyBlockReplacement(block, {
      path: "prediction",
      find: "What",
      with: "Which value",
    }),
  );
  expect(blockHash(edited)).not.toBe(blockHash(block));
  expect(lessonEffort([intro, edited]).minutes).toBe(3);
});

test("Expected Output preserves complete stdout only on runnable Blocks within the byte limit", () => {
  for (const program of [{ ...single, ...run }, group]) {
    for (const expectedOutput of ["", " 42 \r\n", "a".repeat(65536), "é".repeat(32768)]) {
      const input = { ...program, expectedOutput };
      expect(BlockInput.parse(input)).toEqual(input);
      expect(Block.parse(input)).toEqual(input);
    }
    for (const expectedOutput of [null, 42, "a".repeat(65537), "é".repeat(32769)])
      expect(BlockInput.safeParse({ ...program, expectedOutput }).success).toBe(false);
  }
  for (const runnable of [undefined, false])
    expect(BlockInput.safeParse({ ...single, runnable, expectedOutput: "" }).success).toBe(false);
});

test("Expected Output patches change the Block Hash without spending either Lesson budget", () => {
  const original = Block.parse(group);
  const block = Block.parse(applyBlockPatch(original, { expectedOutput: "42\n" }));
  expect(blockHash(block)).not.toBe(blockHash(original));
  const changed = Block.parse(
    applyBlockReplacement(block, {
      path: "expectedOutput",
      find: "42",
      with: "x".repeat(65535),
    }),
  );
  expect(blockHash(changed)).not.toBe(blockHash(block));
  expect(lessonSizeMetrics([changed])).toEqual({
    blocks: 1,
    codeBlocks: 1,
    codeChars: 51,
    textChars: 0,
  });
});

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

test("Node accepts only JavaScript and TypeScript as a single file or a group", () => {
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

test("a translated Code Block may repeat any subset of the original program fields", () => {
  const one = { ...single, ...run, mode: "run-only" };
  const text = { id: "sample", type: "code", title: "Output" };
  const paths = files.map(({ path }) => ({ path }));
  for (const [program, partials] of [
    [
      one,
      [
        { code: one.code },
        { language: one.language },
        { runnable: true },
        { runtime: one.runtime },
        { mode: one.mode },
      ],
    ],
    [
      group,
      [
        { entry: group.entry },
        { files: paths },
        { files: [files[0], paths[1]], runtime: group.runtime },
      ],
    ],
  ] as const) {
    const original = Block.parse(program);
    for (const fields of [{}, ...partials, program]) {
      const input = { ...text, ...fields };
      const parsed = BlockUpdatePayload.parse(input);
      expect(parsed).toEqual(input);
      const overlay = validateBlockTranslation(original, parsed);
      expect(overlay).toEqual({ type: "code", title: text.title });
      expect(applyLessonTranslation([original], { sample: overlay })).toEqual([
        { ...program, ...text },
      ]);
    }
  }
  for (const fields of [
    { code: one.code, files: paths },
    { code: one.code, entry: group.entry },
    { notes: [{ line: 1, text: "Print" }], files: paths },
    { files: [{ ...files[0], notes: [{ line: 2, text: "Missing" }] }, paths[1]] },
    { language: "js", expectedOutput: "42\n" },
    { runtime: "unknown" },
    { mode: "custom" },
    { runnable: "true" },
  ])
    expect(BlockUpdatePayload.safeParse({ ...text, ...fields }).success).toBe(false);

  const block = Block.parse(one);
  for (const fields of [
    { entry: group.entry },
    { files: paths },
    { code: one.code + "\n" },
    { language: "ts" },
    { mode: "edit-code" },
  ]) {
    const input = BlockUpdatePayload.parse({ ...text, ...fields });
    expect(() => validateBlockTranslation(block, input)).toThrow(/Translation cannot change/);
  }
  for (const input of [
    { ...text, language: "js", ...run },
    { ...group, files: paths },
  ]) {
    expect(BlockUpdatePayload.safeParse(input).success).toBe(true);
    expect(BlockInput.safeParse(input).success).toBe(false);
    expect(Block.safeParse(input).success).toBe(false);
  }
});

test("translations and public readers keep the original files, entry, runtime and mode", () => {
  const program = { ...group, mode: "run-only" };
  const block = Block.parse(program);
  const text = { type: "code", title: "Задача", explanation: "Два файла" };
  const overlay = validateBlockTranslation(block, { ...program, ...text });
  expect(overlay).toEqual(text);
  const reorderedKeys = files.map(({ path, code }) => ({ code, path }));
  expect(validateBlockTranslation(block, { ...text, files: reorderedKeys })).toEqual(text);
  expect(validateBlockTranslation(block, text)).toEqual(text);
  const [presented] = applyLessonTranslation([block], { sample: overlay });
  expect(publicLessonBlock(presented!)).toEqual({ ...program, ...text });
  for (const change of [
    { code: "1" },
    { files: files.toReversed() },
    { files: [{ path: "a.js", code: "1" }, files[1]] },
    { entry: files[0]!.path },
    { language: "ts" },
    { runnable: false },
    { runtime: "other" },
    { mode: "edit-code" },
  ])
    expect(() => validateBlockTranslation(block, change)).toThrow(/Translation cannot change/);
});

test("both readers use the translated Prediction only for its original program, even without notes", () => {
  const prompt = { type: "code", prediction: "Что выведет программа?" };
  const input = BlockUpdatePayload.parse(prompt);
  for (const program of [{ ...single, ...run }, group]) {
    const visible = { ...program, prediction: "What prints?" };
    const block = Block.parse({ ...visible, expectedOutput: "42\n" });
    if (block.type !== "code") throw new Error("Expected a Code Block");
    const overlay = validateBlockTranslation(block, input);
    expect(overlay).toEqual({ ...prompt, sourceHash: blockHash(block) });
    const overlays = { sample: overlay };
    expect(untranslatedBlockIds([block], overlays, "up_to_date")).toEqual([]);
    expect(applyLessonTranslation([block], overlays)).toEqual([{ ...block, ...prompt }]);
    expect(overlayPublicBlocks([block], overlays)).toEqual([{ ...visible, ...prompt }]);
    const changed = { ...block, prediction: "What prints first?" };
    expect(applyLessonTranslation([changed], overlays, true)).toEqual([changed]);
    expect(overlayPublicBlocks([changed], overlays, true)[0]).toMatchObject({
      prediction: "What prints first?",
    });
    expect(() => validateBlockTranslation(Block.parse(program), input)).toThrow(/prediction/);
    expect(() => validateBlockTranslation(block, { prediction: " " })).toThrow();
  }
});

test("Translations inherit Expected Output for hashing but cannot supply it or show it to learners", () => {
  const block = Block.parse({
    ...single,
    ...run,
    expectedOutput: "42\n",
    notes: [{ line: 1, text: "Print" }],
  });
  if (block.type !== "code") throw new Error("Expected code");
  const text = { notes: [{ line: 1, text: "Display" }] };
  for (const expectedOutput of ["42\n", "other"])
    expect(() => validateBlockTranslation(block, { ...text, expectedOutput })).toThrow(
      /expectedOutput/,
    );
  const overlays = { sample: validateBlockTranslation(block, text) };
  const [presented] = applyLessonTranslation([block], overlays);
  expect(presented).toEqual({ ...block, ...text });
  expect(publicLessonBlock(presented!)).not.toHaveProperty("expectedOutput");
  expect(overlayPublicBlocks([block], overlays)).toEqual([{ ...single, ...run, ...text }]);
  const changed = { ...block, expectedOutput: "42" };
  expect(applyLessonTranslation([changed], overlays)).toEqual([changed]);
});

const finished: RunResult = {
  status: "ok",
  stdout: "",
  stderr: "",
  exitCode: 0,
  signal: null,
  stdoutTruncated: false,
  stderrTruncated: false,
  time: { wall: 1, cpu: 1 },
  memory: 0,
};

test("compare complete stdout and show the first differing line including its terminator", () => {
  const compare = (expected: string, stdout: string) =>
    compareExpectedOutput(expected, { ...finished, stdout });
  for (const text of ["", " a\r\nb\n"]) expect(compare(text, text)).toEqual({ status: "match" });
  expect(compare("a\nb\n", "a\nc\n")).toEqual({
    status: "mismatch",
    diff: 'Line 2, expected "b\\n", actual "c\\n"',
  });
  expect(compare("a\n", "a")).toEqual({
    status: "mismatch",
    diff: 'Line 1, expected "a\\n", actual "a"',
  });
  expect(compare("", "\n")).toEqual({
    status: "mismatch",
    diff: 'Line 1, expected "", actual "\\n"',
  });
  const prefix = "x".repeat(60000);
  const mismatch = compare(prefix + "A", prefix + "B" + "\x01".repeat(5000));
  expect(mismatch).toMatchObject({ status: "mismatch", diff: expect.stringMatching(/A.*B/) });
  expect(JSON.stringify(mismatch).length).toBeLessThan(512);
});

test("only complete runs are comparable, even when a program exits nonzero", () => {
  const failed = { ...finished, exitCode: 2 };
  expect(compareExpectedOutput("", failed)).toEqual({ status: "match", exitCode: 2 });
  expect(compareExpectedOutput("x", failed)).toMatchObject({ status: "mismatch", exitCode: 2 });
  const incomplete = [
    [{ status: "timeout" }, "timeout"],
    [{ status: "memory_limit" }, "memory_limit"],
    [{ status: "error" }, "error"],
    [{ status: "output_limit" }, "output_limit"],
    [{ stdoutTruncated: true }, "stdout_truncated"],
    [{ stderrTruncated: true }, "stderr_truncated"],
    [{ exitCode: null }, "no_exit_code"],
    [{ signal: "SIGKILL" }, "signal"],
  ] as const;
  for (const [partial, reason] of incomplete)
    expect(compareExpectedOutput("x", { ...finished, ...partial })).toEqual({
      status: "not_verified",
      reason,
    });
  expect(
    compareExpectedOutput("x", {
      ...finished,
      status: "timeout",
      exitCode: null,
      signal: "SIGKILL",
      stdoutTruncated: true,
    }),
  ).toEqual({ status: "not_verified", reason: "timeout" });
  expect(compareExpectedOutput("x", { ...finished, exitCode: null, signal: "SIGTERM" })).toEqual({
    status: "not_verified",
    reason: "signal",
  });
  expect(
    compareExpectedOutput("x", {
      ...finished,
      stdoutTruncated: true,
      stderrTruncated: true,
    }),
  ).toEqual({ status: "not_verified", reason: "stdout_truncated" });
});

test("Code Notes address displayed lines of their own file, with an inclusive end", () => {
  const note = { line: 1, text: "**Print** the result." };
  const range = { from: 2, to: 3, text: "Read the blank line and the last value." };
  const annotated = { ...single, code: "a\r\n\r\nb\r\n", notes: [range, note] };
  expect(BlockInput.parse(annotated)).toEqual(annotated);
  expect(Block.parse({ ...single, notes: [{ ...range, from: 1, to: 1 }] })).toBeDefined();
  for (const [invalid, field] of [
    [{ ...note, line: 0 }, "line"],
    [{ ...note, line: 1.5 }, "line"],
    [{ ...range, from: 0 }, "from"],
    [{ ...range, to: 1 }, "to"],
    [{ ...range, to: 4 }, "to"],
    [{ ...note, line: 4 }, "line"],
  ] as const) {
    const result = BlockInput.safeParse({ ...annotated, notes: [note, invalid] });
    expect(result.error?.issues[0]?.path).toEqual(["notes", 1, field]);
  }
  const badFile = { ...files[1], code: "x\n", notes: [note, { ...note, line: 2 }] };
  const result = Block.safeParse({ ...group, files: [files[0], badFile] });
  expect(result.error?.issues[0]).toMatchObject({
    path: ["files", 1, "notes", 1, "line"],
    message: expect.stringMatching(/main\.js.*notes\[1\].*1/),
  });
  for (const invalid of [
    { ...note, text: "  " },
    { ...note, text: "x".repeat(501) },
    { ...range, line: 1 },
    { ...note, extra: true },
    { from: 1, text: "x" },
    { line: "1", text: "x" },
  ]) {
    expect(BlockInput.safeParse({ ...single, notes: [invalid] }).success).toBe(false);
    const invalidFile = { ...badFile, notes: [note, invalid] };
    const error = BlockInput.safeParse({ ...group, files: [files[0], invalidFile] }).error;
    expect(error?.issues[0]?.message).toMatch(/main\.js.*notes\[1\]/);
  }
  expect(BlockInput.safeParse({ ...group, notes: [] }).error?.issues[0]?.path).toEqual(["notes"]);
  const ten = Array(10).fill({ ...note, text: "x".repeat(500) });
  const first = { ...files[0], notes: ten };
  const second = { ...files[1], notes: ten };
  expect(BlockInput.safeParse({ ...group, files: [first, second] }).success).toBe(true);
  expect(
    BlockInput.safeParse({ ...group, files: [first, { ...second, notes: [...ten, note] }] }).error
      ?.issues[0]?.path,
  ).toEqual(["files", 1, "notes"]);
  expect(
    BlockInput.safeParse({ ...single, notes: [...ten, ...ten, note] }).error?.issues[0]?.path,
  ).toEqual(["notes"]);
});

test("Code Notes contribute prose once, and changing their text or anchor invalidates the Block Hash", () => {
  const notes = [{ line: 1, text: "Read" }];
  const block = Block.parse({
    ...group,
    title: "Sum",
    explanation: "Two files",
    files: [
      { ...files[0], notes },
      { ...files[1], notes: [{ from: 1, to: 1, text: "Write" }] },
    ],
  });
  expect(lessonSizeMetrics([block])).toEqual({
    blocks: 1,
    codeBlocks: 1,
    textChars: 21,
    codeChars: 51,
  });
  expect(lessonTextLength([{ ...single, notes, explanation: "Start" }])).toBe(9);
  for (const set of [
    { "files[0].notes[0].text": "Other" },
    { "files[0].notes": [{ from: 1, to: 1, text: "Read" }] },
  ])
    expect(blockHash(Block.parse(applyBlockPatch(block, BlockPatchSet.parse(set))))).not.toBe(
      blockHash(block),
    );
});

test("both readers inherit source and anchors and fall back to original annotations on a hash mismatch", () => {
  const notes = [
    { line: 1, text: "Read" },
    { from: 1, to: 2, text: "Write" },
  ];
  const translated = [
    { line: 1, text: "Load" },
    { from: 1, to: 2, text: "Save" },
  ];
  const program = {
    ...group,
    explanation: "Start",
    files: [files[0], { ...files[1], code: "a\nb", notes }],
  };
  const block = Block.parse(program);
  const input = {
    type: "code",
    explanation: "Begin",
    files: [{ path: "lib/value.js" }, { path: "main.js", notes: translated }],
  };
  const overlay = validateBlockTranslation(block, BlockUpdatePayload.parse(input));
  const overlays = { sample: overlay };
  const expected = {
    ...program,
    explanation: "Begin",
    files: [files[0], { ...program.files[1], notes: translated }],
  };
  expect(validateBlockTranslation(block, expected)).toEqual(overlay);
  expect(JSON.stringify(overlay)).not.toContain("a\\nb");
  if (block.type !== "code") throw new Error("Expected a Code Block");
  for (const read of [applyLessonTranslation, overlayPublicBlocks]) {
    expect(read([block], overlays)).toEqual([expected]);
    for (const original of [
      { ...program, files: program.files.toReversed() },
      { ...program, files: [files[0], { ...program.files[1], code: "a\nc" }] },
      { ...program, explanation: "Now" },
    ]) {
      const updated = Block.parse(original);
      if (updated.type !== "code") throw new Error("Expected a Code Block");
      expect(read([updated], overlays, true)).toEqual([original]);
    }
  }
  for (const invalid of [
    { ...input, files: input.files.toReversed() },
    { ...input, files: [input.files[0], { path: "main.js", notes: translated.toReversed() }] },
    { ...input, files: [input.files[0], { path: "main.js", notes: [] }] },
    { ...input, notes },
  ])
    expect(() => validateBlockTranslation(block, invalid)).toThrow(/Translation cannot change/);

  const one = Block.parse({ ...single, code: "a\nb", notes });
  const onlyNotes = { sample: validateBlockTranslation(one, { notes: translated }) };
  expect(untranslatedBlockIds([one], onlyNotes, "up_to_date")).toEqual([]);
  expect(applyLessonTranslation([one], onlyNotes)).toEqual([{ ...one, notes: translated }]);
  expect(() =>
    validateBlockTranslation(one, { notes: [{ line: 2, text: "Read" }, notes[1]] }),
  ).toThrow(/notes\[0\]/);
});

test("Python examples match the language, runtime id and .py entry", () => {
  const block = {
    ...single,
    language: "python",
    code: "print(42)",
    runnable: true,
    runtime: "python-3.15",
  };
  const group = {
    ...block,
    language: "py",
    code: undefined,
    entry: "lib/main.py",
    files: [
      { path: "lib/main.py", code: "print(42)" },
      { path: "data.txt", code: "42" },
    ],
  };
  expect(Block.parse(block)).toEqual(block);
  expect(BlockInput.parse(group)).toEqual(group);
  for (const invalid of [
    { ...block, runtime: "python:3.15" },
    { ...block, image: "python" },
    { ...block, language: "js" },
    { ...group, entry: "data.txt" },
  ])
    expect(BlockInput.safeParse(invalid).success).toBe(false);
});
