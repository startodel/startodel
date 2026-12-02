import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { chromePath, chromium } from "./browser.ts";
import { checkCascade } from "./cascade.mjs";
import { localGitHub } from "./github.ts";
import { accounts, seedLab } from "./lab/seed.mjs";
import { freePort, githubEnv, signInFixture, startScreenshotServer } from "./screenshot-server.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    width: { type: "string", default: "1440" },
    theme: { type: "string", default: "light" },
    as: { type: "string", default: "guest" },
    cascade: { type: "boolean" },
    dev: { type: "boolean" },
  },
});
const width = Number(values.width);
const role = values.as;
const [path] = positionals;
assert(
  positionals.length === 1 && path.startsWith("/"),
  "Usage: pnpm shot /path [--width N] [--theme light|dark] [--as guest|learner|owner] [--dev] [--cascade]",
);
assert(Number.isSafeInteger(width) && width > 0, "Pass a positive integer width.");
assert(["light", "dark"].includes(values.theme), "Choose light or dark.");
assert(["guest", "learner", "owner"].includes(role), "Choose guest, learner or owner.");

const root = fileURLToPath(new URL("../../../", import.meta.url));
const port = await freePort();
const origin = "http://127.0.0.1:" + port;
const url = new URL(path, origin);
assert.equal(url.origin, origin, "Pass a route on the local lab app.");
await seedLab();
const dev =
  values.dev || values.cascade || !existsSync(join(root, "apps/web/.output/server/index.mjs"));
const github = role === "guest" ? undefined : await localGitHub(true, Object.values(accounts));
let server, browser;
try {
  server = startScreenshotServer({
    cwd: root,
    dev,
    port,
    mail: new Map(),
    env: {
      ...process.env,
      NODE_ENV: dev ? "development" : "test",
      SMTP_HOST: "",
      NUXT_APP_SECRET: randomBytes(32).toString("hex"),
      NUXT_SESSION_COOKIE: JSON.stringify({ secure: false }),
      NUXT_PUBLIC_DESIGN_SHOWCASE: "true",
      ...(github && githubEnv(github, origin)),
    },
  });
  await server.ready();
  browser = await chromium.launch({ executablePath: chromePath() });
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: values.theme,
    reducedMotion: "reduce",
  });
  if (github) await signInFixture(context.request, origin, accounts[role].login);
  await context.addCookies([{ name: "startodel-theme", value: values.theme, url: origin }]);
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  const response = await page.goto(url.href, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200, "Failed to render " + path);
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  assert.equal(new URL(page.url()).pathname, url.pathname, "Unexpected redirect for " + role);
  await page.evaluate(() => document.fonts.ready);
  const name =
    url.pathname
      .replace(/[^\p{L}\p{N}-]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 100) || "home";
  const variant =
    url.search || url.hash
      ? "-" +
        createHash("sha256")
          .update(url.search + url.hash)
          .digest("hex")
          .slice(0, 8)
      : "";
  const directory = join(root, ".screenshots", "shot");
  await mkdir(directory, { recursive: true });
  const output = join(directory, `${name}${variant}-${role}-${values.theme}-${width}.png`);
  await page.screenshot({ path: output, fullPage: true, animations: "disabled" });
  console.log(output);
  if (values.cascade) await checkCascade(page, url.pathname, [width]);
} finally {
  await browser?.close();
  await server?.stop();
  github?.close();
}
