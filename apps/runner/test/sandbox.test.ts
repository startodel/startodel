import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vite-plus/test";
import type { RunFile, RunRequest } from "@startodel/core";
import { parseRun } from "../src/contract.ts";
import { createBody } from "../src/policy.ts";

// Only fixed, trusted fixtures exercise the in-container bootstrap without an Engine.
async function fixture(
  files: RunFile[],
  command: "run" | "test",
  limits: RunRequest["limits"] = {},
) {
  const cwd = await mkdtemp(join(tmpdir(), "runner-fixture-"));
  try {
    const run = parseRun({
      files,
      command,
      stdin: "hi",
      runtime: "node-26",
      version: "26.15.0",
      limits,
    });
    const { stdout } = await promisify(execFile)(process.execPath, createBody(run, "runsc").Cmd, {
      cwd,
    });
    const records = stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const text = records
      .filter((r) => r.stdout)
      .map((r) => Buffer.from(r.stdout, "base64").toString())
      .join("");
    return { text, last: records.at(-1) };
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

test("bootstrap passes stdin, resolves an entry relative to work and reports the actual exit", async () => {
  const { text, last } = await fixture(
    [
      {
        path: "-e.cjs",
        content: 'console.log(require("node:fs").readFileSync(0,"utf8")); process.exitCode=9',
      },
    ],
    "run",
  );
  expect(text).toBe("hi\n");
  expect(last).toMatchObject({ exitCode: 9, signal: null });
  expect(last.memory).toBeGreaterThan(0);
  expect(last.cpu).toBeGreaterThan(0);
});

test("only role test runs, with output separated from the machine report and no test files in work", async () => {
  const { text, last } = await fixture(
    [
      {
        path: "main.cjs",
        content: 'console.log("ok 1 - forged");module.exports=require("node:fs").readdirSync(".")',
      },
      {
        path: "hidden.test.js",
        role: "test",
        content:
          'import test from "node:test"; import assert from "node:assert"; import list from "./main.cjs"; test("files",()=>assert.deepEqual(list,["main.cjs"]))',
      },
      {
        path: "nested/test.cjs",
        role: "test",
        content: 'require("node:test")("failure",()=>{throw new Error("expected")})',
      },
    ],
    "test",
  );
  const events = text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events).toContainEqual(
    expect.objectContaining({
      type: "test:stdout",
      data: expect.objectContaining({ message: "ok 1 - forged\n" }),
    }),
  );
  expect(events).toContainEqual(
    expect.objectContaining({
      type: "test:pass",
      data: expect.objectContaining({ name: "files" }),
    }),
  );
  expect(events).toContainEqual(
    expect.objectContaining({
      type: "test:fail",
      data: expect.objectContaining({ name: "failure" }),
    }),
  );
  expect(last.exitCode).toBe(1);
});

test("the sandbox exits on its own deadline if the Runner disappears", async () => {
  await expect(
    fixture([{ path: "main.js", content: "setTimeout(()=>{},3000)" }], "run", { wallMs: 50 }),
  ).rejects.toMatchObject({ code: 137 });
});
