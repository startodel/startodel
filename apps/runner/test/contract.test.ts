import { expect, test } from "vite-plus/test";
import { parseRun, maxima } from "../src/contract.ts";

const file = { path: "main.js", content: "console.log(42)" };
const input = { runtime: "node-26", version: "26.15.0", stdin: "", files: [file] };

test("a single file defaults to run and each requested limit can only tighten the ceiling", () => {
  expect(parseRun(input).limits).toEqual(maxima);
  const limits = Object.fromEntries(
    Object.keys(maxima).map((key) => [key, Number.MAX_SAFE_INTEGER]),
  );
  expect(parseRun({ ...input, limits })).toMatchObject({ command: "run", limits: maxima });
  expect(parseRun({ ...input, limits: { wallMs: 120, pids: 30 } }).limits).toEqual({
    ...maxima,
    wallMs: 120,
    pids: 30,
  });
});

test.each(["", "/", "/x", "c:x", "D:/x", "a\\x", "./x", "a/../x", "a/.", "a//b", "a/", "a\0b"])(
  "rejects unsafe path %j",
  (path) => {
    expect(() => parseRun({ ...input, files: [{ ...file, path }] })).toThrow();
  },
);

test("paths are unique, cannot be directories, and a group needs exactly one entry", () => {
  const entry = { ...file, role: "entry" };
  const worker = { path: "lib/worker.js", encoding: "base64", content: "YQ==" };
  expect(parseRun({ ...input, files: [worker, entry] }).files).toEqual([worker, entry]);
  for (const files of [
    [file, worker],
    [entry, file],
    [entry, { ...worker, role: "entry" }],
    [entry, { ...worker, path: "main.js/b" }],
    [worker, { ...entry, path: "lib" }],
  ]) {
    expect(() => parseRun({ ...input, files })).toThrow();
  }
});

test("only explicit test inputs select the harness", () => {
  const suite = { ...file, path: "suite.js", role: "test" };
  expect(parseRun({ ...input, command: "test", files: [file, suite] }).command).toBe("test");
  expect(() => parseRun({ ...input, command: "test" })).toThrow();
  expect(() => parseRun({ ...input, files: [suite] })).toThrow();
});

test("rejects unknown fields, runtimes, commands, malformed content and oversized groups", () => {
  const group = Array.from({ length: 9 }, (_, i) => ({
    ...file,
    path: String(i),
    content: "a".repeat(12000),
    ...(i ? {} : { role: "entry" }),
  }));
  for (const override of [
    { runtime: "node" },
    { version: "latest" },
    { command: "shell" },
    { image: "custom" },
    { stdin: 7 },
    { limits: { foo: 3 } },
    { limits: { pids: 0 } },
    { limits: { cpuMs: 0.1 } },
    { limits: { fileBytes: 3 } },
    { files: [] },
    { files: group.map((f) => ({ ...f, content: "" })) },
    { files: group.slice(0, 5) },
    { files: [{ ...file, content: "x".repeat(12001) }] },
    ...[
      { role: "hiddenTest" },
      { content: 3 },
      { encoding: "hex" },
      { encoding: "base64", content: "?!" },
    ].map((f) => ({ files: [{ ...file, ...f }] })),
  ])
    expect(() => parseRun({ ...input, ...override })).toThrow();
});
