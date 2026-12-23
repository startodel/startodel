import { once } from "node:events";
import { createServer } from "node:http";
import type { RunRequest, RunResult } from "@startodel/core";

// Loopback fixture for browser and HTTP tests. Never execute submitted code.
export async function fakeRunner() {
  const requests: RunRequest[] = [];
  const result: RunResult = {
    status: "ok",
    stdout: "Worker ready\n",
    stderr: "",
    exitCode: 0,
    signal: null,
    stdoutTruncated: false,
    stderrTruncated: false,
    time: { wall: 41, cpu: 23 },
    memory: 4096,
  };
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/runs") return res.writeHead(404).end();
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) body += chunk;
    requests.push(JSON.parse(body));
    if (fake.holdAt === requests.length) return; // Let the call deadline abort this request.
    await fake.beforeReply?.();
    const status = fake.statusAt.get(requests.length) ?? fake.status;
    if (status === 429) res.setHeader("Retry-After", fake.retryAfterSeconds);
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify({ ...result, ...fake.replies.shift() }));
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing Runner port");
  const fake = {
    env: { NUXT_RUNNER_URL: "http://127.0.0.1:" + address.port, NUXT_RUNNER_SECRET: "test-only" },
    result,
    replies: [] as Partial<RunResult>[],
    requests,
    holdAt: 0,
    beforeReply: undefined as (() => Promise<void>) | undefined,
    statusAt: new Map<number, number>(),
    status: 200,
    retryAfterSeconds: 7,
    close() {
      server.close();
    },
  };
  return fake;
}
