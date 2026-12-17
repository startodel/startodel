import { createServer } from "node:http";
import { expect, test, vi } from "vite-plus/test";
import { api, jsonBody, logPath, reply } from "../src/engine.ts";
import { NODE_RUNTIME, PYTHON_RUNTIME } from "../src/contract.ts";
import { label } from "../src/policy.ts";
import { proxyServer } from "../src/proxy.ts";
import { runnerServer } from "../src/server.ts";
import { close, listen } from "./http.ts";

const secret = "a".repeat(32);
const headers = {
  authorization: "Bearer " + secret,
  "x-runner-subject": "one",
  "content-type": "application/json",
};
const input = {
  runtime: "node-26",
  version: "26.15.0",
  stdin: "",
  files: [{ path: "a.js", content: "" }],
  limits: {},
};

test("every endpoint needs a secret and runs also require a subject and bounded valid JSON", async () => {
  const runner = runnerServer("http://unused", "runsc", { secret, concurrency: 1, perMinute: 1 });
  try {
    const url = await listen(runner);
    for (const path of ["health", "runtimes", "runs"]) {
      for (const authorization of ["", "Bearer " + secret.slice(1), "Bearer " + "b".repeat(32)]) {
        const response = await fetch(url + "/v1/" + path, {
          method: path === "runs" ? "POST" : "GET",
          headers: { authorization },
        });
        expect(response.status).toBe(401);
      }
    }
    const runtimes = await fetch(url + "/v1/runtimes", { headers });
    expect(await runtimes.json()).toEqual([
      { id: "node-26", version: "26.15.0", commands: ["run", "test"] },
      { id: "python-3.15", version: "3.15.3", commands: ["run", "test"] },
    ]);
    for (const [body, status] of [
      ["{}", 400],
      ["{", 400],
      ["a".repeat(524289), 413],
    ] as const) {
      expect((await fetch(url + "/v1/runs", { headers, method: "POST", body })).status).toBe(
        status,
      );
    }
    expect(
      (
        await fetch(url + "/v1/runs", {
          headers: { ...headers, "x-runner-subject": "" },
          method: "POST",
          body: JSON.stringify(input),
        })
      ).status,
    ).toBe(400);
  } finally {
    close(runner);
  }
});

test("through both HTTP servers: readiness, capacity, per-User throttling, streamed output, OOM and cleanup", async () => {
  const id = "c".repeat(64),
    base = "/containers/" + id;
  const creates: string[] = [];
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  let removed = 0,
    oom = false,
    childOom = false,
    hang = false;
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const engine = createServer(async (req, res) => {
    const path = req.url!.slice(api.length);
    if (path === "/info") return reply(res, 200, { Runtimes: { runsc: {} } });
    if (path.startsWith("/images/")) return reply(res, 200, {});
    if (path === "/containers/create") {
      const body = await jsonBody(req);
      creates.push(
        JSON.stringify({
          headers: req.headers,
          body,
          payload: Buffer.from(body.Cmd.slice(4).join(""), "base64").toString(),
        }),
      );
      return reply(res, 201, { Id: id });
    }
    if (path === base + "/json")
      return reply(res, 200, {
        Id: id,
        Config: { Labels: { [label]: "1" } },
        State: { OOMKilled: oom },
      });
    if (path === base + "/start") {
      started.resolve();
      return reply(res, 204);
    }
    if (path === base + "/wait") {
      if (hang) return;
      await finish.promise;
      return reply(res, 200, { StatusCode: oom ? 137 : 0 });
    }
    if (path === base + logPath) {
      const end = childOom
        ? { exitCode: null, signal: "SIGKILL", oomKilled: true }
        : { exitCode: 0, signal: null };
      const data = Buffer.from(
        '{"tag":"fixture","stdout":"b2s="}\n' +
          JSON.stringify({ tag: "fixture", cpu: 12, memory: 65536, ...end }) +
          "\n",
      );
      const header = Buffer.alloc(8);
      header[0] = 1;
      header.writeUInt32BE(data.length, 4);
      return res.end(Buffer.concat([header, data]));
    }
    if (path === base + "?force=true" && req.method === "DELETE") {
      removed++;
      return reply(res, removed === 1 ? 500 : 204);
    }
    return reply(res, 403);
  });
  const proxy = proxyServer(await listen(engine), "runsc");
  const runner = runnerServer(await listen(proxy), "runsc", {
    secret,
    concurrency: 1,
    perMinute: 1,
  });
  try {
    const url = await listen(runner);
    const run = (subject: string, limits = {}) =>
      fetch(url + "/v1/runs", {
        method: "POST",
        headers: { ...headers, "x-runner-subject": subject },
        body: JSON.stringify({ ...input, limits }),
      });
    expect((await fetch(url + "/v1/health", { headers })).status).toBe(200);
    const first = run("one");
    await started.promise;
    expect((await run("two")).status).toBe(503);
    finish.resolve();
    expect(await (await first).json()).toMatchObject({ status: "ok", stdout: "ok", exitCode: 0 });
    expect(creates).toHaveLength(1);
    expect(creates[0]).not.toContain(secret);
    expect(errors.mock.calls).toEqual([["Error"]]);
    expect(removed).toBe(1);
    now.mockReturnValue(12_500);
    const limited = await run("one");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("48");
    oom = true;
    expect(await (await run("two")).json()).toMatchObject({
      status: "memory_limit",
      exitCode: null,
    });
    expect(removed).toBe(2);
    oom = false;
    childOom = true;
    expect(await (await run("child-oom")).json()).toMatchObject({
      status: "memory_limit",
      exitCode: null,
      signal: "SIGKILL",
    });
    childOom = false;
    hang = true;
    expect(await (await run("output", { stdoutBytes: 1 })).json()).toMatchObject({
      status: "output_limit",
      stdout: "o",
      stdoutTruncated: true,
    });
    expect(await (await run("slow", { wallMs: 100 })).json()).toMatchObject({
      status: "timeout",
      signal: "SIGKILL",
    });
    expect(removed).toBe(5);
  } finally {
    now.mockRestore();
    errors.mockRestore();
    finish.resolve();
    close(runner);
    close(proxy);
    close(engine);
  }
});

