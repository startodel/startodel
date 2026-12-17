import assert from "node:assert/strict";
import { readFile, rename, utimes, writeFile } from "node:fs/promises";

function assertCookieVariation(response) {
  assert.match(response.headers().vary ?? "", /(?:^|,\s*)cookie(?:,|$)/i);
}

export function assertNoStore(response, status) {
  assert.equal(response.status(), status);
  assertCookieVariation(response);
  assert.match(response.headers()["cache-control"] ?? "", /\bno-store\b/);
}

export async function checkRadioTrackCache(context, origin, file) {
  const request = context.request;
  const url = origin + "/api/radio/tracks/one";
  // Make both nanosecond mtimes exactly equal, not merely equal as HTTP dates.
  const timestamp = new Date("2025-01-02T03:04:05Z");
  await utimes(file, timestamp, timestamp);
  const original = await readFile(file);
  const full = await request.get(url);
  assert.equal(full.status(), 200);
  assert.deepEqual(await full.body(), original);
  const { etag, "last-modified": modified, "cache-control": policy } = full.headers();
  assert.match(etag, /^"[^"]+"$/);
  assert.ok(Number.isFinite(Date.parse(modified)));
  assert.match(policy, /^private, max-age=[1-9]\d*$/);
  function assertValidators(response) {
    assertCookieVariation(response);
    assert.equal(response.headers()["cache-control"], policy);
    assert.equal(response.headers().etag, etag);
    assert.equal(response.headers()["last-modified"], modified);
  }
  assertValidators(full);
  const head = await request.head(url, { headers: { Range: "bytes=0-31" } });
  assert.equal(head.status(), 200);
  assertValidators(head);
  assert.equal(head.headers()["content-type"], "audio/mpeg");
  assert.equal(head.headers()["content-length"], String(original.length));
  assert.equal(head.headers()["accept-ranges"], "bytes");
  assert.equal((await head.body()).length, 0);
  const range = { Range: "bytes=0-31" };
  const partial = await request.get(url, { headers: { ...range, "If-Range": etag } });
  assert.equal(partial.status(), 206);
  assertValidators(partial);
  assert.equal(partial.headers()["content-range"], "bytes 0-31/" + original.length);
  assert.equal(partial.headers()["content-length"], "32");
  assert.deepEqual(await partial.body(), original.subarray(0, 32));
  for (const [method, headers] of [
    ["get", { "If-None-Match": '"other", W/' + etag, ...range }],
    ["head", { "If-None-Match": "*" }],
    ["get", { "If-Modified-Since": modified }],
  ]) {
    const unchanged = await request[method](url, { headers });
    assert.equal(unchanged.status(), 304);
    assertValidators(unchanged);
    assert.equal((await unchanged.body()).length, 0);
  }
  const method = await request.post(url);
  assertNoStore(method, 405);
  assert.equal(method.headers().allow, "GET, HEAD");
  assert.equal(
    (await request.get(url, { headers: { "If-Modified-Since": "9999" } })).status(),
    200,
  );
  const precedence = await request.get(url, {
    headers: { "If-None-Match": '"other"', "If-Modified-Since": modified },
  });
  assert.equal(precedence.status(), 200);
  const unsatisfiable = await request.get(url, { headers: { Range: "bytes=9999999-" } });
  assertNoStore(unsatisfiable, 416);
  assert.equal(unsatisfiable.headers()["content-range"], "bytes */" + original.length);

  // The main playback context intercepts requests, which disables Chromium's HTTP cache.
  const cache = await context.browser().newContext({ storageState: await context.storageState() });
  try {
    const page = await cache.newPage();
    await page.goto(origin + "/api/radio");
    const session = await cache.newCDPSession(page);
    await session.send("Network.enable");
    const statuses = [];
    session.on("Network.responseReceivedExtraInfo", ({ statusCode, headers }) => {
      if (
        Object.entries(headers).some(
          ([key, value]) => key.toLowerCase() === "etag" && value === etag,
        )
      )
        statuses.push(statusCode);
    });
    const lengths = await page.evaluate(async (url) => {
      const first = await fetch(url);
      const downloaded = (await first.arrayBuffer()).byteLength;
      // This second read cannot go to the server.
      const replay = await fetch(url, { mode: "same-origin", cache: "only-if-cached" });
      const reused = (await replay.arrayBuffer()).byteLength;
      // A stale entry is transparent to fetch: the wire response is 304, the result still has the MP3.
      const revalidated = await fetch(url, { cache: "no-cache" });
      return [
        first.status,
        downloaded,
        replay.status,
        reused,
        (await revalidated.arrayBuffer()).byteLength,
      ];
    }, url);
    assert.deepEqual(lengths, [200, original.length, 200, original.length, original.length]);
    assert.deepEqual(statuses, [200, 304]);
  } finally {
    await cache.close();
  }

  // An atomic replacement can have the same size and HTTP modification date.
  const changed = Buffer.from(original);
  changed[0] ^= 1;
  await writeFile(file + ".new", changed);
  await utimes(file + ".new", timestamp, timestamp);
  await rename(file + ".new", file);
  try {
    const updated = await request.get(url, {
      headers: { "If-None-Match": etag, "If-Modified-Since": modified },
    });
    assert.equal(updated.status(), 200);
    assert.notEqual(updated.headers().etag, etag);
    assert.deepEqual(await updated.body(), changed);
    const staleRange = await request.get(url, { headers: { ...range, "If-Range": etag } });
    assert.equal(staleRange.status(), 200);
    assert.deepEqual(await staleRange.body(), changed);
  } finally {
    await writeFile(file, original);
  }
}
