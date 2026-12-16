import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { pipeline } from "node:stream/promises";
import {
  MissingImageError,
  api,
  engine,
  info,
  imagePaths,
  jsonBody,
  listSandboxes,
  logPath,
  reply,
} from "./engine.ts";
import { label, permittedCreate } from "./policy.ts";
import type { SandboxRuntime } from "./policy.ts";

async function inspect(host: string, id: string) {
  // Engine inspect repeats the data arguments in both Args and Config.Cmd.
  const data = await jsonBody(
    await engine(host, "GET", "/containers/" + id + "/json"),
    2 * 1024 * 1024,
  );
  return data.Id === id && data.Config?.Labels?.[label] === "1" ? data.State : null;
}

async function forward(
  host: string,
  runtime: SandboxRuntime,
  req: IncomingMessage,
  res: ServerResponse,
) {
  const deny = () => reply(res, 403);
  if (!req.url?.startsWith(api + "/") || !req.method) return deny();
  const path = req.url.slice(api.length);
  const method = req.method;
  if (method === "GET" && path === "/info") {
    const { Runtimes } = await info(host);
    return reply(res, 200, { Runtimes: Object.hasOwn(Runtimes, runtime) ? { [runtime]: {} } : {} });
  }

  let body: Buffer | undefined;
  let waitId: string | undefined;
  if (method === "POST" && path === "/containers/create") {
    const parsed: unknown = await jsonBody(req).catch(() => null);
    if (!permittedCreate(parsed, runtime)) return deny();
    // Never forward the original JSON, including duplicate fields.
    body = Buffer.from(JSON.stringify(parsed));
  } else if (method !== "GET" || (!imagePaths.includes(path) && path !== listSandboxes)) {
    const match = /^\/containers\/([a-f0-9]{64})(.*)$/.exec(path);
    if (!match) return deny();
    const [, id, suffix] = match;
    const operation = method + " " + suffix;
    if (!["POST /start", "POST /wait", "GET " + logPath, "DELETE ?force=true"].includes(operation))
      return deny();
    if (!(await inspect(host, id).catch(() => null))) return deny();
    if (suffix === "/wait") waitId = id;
  }
  const upstream = await engine(host, method, path, body);
  if (waitId) {
    const wait = await jsonBody(upstream);
    const state = await inspect(host, waitId);
    if (!state) return deny();
    res.setHeader("x-runner-oom-killed", state.OOMKilled ? "1" : "0");
    return reply(res, 200, wait);
  }
  res.writeHead(upstream.statusCode!);
  await pipeline(upstream, res);
}

export function proxyServer(host: string, runtime: SandboxRuntime) {
  return createServer((req, res) => {
    forward(host, runtime, req, res).catch((error) => {
      if (res.headersSent) res.destroy();
      else reply(res, error instanceof MissingImageError ? 404 : 502);
    });
  });
}
