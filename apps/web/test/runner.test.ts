import { expect, test, vi } from "vite-plus/test";
import { createRunnerClient } from "../server/lib/runner";
import type { RunRequest, RunResult } from "@startodel/core";

const request: RunRequest = {
  runtime: "node-26",
  version: "26.15.0",
  files: [{ path: "a.js", content: "" }],
  stdin: "",
};
const result: RunResult = {
  status: "ok",
  exitCode: 0,
  signal: null,
  stdout: "yes",
  stderr: "",
  stdoutTruncated: false,
  stderrTruncated: false,
  time: { cpu: 1, wall: 7 },
  memory: 3000,
};
const config = {
  runnerUrl: "http://runner:8080",
  runnerSecret: "test-only",
  runnerConcurrency: 2,
  runnerPerMinute: 10,
};

test("a server-only client sends a stable opaque subject per Session User and the secret only in headers", async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(result));
  const run = createRunnerClient(config, send);
  for (const user of ["first", "first", "second"]) expect(await run(user, request)).toEqual(result);
  const subjects = send.mock.calls.map(([url, options]) => {
    expect(url).toBe("http://runner:8080/v1/runs");
    expect(options).toMatchObject({
      method: "POST",
      body: JSON.stringify(request),
      redirect: "error",
    });
    const headers = new Headers(options?.headers);
    expect(headers.get("authorization")).toBe("Bearer test-only");
    return headers.get("x-runner-subject");
  });
  expect(subjects[0]).toMatch(/^[a-f0-9]{64}$/);
  expect(subjects[0]).toBe(subjects[1]);
  expect(subjects[0]).not.toBe(subjects[2]);
});

test("configuration, invalid requests, rate limits and outages have distinct safe errors", async () => {
  const send = vi.fn<typeof fetch>();
  const off = createRunnerClient({ ...config, runnerUrl: "", runnerSecret: "" }, send);
  await expect(off("first", request)).rejects.toThrow("not configured");
  expect(send).not.toHaveBeenCalled();
  const run = createRunnerClient(config, send);
  for (const [status, message] of [
    [400, "invalid"],
    [429, "rate limit"],
    [503, "busy"],
    [401, "unavailable"],
    [200, "unavailable"],
  ] as const) {
    send.mockResolvedValueOnce(new Response("private diagnostics", { status }));
    await expect(run("first", request)).rejects.toThrow(message);
  }
  send.mockRejectedValueOnce(new Error("network"));
  await expect(run("first", request)).rejects.toThrow("unavailable");
});

test("the app also enforces capacity and a shared per-User limit before reaching the Runner", async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(result));
  const run = createRunnerClient({ ...config, runnerConcurrency: 1, runnerPerMinute: 1 }, send);
  const first = run("a", request);
  await expect(run("b", request)).rejects.toThrow("busy");
  expect(await first).toEqual(result);
  await expect(run("a", request)).rejects.toThrow("rate limit");
  expect(await run("b", request)).toEqual(result);
  expect(send).toHaveBeenCalledTimes(2);
});

test.each(["runnerConcurrency", "runnerPerMinute"] as const)(
  "rejects an invalid %s at client creation",
  (key) => {
    for (const limit of [0, -1, 1.5, NaN, Infinity]) {
      expect(() => createRunnerClient({ ...config, [key]: limit })).toThrow(key);
    }
  },
);
