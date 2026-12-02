import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

export function githubEnv(github, publicOrigin) {
  return {
    NUXT_OAUTH_GITHUB_REDIRECT_URL: publicOrigin + "/auth/github",
    NUXT_OAUTH_GITHUB: JSON.stringify({
      clientId: "test-client",
      clientSecret: "test-secret",
      authorizationURL: github.origin + "/authorize",
      tokenURL: github.origin + "/token",
      apiURL: github.origin,
    }),
  };
}

export async function signInFixture(request, origin, login, provider = "github") {
  const path = origin + "/auth/" + provider;
  const start = await request.get(path, { maxRedirects: 0 });
  const state = new URL(start.headers().location).searchParams.get("state");
  const callback = await request.get(path + "?" + new URLSearchParams({ code: login, state }), {
    maxRedirects: 0,
  });
  assert.equal(callback.status(), 302);
  assert.match(callback.headers().location, /^\/(?:ru\/)?dashboard$/);
}

export async function freePort() {
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

export function startScreenshotServer({ cwd, dev, port, env, mail }) {
  const origin = "http://127.0.0.1:" + port;
  const command = dev
    ? [
        "apps/web/node_modules/nuxt/bin/nuxt.mjs",
        "dev",
        "apps/web",
        "--envName",
        "screenshots",
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
        "--strictPort",
        "--no-takeover",
        "--no-fork",
        "--no-tui",
      ]
    : ["apps/web/.output/server/index.mjs"];
  const child = spawn(
    process.execPath,
    ["--import", "./apps/web/test/mail-capture.mjs", ...command],
    {
      cwd,
      env: { ...env, NITRO_HOST: "127.0.0.1", NITRO_PORT: String(port) },
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    },
  );
  let output = "";
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      output = (output + chunk).slice(-16384);
    });
  }
  child.on("message", (message) => {
    if (message.mail) mail.set(message.mail.to, message.mail);
  });
  let exited;
  child.on("error", (error) => {
    exited = error.message;
  });
  const closed = new Promise((resolve) =>
    child.once("close", (code, signal) => {
      exited ??= "exited with " + (signal ?? "code " + code);
      resolve();
    }),
  );
  return {
    async ready() {
      const deadline = Date.now() + (dev ? 90_000 : 10_000);
      let health = "no response";
      while (Date.now() < deadline && !exited) {
        try {
          const response = await fetch(origin + "/api/health", {
            signal: AbortSignal.timeout(1000),
          });
          health = "HTTP " + response.status;
          if (response.ok && (await response.json()).ok) return;
        } catch {}
        await delay(100);
      }
      throw new Error(
        `Screenshot server at ${origin} ${exited ?? "timed out"} (health: ${health}).\n${output}`,
      );
    },
    async stop() {
      child.kill();
      await closed;
    },
  };
}
