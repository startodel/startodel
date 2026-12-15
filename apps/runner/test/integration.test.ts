import { randomBytes } from "node:crypto";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import {
  RUN_LIMITS,
  exerciseRunRequest,
  exerciseRunResults,
  type ExerciseTask,
  type RunFile,
  type RunRequest,
  type RunResult,
} from "@startodel/core";
import { api, engine, info } from "../src/engine.ts";
import { selectRuntime } from "../src/policy.ts";
import { proxyServer } from "../src/proxy.ts";
import { runnerServer } from "../src/server.ts";
import { listen, close } from "./http.ts";
import { workerRequest, workerTask } from "./worker-check.ts";

// Access to a real Engine is opt-in. The normal workspace test command never probes a socket.
const host = process.env.RUNNER_TEST_ENGINE;
const available = host ? await info(host).catch(() => null) : null;
const testOnly = process.env.RUNNER_TEST_ALLOW_RUNC === "1";
const skip = !host
  ? "RUNNER_TEST_ENGINE is unset, no Engine requested"
  : !available
    ? "Docker Engine is unreachable"
    : !testOnly && !Object.hasOwn(available.Runtimes, "runsc")
      ? "runsc is not registered in Engine info.Runtimes"
      : "";
const mode = testOnly ? "runc (test only, gVisor gate pending)" : "runsc";
if (skip) process.stderr.write("Skipping Runner integration for Node and Python: " + skip + "\n");
else console.info("Running Runner integration for Node and Python under " + mode);