test("health and runs distinguish missing pins from Engine failures through the proxy", async () => {
  const node = NODE_RUNTIME.image;
  const python = PYTHON_RUNTIME.image;
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const requests: string[] = [];
  const statuses = new Map<string, number>();
  const engine = createServer((req, res) => {
    const path = req.url!.slice(api.length);
    requests.push(req.method + " " + path);
    if (path === "/info") return reply(res, 200, { Runtimes: { runsc: {} } });
    for (const [image, status] of statuses)
      if (path === "/images/" + image + "/json")
        return reply(res, status, { message: "private Engine details" });
    return reply(res, 500);
  });
  const proxy = proxyServer(await listen(engine), "runsc");
  const runner = runnerServer(await listen(proxy), "runsc", {
    secret,
    concurrency: 1,
    perMinute: 10,
  });
  try {
    const url = await listen(runner);
    async function health(
      nodeStatus: number,
      pythonStatus: number,
      missingImages: string[],
      failedInspections: string[],
    ) {
      statuses.set(node, nodeStatus);
      statuses.set(python, pythonStatus);
      const response = await fetch(url + "/v1/health", { headers });
      const ready = !missingImages.length && !failedInspections.length;
      expect(response.status).toBe(ready ? 200 : 503);
      expect(await response.json()).toEqual(
        ready ? { ready } : { ready, missingImages, failedInspections },
      );
    }
    async function runFailure(expected: string) {
      errors.mockClear();
      requests.length = 0;
      const response = await fetch(url + "/v1/runs", {
        method: "POST",
        headers,
        body: JSON.stringify(input),
      });
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result).toMatchObject({ status: "error", exitCode: null, stdout: "", stderr: "" });
      expect(JSON.stringify(result)).not.toContain(node);
      expect(errors.mock.calls).toEqual([[expected + node]]);
      expect(requests).toEqual(["GET /images/" + node + "/json"]);
    }
    await health(200, 404, [python], []);
    expect(errors.mock.calls).toEqual([["Missing pinned sandbox image: " + python]]);
    await health(404, 200, [node], []);
    await runFailure("Missing pinned sandbox image: ");
    await health(404, 404, [node, python], []);
    await health(500, 404, [python], [node]);
    await runFailure("Cannot inspect pinned sandbox image: ");
    await health(200, 200, [], []);
  } finally {
    errors.mockRestore();
    close(runner);
    close(proxy);
    close(engine);
  }
});
