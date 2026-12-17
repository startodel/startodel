import { hash } from "node:crypto";
import { Readable } from "node:stream";
import { createError, defineHandler, getRouterParam } from "nuxt/server";
import { openRadioTrack, radioRange } from "../../../lib/radio-catalog";
import { radioDirectory } from "../../../utils/radio-access";

// If-None-Match takes precedence, including when none of the listed tags match.
function unchanged(request: Headers, etag: string, modified: number) {
  const match = request.get("if-none-match");
  if (match !== null)
    return match === "*" || match.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag);
  const since = request.get("if-modified-since");
  if (!since || !/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\w*(?:, | )/.test(since)) return false;
  return modified <= Date.parse(since.endsWith("GMT") ? since : since + " GMT");
}

export default defineHandler(async (event) => {
  const directory = await radioDirectory(event);
  const method = event.req.method;
  if (method !== "GET" && method !== "HEAD")
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const file = await openRadioTrack(directory, getRouterParam(event, "id") ?? "");
  if (!file) throw createError({ status: 404, message: "Not Found" });

  const headers = new Headers({
    "cache-control": "private, no-store",
    vary: "Cookie",
    "content-type": "audio/mpeg",
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
  });
  const { dev, ino, size, mtimeNs, ctimeNs, mtimeMs } = file.stat;
  // Include file identity so an atomic replacement with preserved size and mtime gets a new tag.
  const etag =
    '"' + hash("sha256", [dev, ino, size, mtimeNs, ctimeNs].join(":"), "base64url") + '"';
  const modified = Math.floor(Math.min(Number(mtimeMs), Date.now()) / 1000) * 1000;
  const lastModified = new Date(modified).toUTCString();
  const notModified = unchanged(event.req.headers, etag, modified);
  const ifRange = event.req.headers.get("if-range");
  // Only an exact strong tag can safely join cached and current bytes. Dates have second precision.
  const requested =
    !notModified && method === "GET" && (ifRange === null || ifRange === etag)
      ? event.req.headers.get("range")
      : null;
  const range = requested ? radioRange(requested, file.size) : undefined;
  if (requested && !range) {
    await file.handle.close();
    headers.set("content-range", `bytes */${file.size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set("cache-control", "private, max-age=3600");
  headers.set("etag", etag);
  headers.set("last-modified", lastModified);
  if (notModified) {
    await file.handle.close();
    return new Response(null, { status: 304, headers });
  }
  if (range) headers.set("content-range", `bytes ${range.start}-${range.end}/${file.size}`);
  headers.set("content-length", String(range ? range.end - range.start + 1 : file.size));
  if (method === "HEAD") {
    await file.handle.close();
    return new Response(null, { headers });
  }
  return new Response(Readable.toWeb(file.handle.createReadStream(range)) as ReadableStream, {
    status: range ? 206 : 200,
    headers,
  });
});
