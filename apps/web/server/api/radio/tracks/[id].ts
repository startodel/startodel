import { Readable } from "node:stream";
import { createError, defineHandler, getRouterParam } from "nuxt/server";
import { openRadioTrack, radioRange } from "../../../lib/radio-catalog";
import { radioDirectory } from "../../../utils/radio-access";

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
  const requested = method === "GET" ? event.req.headers.get("range") : null;
  const range = requested ? radioRange(requested, file.size) : undefined;
  if (requested && !range) {
    await file.handle.close();
    headers.set("content-range", `bytes */${file.size}`);
    return new Response(null, { status: 416, headers });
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
