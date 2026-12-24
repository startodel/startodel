import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import {
  CODE_GROUP_FILES,
  MAX_CODE_FILE_LENGTH,
  MAX_CODE_GROUP_LENGTH,
  NODE_RUNTIME,
  RUN_LIMITS,
  RUNTIMES,
} from "@startodel/core";
import {
  RUNTIMES as localRuntimes,
  maxFileLength,
  maxGroupLength,
  maxima,
  parseRun,
} from "../src/contract.ts";

const file = { path: "main.js", content: "console.log(42)" };
const input = { runtime: NODE_RUNTIME.id, version: NODE_RUNTIME.version, stdin: "", files: [file] };

test("local runtimes and limits stay equal to the core contract", () => {
  expect(localRuntimes).toEqual(RUNTIMES);
  expect(maxima).toEqual(RUN_LIMITS);
  expect(maxFileLength).toBe(MAX_CODE_FILE_LENGTH);
  expect(maxGroupLength).toBe(MAX_CODE_GROUP_LENGTH);
});

test("host, Compose and CI pull the exact sandbox images and the Runner builds on the Node pin", () => {
  const script = readFileSync(new URL("../../../ops/runner/images.sh", import.meta.url), "utf8");
  const compose = readFileSync(new URL("../compose.yaml", import.meta.url), "utf8");
  for (const { image } of Object.values(RUNTIMES)) {
    expect(script).toContain("'" + image + "'");
    expect(compose.split("\n")).toContain("    image: " + image);
  }
  expect(readFileSync(new URL("../Dockerfile", import.meta.url), "utf8").split("\n")[0]).toBe(
    "FROM " + NODE_RUNTIME.image,
  );
});

test("a single file defaults to run and each requested limit can only tighten the ceiling", () => {
  expect(parseRun(input).limits).toEqual(RUN_LIMITS);
  const limits = Object.fromEntries(
    Object.keys(RUN_LIMITS).map((key) => [key, Number.MAX_SAFE_INTEGER]),
  );
  expect(parseRun({ ...input, limits })).toMatchObject({ command: "run", limits: RUN_LIMITS });
  expect(parseRun({ ...input, limits: { wallMs: 120, pids: 30 } }).limits).toEqual({
    ...RUN_LIMITS,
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

test("a hidden test is a harness input and is rejected for run", () => {
  const hidden = { ...file, path: "hidden.test.js", role: "hidden" as const };
  expect(parseRun({ ...input, command: "test", files: [file, hidden] }).files[1]).toEqual(hidden);
  expect(() => parseRun({ ...input, files: [hidden] })).toThrow();
});

test("only explicit test inputs select the harness", () => {
  const suite = { ...file, path: "suite.js", role: "test" };
  expect(parseRun({ ...input, command: "test", files: [file, suite] }).command).toBe("test");
  expect(() => parseRun({ ...input, command: "test" })).toThrow();
  expect(() => parseRun({ ...input, files: [suite] })).toThrow();
});

test("the standalone Runner accepts exactly the source limits used for Code Blocks", () => {
  const source = "a".repeat(MAX_CODE_GROUP_LENGTH);
  const files = Array.from({ length: CODE_GROUP_FILES.max }, (_, i) => ({
    path: String(i),
    content: source.slice(i * MAX_CODE_FILE_LENGTH, (i + 1) * MAX_CODE_FILE_LENGTH),
    ...(i ? {} : { role: "entry" }),
  }));
  expect(parseRun({ ...input, files }).files).toEqual(files);
  expect(() => parseRun({ ...input, files: [...files, { ...file, content: "" }] })).toThrow();
  const oversized = { ...file, content: "x".repeat(MAX_CODE_FILE_LENGTH + 1) };
  expect(() => parseRun({ ...input, files: [oversized] })).toThrow();
  files.at(-1)!.content += "x";
  expect(() => parseRun({ ...input, files })).toThrow();
});

test("rejects unknown fields, runtimes, commands and malformed content", () => {
  for (const override of [
    { runtime: "node" },
    { version: "latest" },
    { command: "shell" },
    { image: "custom" },
    { env: { UV_THREADPOOL_SIZE: "1" } },
    { argv: ["--help"] },
    { stdin: 7 },
    { limits: { foo: 3 } },
    { limits: { pids: 0 } },
    { limits: { cpuMs: 0.1 } },
    { limits: { fileBytes: 3 } },
    { files: [] },
    ...[
      { role: "hiddenTest" },
      { content: 3 },
      { encoding: "hex" },
      { encoding: "base64", content: "?!" },
    ].map((f) => ({ files: [{ ...file, ...f }] })),
  ])
    expect(() => parseRun({ ...input, ...override })).toThrow();
});

test("Python accepts only its pinned version, entries and explicit unittest files", () => {
  const request = {
    runtime: "python-3.15",
    version: "3.15.3",
    stdin: "",
    files: [{ path: "main.py", content: "print(42)" }],
    limits: { memoryBytes: 2 ** 30, pids: 12 },
  };
  expect(parseRun(request).limits).toEqual({ ...RUN_LIMITS, pids: 12 });
  const suite = { path: "cases/test_sum.py", role: "test", content: "import unittest" };
  const tests = { ...request, command: "test", files: [...request.files, suite] };
  expect(parseRun(tests).files).toEqual(tests.files);
  for (const change of [
    { version: input.version },
    { runtime: "constructor" },
    { runtime: "node-26" },
    { image: "python:latest" },
    { files: [file] },
    { command: "test", files: [{ ...suite, path: "cases/other.py" }] },
  ])
    expect(() => parseRun({ ...request, ...change })).toThrow();
});
