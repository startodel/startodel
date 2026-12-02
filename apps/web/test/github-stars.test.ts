import { afterEach, expect, test, vi } from "vite-plus/test";
import { createGitHubStarReader } from "../server/lib/github-stars";

afterEach(() => vi.useRealTimers());

test("concurrent visitors share the public count and reuse it for ten minutes", async () => {
  vi.useFakeTimers();
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ stargazers_count: 21 }));
  const read = createGitHubStarReader(request);
  expect(await Promise.all([read(), read()])).toEqual([21, 21]);
  vi.advanceTimersByTime(599_999);
  expect(await read()).toBe(21);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    "https://api.github.com/repos/startodel/startodel",
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
});

test("an outage keeps the last count and a later refresh can replace it", async () => {
  vi.useFakeTimers();
  const request = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ stargazers_count: 0 }))
    .mockRejectedValueOnce(new Error("timed out"))
    .mockResolvedValueOnce(Response.json({ stargazers_count: 1 }));
  const read = createGitHubStarReader(request);
  expect(await read()).toBe(0);
  vi.advanceTimersByTime(600_000);
  expect(await read()).toBe(0);
  expect(await read()).toBe(0);
  vi.advanceTimersByTime(60_000);
  expect(await read()).toBe(1);
});

test.each([
  new Response(null, { status: 403 }),
  Response.json({ stargazers_count: -1 }),
  Response.json({}),
  new Response("invalid JSON"),
])("a failed first request leaves the count unknown", async (response) => {
  expect(await createGitHubStarReader(vi.fn().mockResolvedValue(response))()).toBeNull();
});
