import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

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
