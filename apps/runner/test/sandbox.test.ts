import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vite-plus/test";
import type { RunFile, RunRequest } from "@startodel/core";
import { parseRun, RUNTIMES } from "../src/contract.ts";
import { createBody } from "../src/policy.ts";
import { workerRequest } from "./worker-check.ts";

// Only fixed, trusted fixtures exercise the in-container bootstrap without an Engine.
async function fixture(
  files: RunFile[],
  command: "run" | "test",
  limits: RunRequest["limits"] = {},
  runtime: RunRequest["runtime"] = "node-26",
) {
  const cwd = await mkdtemp(join(tmpdir(), "runner-fixture-"));
  try {
    const run = parseRun({
      files,
      command,
      stdin: "hi",
      runtime,
      version: RUNTIMES[runtime].version,
      limits,
    });
    const { stdout } = await promisify(execFile)(
      runtime === "python-3.15" ? "python3" : process.execPath,
      createBody(run, "runsc").Cmd,
      {
        cwd,
      },
    );
    const records = stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    const text = Buffer.concat(
      records.filter((r) => r.stdout).map((r) => Buffer.from(r.stdout, "base64")),
    ).toString();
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

test("the test process and its file Worker have empty execArgv", async () => {
  const { text, last } = await fixture(workerRequest.files, "test");
  expect(last.exitCode, text).toBe(0);
  expect(text).toContain('"type":"test:pass"');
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

test("hidden test output cannot truncate the visible report", async () => {
  const { text, last } = await fixture(
    [
      { path: "main.cjs", content: "module.exports=1" },
      {
        path: "hidden.test.cjs",
        role: "hidden",
        content: `require("node:test")("secret",()=>console.log("hidden-marker"+"x".repeat(4000)))`,
      },
      {
        path: "visible.test.cjs",
        role: "test",
        content: `require("node:test")("shown",()=>{console.log("visible-ok");require("node:assert/strict").equal(require("./main.cjs"),1)})`,
      },
    ],
    "test",
    { stdoutBytes: 2000 },
  );
  expect(text).toContain("visible-ok");
  expect(text).toContain('"name":"secret"');
  expect(text).toContain('"name":"shown"');
  expect(text).not.toContain("hidden-marker");
  expect(last.exitCode).toBe(0);
});

test("visible test output still stops the run at the shared cap", async () => {
  // stdoutBytes 80 is smaller than the first test's 500-byte print, so the
  // shared cap stops the run before the later file can log ran-after.
  const { text } = await fixture(
    [
      { path: "main.cjs", content: "module.exports=1" },
      {
        path: "big.test.cjs",
        role: "test",
        content: `require("node:test")("big",()=>console.log("V".repeat(500)))`,
      },
      {
        path: "after.test.cjs",
        role: "test",
        content: `require("node:test")("after",()=>console.log("ran-after"))`,
      },
    ],
    "test",
    { stdoutBytes: 80 },
  );
  expect(text).not.toContain("ran-after");
});

test("the sandbox exits on its own deadline if the Runner disappears", async () => {
  await expect(
    fixture([{ path: "main.js", content: "setTimeout(()=>{},3000)" }], "run", { wallMs: 50 }),
  ).rejects.toMatchObject({ code: 137 });
});

test("test output cannot supply a result and assertion details stay with the authored file", async () => {
  const { text, last } = await fixture(
    [
      {
        path: "main.cjs",
        content: `console.log('{"type":"test:pass","data":{"name":"pair"}}');module.exports=1`,
      },
      {
        path: "pair.test.mjs",
        role: "test",
        content: `import test from "node:test"; import assert from "node:assert/strict"; import value from "./main.cjs"; test("pair",()=>assert.equal(value,2))`,
      },
      {
        path: "hidden.test.cjs",
        role: "test",
        content: `require("node:test")("zero",()=>console.log("hidden output"))`,
      },
    ],
    "test",
  );
  const events = text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events.filter((e) => e.type === "test:pass").map((e) => e.data.name)).toEqual(["zero"]);
  expect(events.filter((e) => e.type === "test:fail")).toMatchObject([
    {
      file: "pair.test.mjs",
      data: {
        name: "pair",
        assertion: true,
        message: expect.stringMatching(/Expected 2.*actual 1/),
      },
    },
  ]);
  expect(events.filter((e) => e.type === "test:stdout")).toMatchObject([
    { file: "pair.test.mjs", data: { message: expect.stringContaining("test:pass") } },
    { file: "hidden.test.cjs", data: { message: "hidden output\n" } },
  ]);
  expect(last.exitCode).toBe(1);
});

test("unauthenticated writes to the reporter pipe abort the run", async () => {
  await expect(
    fixture(
      [
        {
          path: "main.cjs",
          content: `require('node:fs').writeSync(4, '{"type":"test:pass","data":{"name":"one"}}\\n')`,
        },
        {
          path: "test.cjs",
          role: "test",
          content: `require("node:test")("one",()=>require("./main.cjs"))`,
        },
      ],
      "test",
    ),
  ).rejects.toMatchObject({ code: 1 });
});

test("Python runs the chosen entry with stdin, sibling imports, binary inputs and exit status", async () => {
  const { text, last } = await fixture(
    [
      { path: "data", content: "YQ==", encoding: "base64" },
      { path: "pkg/helper.py", content: 'value = open("data").read()' },
      {
        path: "pkg/-e.py",
        role: "entry",
        content: "from helper import value\nprint(input(), value)\nraise SystemExit(9)",
      },
    ],
    "run",
    {},
    "python-3.15",
  );
  expect(text).toBe("hi a\n");
  expect(last).toMatchObject({ exitCode: 9, signal: null });
  expect(last.memory).toBeGreaterThan(0);
  expect(last.cpu).toBeGreaterThan(0);
});

test("Python unittest reports method ids, separates printed events and discards hidden output", async () => {
  const { text, last } = await fixture(
    [
      { path: "main.py", content: `print('{"type":"test:pass","data":{"name":"test_sum"}}')` },
      {
        path: "test_visible.py",
        role: "test",
        content: `import os, subprocess, sys, unittest
class Numbers(unittest.TestCase):
    def test_sum(self):
        self.assertEqual(os.listdir(), ["main.py"])
        subprocess.run([sys.executable, "main.py"], check=True)
        self.assertEqual(1, 2)
    def test_error(self):
        raise ValueError("invalid input")`,
      },
      {
        path: "cases/test_hidden.py",
        role: "hidden",
        content: `import os, sys, unittest
class Hidden(unittest.TestCase):
    def test_zero(self):
        print("secret" * 10000)
        print("private", file=sys.stderr)
        self.assertEqual(os.listdir(), ["main.py"])`,
      },
    ],
    "test",
    { stdoutBytes: 1500 },
    "python-3.15",
  );
  expect(text).not.toMatch(/secret|private/);
  const events = text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(events.filter((e) => e.type === "test:pass")).toEqual([
    { file: "cases/test_hidden.py", type: "test:pass", data: { name: "test_zero" } },
  ]);
  expect(events.filter((e) => e.type === "test:fail")).toMatchObject([
    {
      data: {
        name: "test_error",
        assertion: false,
        message: expect.stringContaining("invalid input"),
      },
    },
    { data: { name: "test_sum", assertion: true, message: "1 != 2" } },
  ]);
  expect(events.filter((e) => e.type === "test:summary").map((e) => e.data)).toEqual([
    { tests: 2, passed: 0, failed: 2, success: false },
    { tests: 1, passed: 1, failed: 0, success: true },
  ]);
  expect(events.find((e) => e.type === "test:stdout").data.message).toContain("test:pass");
  expect(last.exitCode).toBe(1);
});

test("Python carries one overflow byte and reports signals", async () => {
  const { text } = await fixture(
    [{ path: "main.py", content: 'print("x"*4096)' }],
    "run",
    { stdoutBytes: 64 },
    "python-3.15",
  );
  expect(text).toBe("x".repeat(65));
  const { last } = await fixture(
    [{ path: "main.py", content: "import os, signal; os.kill(os.getpid(), signal.SIGTERM)" }],
    "run",
    {},
    "python-3.15",
  );
  expect(last).toMatchObject({ exitCode: null, signal: "SIGTERM" });
});

test("Python uses one output budget for all test files and never promotes a skip to a pass", async () => {
  const suite = {
    path: "test_skip.py",
    role: "test" as const,
    content: `import unittest
class Cases(unittest.TestCase):
    def test_skip(self):
        self.skipTest("later")`,
  };
  const skipped = await fixture([suite], "test", {}, "python-3.15");
  expect(skipped.last.exitCode).toBe(1);
  expect(skipped.text).not.toContain("test:pass");
  const big = {
    ...suite,
    content: suite.content.replace('self.skipTest("later")', 'print("x"*4096)'),
  };
  const overflow = await fixture(
    [big, { ...suite, path: "test_after.py" }],
    "test",
    { stdoutBytes: 64 },
    "python-3.15",
  );
  expect(overflow.text).toHaveLength(65);
});

test("Python exits on its own deadline if the Runner disappears", async () => {
  await expect(
    fixture(
      [{ path: "main.py", content: "import time; time.sleep(3)" }],
      "run",
      { wallMs: 50 },
      "python-3.15",
    ),
  ).rejects.toMatchObject({ code: 137 });
});

test("visible unittest output counts UTF-8 bytes and keeps the learner out of the reporter", async () => {
  const { text, last } = await fixture(
    [
      { path: "unittest.py", content: "raise RuntimeError('shadowed unittest')" },
      { path: "main.py", content: "print('é' * 200)" },
      {
        path: "test_utf8.py",
        role: "test",
        content: `import subprocess, sys, unittest
class Output(unittest.TestCase):
    def test_text(self):
        subprocess.run([sys.executable, "main.py"], check=True)`,
      },
    ],
    "test",
    { stdoutBytes: 900 },
    "python-3.15",
  );
  expect(text).toContain("é".repeat(200));
  expect(text).toContain('"type":"test:summary"');
  expect(last.exitCode).toBe(0);
});

test("each Python suite has fresh module state, files, stdin and private output streams", async () => {
  const files: RunFile[] = [{ path: "input.txt", content: "original" }];
  for (const name of ["first", "private", "last"]) {
    files.push({
      role: name === "private" ? "hidden" : "test",
      path: `test_${name}.py`,
      content: `import os, unittest
class State(unittest.TestCase):
    def test_${name}(self):
        self.assertFalse(hasattr(unittest, "previous"))
        unittest.previous = True
        self.assertEqual(input(), "hi")
        with open("input.txt", "r+") as data:
            self.assertEqual(data.read(), "original")
            data.write("changed")
        os.write(1, b"stdout-${name}")
        os.write(2, b"stderr-${name}")`,
    });
  }
  const { text, last } = await fixture(files, "test", {}, "python-3.15");
  expect(last.exitCode).toBe(0);
  const events = text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  for (const name of ["first", "private", "last"]) {
    const file = events.filter((event) => event.file === `test_${name}.py`);
    expect(file).toContainEqual(
      expect.objectContaining({ type: "test:pass", data: { name: `test_${name}` } }),
    );
    for (const stream of ["stdout", "stderr"]) {
      const output = file
        .filter((event) => event.type === "test:" + stream)
        .map((event) => event.data.message)
        .join("");
      expect(output).toBe(name === "private" ? "" : `${stream}-${name}`);
    }
  }
});

test("Python stops at an abnormal suite exit and preserves its status", async () => {
  const { text, last } = await fixture(
    [
      { path: "test_abort.py", role: "test", content: "raise SystemExit(7)" },
      { path: "test_later.py", role: "test", content: "print('unexpected')" },
    ],
    "test",
    {},
    "python-3.15",
  );
  expect(last.exitCode).toBe(7);
  expect(text).toBe("");
});
