import { createHmac } from "node:crypto";
import { expect, test, vi } from "vite-plus/test";
import { codeRunRequest, createRunnerClient, type RunPurpose } from "../server/lib/runner";
import { RUN_LIMITS, type RunRequest, type RunResult } from "@startodel/core";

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
  runnerAuthorPerMinute: 60,
};

function subject(userId: string, purpose: RunPurpose) {
  return createHmac("sha256", config.runnerSecret)
    .update(purpose === "author" ? "author:" + userId : userId)
    .digest("hex");
}

test("a server-only client sends a stable opaque subject per Session User and the secret only in headers", async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(result));
  const run = createRunnerClient(config, send);
  for (const user of ["first", "first", "second"])
    expect(await run(user, request, "learn")).toEqual(result);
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
  expect(subjects).toEqual([
    subject("first", "learn"),
    subject("first", "learn"),
    subject("second", "learn"),
  ]);
});

test("configuration, invalid requests, rate limits and outages have distinct safe errors", async () => {
  const send = vi.fn<typeof fetch>();
  const off = createRunnerClient({ ...config, runnerUrl: "", runnerSecret: "" }, send);
  await expect(off("first", request, "learn")).rejects.toThrow("not configured");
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
    await expect(run("first", request, "learn")).rejects.toThrow(message);
  }
  send.mockRejectedValueOnce(new Error("network"));
  await expect(run("first", request, "learn")).rejects.toThrow("unavailable");
});

test("the app also enforces capacity and a shared per-User limit before reaching the Runner", async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(result));
  const run = createRunnerClient({ ...config, runnerConcurrency: 1, runnerPerMinute: 1 }, send);
  const first = run("a", request, "learn");
  await expect(run("b", request, "learn")).rejects.toMatchObject({
    code: "runner_busy",
    retryAfterSeconds: 2,
  });
  expect(await first).toEqual(result);
  await expect(run("a", request, "learn")).rejects.toThrow("rate limit");
  expect(await run("b", request, "learn")).toEqual(result);
  expect(send).toHaveBeenCalledTimes(2);
});

test("the author budget reports the fixed window without spending or extending it", async () => {
  const run = createRunnerClient({ ...config, runnerAuthorPerMinute: 2 }, async () =>
    Response.json(result),
  );
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  try {
    await run("ada", request, "author");
    now.mockReturnValue(12_500);
    expect(run.authorBudget("ada")).toEqual({ remaining: 1, resetsInSeconds: 48 });
    await run("ada", request, "author");
    now.mockReturnValue(59_999);
    await expect(run("ada", request, "author")).rejects.toMatchObject({
      code: "runner_rate_limited",
      retryAfterSeconds: 1,
    });
    expect(run.authorBudget("ada")).toEqual({ remaining: 0, resetsInSeconds: 1 });
    now.mockReturnValue(60_000);
    expect(run.authorBudget("ada")).toEqual({ remaining: 2, resetsInSeconds: 0 });
    await run("ada", request, "author");
    expect(run.authorBudget("ada")).toEqual({ remaining: 1, resetsInSeconds: 60 });
  } finally {
    now.mockRestore();
  }
});

test("a Runner 429 uses its Retry-After or falls back to the app window", async () => {
  const send = vi.fn<typeof fetch>();
  const run = createRunnerClient(config, send);
  const now = vi.spyOn(Date, "now").mockReturnValue(0);
  try {
    send.mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "7" } }),
    );
    await expect(run("ada", request, "author")).rejects.toMatchObject({ retryAfterSeconds: 7 });
    now.mockReturnValue(12_500);
    send.mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(run("ada", request, "author")).rejects.toMatchObject({ retryAfterSeconds: 48 });
    expect(run.authorBudget("ada")).toEqual({ remaining: 58, resetsInSeconds: 48 });
  } finally {
    now.mockRestore();
  }
});

test("author and learn budgets do not consume each other and use distinct Runner subjects", async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json(result));
  const run = createRunnerClient({ ...config, runnerPerMinute: 1, runnerAuthorPerMinute: 2 }, send);
  const header = (call: number) =>
    new Headers(send.mock.calls[call]?.[1]?.headers).get("x-runner-subject");

  expect(await run("ada", request, "learn")).toEqual(result);
  await expect(run("ada", request, "learn")).rejects.toThrow("rate limit");
  expect(await run("ada", request, "author")).toEqual(result);
  expect(await run("ada", request, "author")).toEqual(result);
  await expect(run("ada", request, "author")).rejects.toThrow("rate limit");

  expect(await run("bea", request, "author")).toEqual(result);
  expect(await run("bea", request, "author")).toEqual(result);
  await expect(run("bea", request, "author")).rejects.toThrow("rate limit");
  expect(await run("bea", request, "learn")).toEqual(result);
  await expect(run("bea", request, "learn")).rejects.toThrow("rate limit");

  expect(send).toHaveBeenCalledTimes(6);
  expect([0, 1, 2, 3, 4, 5].map(header)).toEqual([
    subject("ada", "learn"),
    subject("ada", "author"),
    subject("ada", "author"),
    subject("bea", "author"),
    subject("bea", "author"),
    subject("bea", "learn"),
  ]);
  expect(subject("ada", "learn")).not.toBe(subject("ada", "author"));
});

test.each(["runnerConcurrency", "runnerPerMinute", "runnerAuthorPerMinute"] as const)(
  "rejects an invalid %s at client creation",
  (key) => {
    for (const limit of [0, -1, 1.5, NaN, Infinity]) {
      expect(() => createRunnerClient({ ...config, [key]: limit })).toThrow(key);
    }
  },
);

test("Run uses the Python runtime for edits to a single file or group", () => {
  const block = {
    type: "code",
    id: "sum",
    language: "py",
    runtime: "python-3.15",
    runnable: true,
  } as const;
  const python = { runtime: block.runtime, version: "3.15.3", command: "run", stdin: "" };
  expect(codeRunRequest({ ...block, code: "pass" }, { code: "print(2)", stdin: "1\n" })).toEqual({
    ...python,
    stdin: "1\n",
    limits: RUN_LIMITS,
    files: [{ path: "main.py", role: "entry", content: "print(2)" }],
  });
  const files = [
    { path: "add.py", code: "value = 1" },
    { path: "sum.py", code: "import add" },
  ];
  expect(
    codeRunRequest(
      { ...block, files, entry: "sum.py" },
      { files: { "add.py": "value = 2", "sum.py": "import add" } },
    ),
  ).toEqual({
    ...python,
    limits: RUN_LIMITS,
    files: [
      { path: "add.py", content: "value = 2" },
      { path: "sum.py", role: "entry", content: "import add" },
    ],
  });
});