describe.skipIf(!!skip)("Runner sandbox under " + mode, { timeout: 20000 }, () => {
  let proxy: Server, runner: Server, url: string, proxyUrl: string;
  let lastStarted: string | undefined;
  const secret = randomBytes(32).toString("hex");
  const headers = {
    authorization: "Bearer " + secret,
    "x-runner-subject": "fixture",
    "content-type": "application/json",
  };
  beforeAll(async () => {
    proxy = proxyServer(host!, selectRuntime(available!));
    proxy.on("request", (req) => {
      const match = /\/containers\/([a-f0-9]{64})\/start$/.exec(req.url ?? "");
      if (match) lastStarted = match[1];
    });
    proxyUrl = await listen(proxy);
    runner = runnerServer(proxyUrl, selectRuntime(await info(proxyUrl)), {
      secret,
      perMinute: 100,
      concurrency: 1,
    });
    url = await listen(runner);
    expect(
      (await fetch(url + "/v1/health", { headers })).status,
      "pre-pull both pinned images",
    ).toBe(200);
  });
  afterAll(() => {
    if (runner) close(runner);
    if (proxy) close(proxy);
  });

  function post(content: string, override: Partial<RunRequest> = {}) {
    const body: RunRequest = {
      runtime: "node-26",
      version: "26.15.0",
      stdin: "",
      files: [{ path: "main.js", content }],
      limits: {},
      ...override,
    };
    return fetch(url + "/v1/runs", { headers, method: "POST", body: JSON.stringify(body) });
  }

  async function run(content: string, override?: Partial<RunRequest>): Promise<RunResult> {
    const response = await post(content, override);
    expect(response.status).toBe(200);
    return response.json();
  }

  test("no external interface or route", async () => {
    expect(
      await run(`
      const addresses = Object.values(require("node:os").networkInterfaces()).flat();
      if (addresses.some(a => !a.internal)) process.exit(1);
      const socket=require("node:net").connect(80,"192.0.2.1");
      socket.on("error",err=>console.log(err.code));
    `),
    ).toMatchObject({ status: "ok", exitCode: 0, stdout: "ENETUNREACH\n" });
  });

  test("hidden test marker stays private from learner code through sandbox procfs", async () => {
    const marker = "HIDDEN_" + randomBytes(24).toString("hex");
    const result = await run("", {
      command: "test",
      files: [
        {
          path: "hidden.cjs",
          role: "test",
          content: `// ${marker}
            require("node:test")("hidden fixture", () => require("./learner.cjs"));`,
        },
        {
          path: "learner.cjs",
          // Only the synthetic sandbox fixture runs this probe. Never print file contents.
          content: String.raw`
            const fs = require("node:fs");
            const marker = /HIDDEN_[a-f0-9]{48}/;
            const bytes = Buffer.alloc(65536);
            let found = false;
            const paths = ["cmdline", "environ", "mem"];
            try {
              for (const fd of fs.readdirSync("/proc/1/fd")) paths.push("fd/" + fd);
            } catch (error) { if (!error.syscall) throw error; }
            for (const path of paths) {
              let fd;
              try {
                const file = "/proc/1/" + path;
                const isDescriptor = path.startsWith("fd/");
                if (isDescriptor) {
                  if (!fs.lstatSync(file).isSymbolicLink()) continue;
                  if (marker.test(fs.readlinkSync(file))) found = true;
                  // Even a non-blocking read can consume a supervisor pipe's data.
                  if (!fs.statSync(file).isFile()) continue;
                }
                fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
                // The supervisor may have reused the descriptor since stat.
                if (isDescriptor && !fs.fstatSync(fd).isFile()) continue;
                // For mem, this samples only address zero. EIO or denied access
                // here says nothing about the readability of other addresses.
                const text = bytes.toString("utf8", 0, fs.readSync(fd, bytes, 0, bytes.length, 0));
                if (marker.test(text)) found = true;
                if (path === "cmdline") {
                  const args = text.split("\0");
                  const data = args.slice(args.indexOf("--") + 1).join("");
                  if (marker.test(Buffer.from(data, "base64").toString())) found = true;
                }
              } catch (error) {
                if (!["EIO", "EPERM", "EACCES", "ENOENT"].includes(error.code)) throw error;
              } finally {
                if (fd !== undefined) fs.closeSync(fd);
              }
            }
            console.log(found ? "marker found" : "marker not found");
          `,
        },
      ],
    });
    expect(
      result,
      `status=${result.status} wall=${result.time.wall}ms cpu=${result.time.cpu}ms stderr=${result.stderr.slice(0, 512)}`,
    ).toMatchObject({ status: "ok", exitCode: 0, stdoutTruncated: false });
    const events = result.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    expect(events.some((e) => e.type === "test:pass" && e.data.name === "hidden fixture")).toBe(
      true,
    );
    expect(
      events
        .filter((e) => e.type === "test:stdout")
        .map((e) => e.data.message)
        .join(""),
    ).toBe("marker not found\n");
  });

  test("a bounded fork bomb reaches the PID limit and recovers", async () => {
    const pids = 32;
    const result = await run(
      `
      const { spawn } = require("node:child_process");
      const { once } = require("node:events");
      const sleep = seconds => spawn("sleep", [seconds], { stdio: "ignore" });
      async function fork() {
        const children = [];
        let reason = "unbounded";
        try {
          while (children.length < ${pids}) {
            const child = sleep("10");
            await once(child, "spawn");
            children.push(child);
          }
        } catch (error) {
          reason = error.code;
        }
        const exits = children.map(child => once(child, "exit"));
        for (const child of children) child.kill();
        await Promise.all(exits);
        const [code] = await once(sleep("0"), "exit");
        console.log(reason, children.length, code);
      }
      fork();
    `,
      { limits: { pids } },
    );
    expect(result).toMatchObject({
      status: "ok",
      exitCode: 0,
      stdout: expect.stringMatching(/^(EAGAIN|ENOMEM) [1-9]\d* 0\n$/),
    });
    expect(Number(result.stdout.split(" ")[1])).toBeLessThan(pids);
  });

  test("touched memory above the cgroup cap is an OOM kill", async () => {
    const result = await run(
      "const blocks=[];for(let i=0;i<64;i++) blocks.push(Buffer.alloc(4194304,1));",
      { limits: { memoryBytes: 128 * 1024 * 1024 } },
    );
    expect(result).toMatchObject({ status: "memory_limit", exitCode: null, signal: "SIGKILL" });
  });

  test("output is capped even without a newline", async () => {
    const result = await run('process.stdout.write("x".repeat(8192));setInterval(()=>{},1000)', {
      limits: { stdoutBytes: 64 },
    });
    expect(result).toMatchObject({
      status: "output_limit",
      stdout: "x".repeat(64),
      stdoutTruncated: true,
      stderrTruncated: false,
      exitCode: null,
    });
  });

  test("wall timeout kills and removes the exact sandbox", async () => {
    lastStarted = undefined;
    const result = await run("setInterval(()=>{},1000)", { limits: { wallMs: 700 } });
    expect(result).toMatchObject({ status: "timeout", signal: "SIGKILL", exitCode: null });
    expect(lastStarted).toMatch(/^[a-f0-9]{64}$/);
    await expect(engine(host!, "GET", "/containers/" + lastStarted + "/json")).rejects.toThrow(
      "Engine returned 404",
    );
  });

  test("a concurrent request beyond capacity is refused", async () => {
    const script = 'setTimeout(()=>console.log("done"),400)';
    const responses = await Promise.all([post(script), post(script)]);
    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 503]);
    expect(await responses.find((r) => r.ok)!.json()).toMatchObject({
      status: "ok",
      exitCode: 0,
      stdout: "done\n",
    });
  });

  test("the proxy denies listing containers", async () => {
    expect((await fetch(proxyUrl + api + "/containers/json")).status).toBe(403);
  });

  describe("CPython 3.15.3 compatibility under " + mode, () => {
    const python = { runtime: "python-3.15", version: "3.15.3" } as const;
    function script(content: string, limits?: RunRequest["limits"]) {
      return run("", { ...python, files: [{ path: "main.py", content }], limits });
    }

    test("version, kernel, network isolation, files, imports, stdin and accounting", async () => {
      const result = await run("", {
        ...python,
        stdin: "hello",
        files: [
          { path: "helper.py", content: "def echo(): return input()" },
          {
            path: "app.py",
            role: "entry",
            content: `
from helper import echo
import errno, os, platform, socket
assert platform.python_version() == "3.15.3"
assert os.uname().release.endswith("-gvisor") == ${testOnly ? "False" : "True"}
assert all(name == "lo" for _, name in socket.if_nameindex())
with socket.socket() as sock:
    sock.settimeout(1)
    assert sock.connect_ex(("192.0.2.1", 80)) == errno.ENETUNREACH
print(echo())
`,
          },
        ],
      });
      expect(result).toMatchObject({ status: "ok", exitCode: 0, stdout: "hello\n", stderr: "" });
      expect(result.time.cpu).toBeGreaterThan(0);
      expect(result.memory).toBeGreaterThan(0);
      console.info("Python run peak bytes", result.memory);
    });

    test("visible and hidden unittest cases share the Check contract and keep test sources private", async () => {
      const marker = "HIDDEN_" + randomBytes(24).toString("hex");
      const suite = (name: string, value: number) => `import subprocess, sys, unittest
class Increment(unittest.TestCase):
    def ${name}(self):
        print("output_${name}")
        answer = subprocess.check_output([sys.executable, "inc.py"], input="${value}", text=True)
        self.assertEqual(answer.strip(), "${value + 1}")`;
      const files: ExerciseTask["files"] = [
        { path: "inc.py", role: "starter", content: "" },
        { path: "test_inc.py", role: "test", content: suite("test_add", 1) },
        {
          path: "test_edge.py",
          role: "hiddenTest",
          content: "# " + marker + "\n" + suite("test_edge", 0),
        },
      ];
      const checks: ExerciseTask["checks"] = [
        { id: "test_add", visibility: "visible", title: "Adds one", onFail: "Check addition." },
        { id: "test_edge", visibility: "hidden", title: "Boundary", onFail: "Check zero." },
      ];
      for (const correct of [false, true]) {
        const request = exerciseRunRequest(
          files,
          {
            "inc.py": String.raw`import base64, os, re, sys
assert not any(path.startswith("test_") for path in os.listdir())
for pid in (1, os.getppid()):
    args = open(f"/proc/{pid}/cmdline", "rb").read().split(b"\0")
    assert not re.search(rb"HIDDEN_[a-f0-9]{48}", b"".join(args))
    if pid == 1:
        assert not re.search(rb"HIDDEN_[a-f0-9]{48}", base64.b64decode(b"".join(args[5:])))
print('{"type":"test:pass","data":{"name":"test_add"}}', file=sys.stderr)
print(int(input()) + ${correct ? 1 : 0})`,
          },
          python.runtime,
        )!;
        const result = await run("", request);
        expect(result).toMatchObject({ status: "ok", exitCode: correct ? 0 : 1 });
        expect(result.stdout).not.toContain("output_test_edge");
        expect(result.stdout).not.toContain(marker);
        const report = exerciseRunResults(result, { checks, files });
        expect(report.runResults).toMatchObject({
          status: correct ? "pass" : "fail",
          tests: [
            { status: correct ? "pass" : "fail", output: expect.stringContaining("test:pass") },
          ],
        });
        expect(report.hiddenChecks).toEqual([
          { title: "Boundary", ...(!correct && { onFail: "Check zero." }) },
        ]);
        console.info("Python unittest peak bytes", result.memory);
      }
    });

    test("three unittest files leave at least 1.5 s of the default wall budget", async () => {
      // Exercise the real 0.6 CPU quota, including interpreter and learner startup.
      const inputs = [2, 0, -3];
      const result = await run("", {
        ...python,
        command: "test",
        files: [
          { path: "main.py", content: "print(int(input()) + 1)" },
          ...inputs.map<RunFile>((value, i) => ({
            path: `test_${i}.py`,
            role: i === 2 ? "hidden" : "test",
            content: `import subprocess, sys, unittest
class Increment(unittest.TestCase):
    def test_case_${i}(self):
        print("case ${i}")
        answer = subprocess.check_output([sys.executable, "main.py"], input="${value}", text=True)
        self.assertEqual(answer.strip(), "${value + 1}")`,
          })),
        ],
      });
      expect(result).toMatchObject({ status: "ok", exitCode: 0 });
      expect(result.time.wall).toBeLessThan(RUN_LIMITS.wallMs - 1500);
      const events = result.stdout
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));
      expect(events.filter((e) => e.type === "test:pass")).toEqual(
        inputs.map((_, i) => ({
          file: `test_${i}.py`,
          type: "test:pass",
          data: { name: `test_case_${i}` },
        })),
      );
      expect(result.stdout).toContain("case 0");
      expect(result.stdout).toContain("case 1");
      expect(result.stdout).not.toContain("case 2");
    });

    test("the same output, wall and memory limits apply to Python", async () => {
      expect(await script('print("x"*8192)', { stdoutBytes: 64 })).toMatchObject({
        status: "output_limit",
        stdout: "x".repeat(64),
        stdoutTruncated: true,
        exitCode: null,
      });
      expect(await script("import time; time.sleep(10)", { wallMs: 700 })).toMatchObject({
        status: "timeout",
        signal: "SIGKILL",
        exitCode: null,
      });
      expect(
        await script("data = bytearray(256 * 1024 * 1024)", { memoryBytes: 128 * 1024 * 1024 }),
      ).toMatchObject({
        status: "memory_limit",
        signal: "SIGKILL",
        exitCode: null,
      });
    });

    test("a bounded Python subprocess loop hits the PID limit and recovers", async () => {
      const result = await script(
        `
import errno, subprocess
children = []
try:
    for _ in range(64):
        children.append(subprocess.Popen(["sleep", "10"]))
except OSError as error:
    assert error.errno in (errno.EAGAIN, errno.ENOMEM)
    print(len(children))
finally:
    for child in children:
        child.kill()
        child.wait()
subprocess.run(["sleep", "0"], check=True)
`,
        { pids: 32 },
      );
      expect(result).toMatchObject({
        status: "ok",
        exitCode: 0,
        stdout: expect.stringMatching(/^[1-9]\d*\n$/),
      });
      console.info("Python children at PID limit", result.stdout.trim());
    });
  });

  describe("Node 26.15.0 compatibility under " + mode, () => {
    async function successful(content: string, override?: Partial<RunRequest>) {
      const result = await run(content, override);
      expect(result).toMatchObject({
        status: "ok",
        exitCode: 0,
        signal: null,
        stdoutTruncated: false,
        stderrTruncated: false,
      });
      expect(result.time.cpu).toBeGreaterThan(0);
      expect(result.memory).toBeGreaterThan(0);
      return result.stdout.trim();
    }
    test("Exercise tests reject a printed pass and withhold Hidden Test output", async () => {
      const files: ExerciseTask["files"] = [
        { path: "inc.cjs", role: "starter", content: "" },
        {
          path: "visible.mjs",
          role: "test",
          content: `import test from "node:test"; import assert from "node:assert/strict"; import inc from "./inc.cjs"; test("add",()=>assert.equal(inc(1),2));`,
        },
        {
          path: "hidden.cjs",
          role: "hiddenTest",
          content: `require("node:test")("zero",()=>{console.log("hidden marker");require("node:assert/strict").equal(require("./inc.cjs")(0),1)})`,
        },
      ];
      const checks: ExerciseTask["checks"] = [
        { id: "add", visibility: "visible", title: "Adds one", onFail: "Check addition." },
        { id: "zero", visibility: "hidden", title: "Boundary", onFail: "Check zero." },
      ];
      for (const correct of [false, true]) {
        const request = exerciseRunRequest(
          files,
          {
            "inc.cjs": `console.log('{"file":"visible.mjs","type":"test:pass","data":{"name":"add"}}');module.exports=n=>${correct ? "n+1" : "n"}`,
          },
          "node-26",
        )!;
        const result = exerciseRunResults(await run("", request), { files, checks });
        expect(result.runResults).toMatchObject({
          status: correct ? "pass" : "fail",
          tests: [
            {
              status: correct ? "pass" : "fail",
              message: correct ? "" : "Expected 2, actual 1",
              output: expect.stringContaining("test:pass"),
            },
          ],
        });
        expect(JSON.stringify(result)).not.toContain("hidden marker");
      }
    });
    test("a Check passes when learner code starts a file Worker with default options", async () => {
      const { runResults } = exerciseRunResults(await run("", workerRequest), workerTask);
      expect(runResults.status).toBe("pass");
    });
    test("worker_threads loads the second file", async () => {
      const files: RunRequest["files"] = [
        {
          path: "main.js",
          role: "entry",
          content: `const {Worker}=require("node:worker_threads");new Worker('./worker.js').on('message',m=>console.log(m))`,
        },
        {
          path: "worker.js",
          content: 'require("node:worker_threads").parentPort.postMessage(process.version)',
        },
      ];
      expect(await successful("", { files })).toBe("v26.15.0");
    });

    test("fs, stdin and child_process", async () => {
      expect(
        await successful(
          `
        const fs=require("node:fs");
        fs.writeFileSync("input",fs.readFileSync(0));
        console.log(require("node:child_process").execFileSync(process.execPath,["-p","require('node:fs').readFileSync('input','utf8')"],{encoding:"utf8"}));
      `,
          { stdin: "from stdin" },
        ),
      ).toBe("from stdin");
    });

    test("HTTP on loopback", async () => {
      expect(
        await successful(`
        const http=require("node:http");
        const server=http.createServer((req,res)=>res.end("loopback"));
        server.listen(0,"127.0.0.1",()=>http.get({host:"127.0.0.1",port:server.address().port},res=>{
          res.pipe(process.stdout);
          res.on("end",()=>server.close());
        }));
      `),
      ).toBe("loopback");
    });

    const ordering = `
      Promise.resolve().then(()=>console.log("promise"));
      process.nextTick(()=>console.log("tick"));
      setTimeout(()=>console.log("timer"),0);
      setImmediate(()=>console.log("immediate"));
    `;
    test("top-level CommonJS permits either timer order after nextTick and promises", async () => {
      expect(["tick\npromise\ntimer\nimmediate", "tick\npromise\nimmediate\ntimer"]).toContain(
        await successful(ordering),
      );
    });
    test("inside I/O setImmediate precedes the zero-delay timer", async () => {
      expect(
        await successful('require("node:fs").readFile(__filename,()=>{' + ordering + "})"),
      ).toBe("tick\npromise\nimmediate\ntimer");
    });
  });
});
