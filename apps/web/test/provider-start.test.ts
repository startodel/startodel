import { cookieValue } from "./cookies";
import { startBuiltServer } from "./built-server";
import { randomBytes } from "node:crypto";
import { fork } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";

// Own output so this file can build while the isolation suite builds .nuxt-integration.
// A kept directory is reused; delete it to build again.
const buildDir = ".nuxt-provider-start";
const outputEntry = join(
  fileURLToPath(new URL("..", import.meta.url)),
  buildDir,
  "output/server/index.mjs",
);

describe("provider-start language cookie", () => {
  const publicOrigin = "https://startodel.example";
  let origin: string;
  let app: Awaited<ReturnType<typeof startBuiltServer>>;

  beforeAll(async () => {
    if (!existsSync(outputEntry)) {
      const build = fork(
        new URL("./serve.mjs", import.meta.url),
        ["--build-dir", buildDir, "--build-only"],
        { execArgv: [], stdio: ["ignore", "inherit", "inherit", "ipc"] },
      );
      const [code] = await once(build, "exit");
      if (code !== 0) throw new Error(`Provider-start build exited with code ${code}`);
    }
    app = await startBuiltServer(
      {
        NODE_ENV: "test",
        DATABASE_URL: process.env.DATABASE_URL_TEST ?? "",
        NUXT_APP_SECRET: randomBytes(32).toString("hex"),
        NUXT_OAUTH_GITHUB_CLIENT_ID: "test-client",
        NUXT_OAUTH_GITHUB_CLIENT_SECRET: "test-secret",
        NUXT_OAUTH_GITHUB_REDIRECT_URL: publicOrigin + "/auth/github",
      },
      buildDir,
    );
    origin = app.origin;
  }, 180_000);

  afterAll(async () => {
    await app?.close();
  });

  test("provider sign-in stores the public-origin language when the proxy request is http", async () => {
    expect(new URL(origin).protocol).toBe("http:");
    expect(new URL(publicOrigin).protocol).toBe("https:");
    const start = await fetch(origin + "/auth/github", {
      redirect: "manual",
      headers: { referer: publicOrigin + "/ru/signin", accept: "text/html" },
    });
    expect(start.status).toBe(302);
    expect(cookieValue(start, "startodel_language")).toBe("ru");
    const foreign = await fetch(origin + "/auth/github", {
      redirect: "manual",
      headers: { referer: "https://evil.example/ru/signin", accept: "text/html" },
    });
    expect(foreign.status).toBe(302);
    expect(cookieValue(foreign, "startodel_language")).toBeUndefined();
  });

  test("provider sign-in does not store a language from a Referer that is not this site's page", async () => {
    for (const referer of [
      "https://evil.example/ru/signin",
      publicOrigin + "/no-such-page",
      publicOrigin + "/ru/no-such-page",
      "not a url",
    ]) {
      const start = await fetch(origin + "/auth/github", {
        redirect: "manual",
        headers: { referer, accept: "text/html" },
      });
      expect(start.status, referer).toBe(302);
      expect(cookieValue(start, "startodel_language"), referer).toBeUndefined();
    }
  });
});
