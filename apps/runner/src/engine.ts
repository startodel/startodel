import { request } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { RUNTIMES } from "./contract.ts";
import type { Run } from "./contract.ts";
import { label } from "./policy.ts";
import type { EngineInfo } from "./policy.ts";

// https://docs.docker.com/reference/api/engine/version/v1.47/
export const api = "/v1.47";
export const inspectImage = (id: Run["runtime"]) => "/images/" + RUNTIMES[id].image + "/json";
export const imagePaths = Object.values(RUNTIMES).map(({ id }) => inspectImage(id));
export const listSandboxes =
  "/containers/json?all=true&filters=" + encodeURIComponent(JSON.stringify({ label: [label] }));
export const logPath = "/logs?stdout=true&stderr=true&follow=true";

// Only an allowlisted image inspect can identify a missing pin. Other Engine
// failures (including container 404s) stay generic across the socket proxy.
export class MissingImageError extends Error {}

export function engine(
  host: string,
  method: string,
  path: string,
  body?: Buffer,
  signal?: AbortSignal,
) {
  const target = host.startsWith("unix://")
    ? { socketPath: host.slice(7) }
    : new URL(host.replace(/^tcp:/, "http:"));
  return new Promise<IncomingMessage>((resolve, reject) => {
    const req = request(
      {
        ...("socketPath" in target ? target : { hostname: target.hostname, port: target.port }),
        method,
        path: api + path,
        signal: signal ?? AbortSignal.timeout(15000),
        headers: body
          ? {
              "content-type": "application/json",
              "content-length": body.length,
            }
          : {},
      },
      (res) => {
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) resolve(res);
        else {
          res.resume();
          if (res.statusCode === 404 && method === "GET" && imagePaths.includes(path))
            reject(new MissingImageError());
          else reject(new Error("Engine returned " + res.statusCode));
        }
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

async function readBody(message: IncomingMessage, max: number) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of message.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > max) {
      message.resume();
      throw new RangeError("Body too large");
    }
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

export async function jsonBody(message: IncomingMessage, max = 1024 * 1024) {
  return JSON.parse((await readBody(message, max)).toString("utf8"));
}

export async function info(host: string): Promise<EngineInfo> {
  return jsonBody(await engine(host, "GET", "/info"));
}

export function reply(res: ServerResponse, status: number, value?: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}
