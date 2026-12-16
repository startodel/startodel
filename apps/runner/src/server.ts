import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { admission } from "./admission.ts";
import { parseRun, RUNTIMES } from "./contract.ts";
import type { Run } from "./contract.ts";
import { info, jsonBody, reply } from "./engine.ts";
import { checkImage, execute } from "./execute.ts";
import type { SandboxRuntime } from "./policy.ts";

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

interface Options {
  secret: string;
  concurrency: number;
  perMinute: number;
}

export function runnerServer(host: string, sandbox: SandboxRuntime, options: Options) {
  if (!/^\S{32,}$/.test(options.secret))
    throw new Error("RUNNER_SECRET requires at least 32 characters");
  const expected = digest("Bearer " + options.secret);
  const admit = admission(options.concurrency, options.perMinute);

  async function handle(req: IncomingMessage, res: ServerResponse) {
    if (!timingSafeEqual(expected, digest(req.headers.authorization ?? ""))) return reply(res, 401);
    if (req.method === "GET" && req.url === "/v1/runtimes")
      return reply(
        res,
        200,
        Object.values(RUNTIMES).map(({ id, version, commands }) => ({ id, version, commands })),
      );
    if (req.method === "GET" && req.url === "/v1/health") {
      const { Runtimes } = await info(host);
      if (!Object.hasOwn(Runtimes, sandbox)) return reply(res, 503, { ready: false });
      const images = await Promise.all(
        Object.values(RUNTIMES).map(async ({ id, image }) => ({
          image,
          status: await checkImage(host, id),
        })),
      );
      const missingImages = images
        .filter(({ status }) => status === "missing")
        .map(({ image }) => image);
      const failedInspections = images
        .filter(({ status }) => status === "unavailable")
        .map(({ image }) => image);
      if (missingImages.length || failedInspections.length)
        return reply(res, 503, { ready: false, missingImages, failedInspections });
      return reply(res, 200, { ready: true });
    }
    if (req.method !== "POST" || req.url !== "/v1/runs") return reply(res, 404);
    const subject = req.headers["x-runner-subject"];
    if (typeof subject !== "string" || !/^[!-~]{1,256}$/.test(subject)) return reply(res, 400);
    if (req.headers["content-type"]?.split(";")[0] !== "application/json") return reply(res, 415);
    let run: Run;
    try {
      run = parseRun(await jsonBody(req, 512 * 1024));
    } catch (error) {
      return reply(res, error instanceof RangeError ? 413 : 400);
    }
    const release = admit(subject);
    if (typeof release !== "function") {
      if (release.retryAfterSeconds) res.setHeader("Retry-After", release.retryAfterSeconds);
      return reply(res, release.status);
    }
    try {
      reply(res, 200, await execute(host, sandbox, run));
    } finally {
      release();
    }
  }

  return createServer({ requestTimeout: 10000 }, (req, res) => {
    handle(req, res).catch(() => reply(res, 503, { ready: false }));
  });
}
