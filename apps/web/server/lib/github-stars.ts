/** One shared refresh per process, including while the first visitor is waiting for GitHub. */
export function createGitHubStarReader(request: typeof fetch = fetch) {
  let count: number | null = null;
  let refreshAt = 0;
  let pending: Promise<number | null> | undefined;

  async function refresh() {
    try {
      const res = await request("https://api.github.com/repos/startodel/startodel", {
        headers: { accept: "application/vnd.github+json", "user-agent": "startodel" },
        signal: AbortSignal.timeout(1200),
      });
      const value: unknown = res.ok ? (await res.json())?.stargazers_count : null;
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
        throw new Error("Missing GitHub star count");
      count = value;
      refreshAt = Date.now() + 600_000;
    } catch {
      refreshAt = Date.now() + 60_000;
    }
    return count;
  }

  return () => {
    if (Date.now() < refreshAt) return Promise.resolve(count);
    pending ??= refresh().finally(() => {
      pending = undefined;
    });
    return pending;
  };
}
