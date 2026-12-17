import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, mkdir, writeFile, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromePath, chromium } from "./browser.ts";
import { localGitHub } from "./github.ts";
import { accounts, seedLab } from "./lab/seed.mjs";
import { freePort, githubEnv, signInFixture, startScreenshotServer } from "./screenshot-server.mjs";

const directory = await mkdtemp(join(tmpdir(), "startodel-radio-browser-"));
const blank = join(directory, "blank");
const dev = process.argv.includes("--dev");
const station = (page) => page.locator("button.s-nav-radio:visible");
const panel = (page) => page.getByRole("region", { name: "Радио для учёбы" });
const trackName = (page) => panel(page).locator("strong");
const watchAudio = (page) =>
  page.evaluate(() => ({
    sources: window.testRadioAudio.sources,
    workers: window.testRadioAudio.workers,
    instances: window.testRadioAudio.instances,
  }));
const servers = [];
let github;
let browser;

async function start(enabled, path) {
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  const env = {
    ...process.env,
    NODE_ENV: dev ? "development" : "test",
    SMTP_HOST: "",
    NUXT_APP_SECRET: randomBytes(32).toString("hex"),
    NUXT_SESSION_COOKIE: JSON.stringify({ secure: false }),
    NUXT_PUBLIC_LEARNING_RADIO: enabled ? "true" : "false",
    NUXT_LEARNING_RADIO_DIR: path,
    ...githubEnv(github, origin),
  };
  const server = startScreenshotServer({ cwd: process.cwd(), dev, port, mail: new Map(), env });
  servers.push(server);
  await server.ready();
  return origin;
}

async function setup(context, origin) {
  await context.route("**/*", (request) =>
    new URL(request.request().url()).origin === origin ? request.continue() : request.abort(),
  );
  await context.addInitScript(() => {
    const Audio = window.Audio;
    window.testRadioAudio = { sources: [], media: null, workers: 0, instances: 0 };
    window.Audio = function (...args) {
      const media = new Audio(...args);
      window.testRadioAudio.media = media;
      window.testRadioAudio.instances++;
      media.addEventListener("playing", () => window.testRadioAudio.sources.push(media.src));
      return media;
    };
    const Worker = window.Worker;
    window.Worker = class extends Worker {
      constructor(url, options) {
        if (String(url).includes("render.worker")) window.testRadioAudio.workers++;
        super(url, options);
      }
    };
  });
}

async function load(page, origin, path) {
  assert.equal((await page.goto(origin + path, { waitUntil: "networkidle" })).status(), 200);
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
}

try {
  if (!dev) {
    const assets = await readdir(new URL("../.output/public/_nuxt/", import.meta.url));
    assert(!assets.some((name) => name.startsWith("render.worker-")));
  }
  const tracks = ["one", "two", "three"].map((id, i) => ({
    id,
    title: { en: "Track " + id, ru: "Трек " + (i + 1) },
    file: "fixture-" + id + ".mp3",
    durationMs: 12000,
  }));
  for (const [i, track] of tracks.entries()) {
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=" + (300 + i * 120),
      "-t",
      "12",
      "-ac",
      "2",
      "-b:a",
      "96k",
      join(directory, track.file),
    ]);
  }
  await writeFile(join(directory, "playlist.json"), JSON.stringify({ version: 1, tracks }));
  await mkdir(blank);
  const routes = await seedLab();
  const path = routes.at(-1);
  assert(path.startsWith("/ru/tracks/"));
  github = await localGitHub(true, Object.values(accounts));
  browser = await chromium.launch({ executablePath: chromePath() });

  for (const [enabled, dir] of [
    [false, directory],
    [true, blank],
  ]) {
    const origin = await start(enabled, dir);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await setup(context, origin);
    await signInFixture(context.request, origin, accounts.learner.login);
    const page = await context.newPage();
    await load(page, origin, path);
    assert.equal(await station(page).count(), 0);
    const catalog = await context.request.get(origin + "/api/radio");
    assert.equal(catalog.status(), enabled ? 200 : 404);
    if (enabled) assert.deepEqual(await catalog.json(), { tracks: [] });
    assert.equal((await context.request.get(origin + "/api/radio/tracks/one")).status(), 404);
    assert.equal((await watchAudio(page)).sources.length, 0);
    await context.close();
  }

  const origin = await start(true, directory);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await setup(context, origin);
  assert.equal((await context.request.get(origin + "/api/radio")).status(), 401);
  assert.equal((await context.request.get(origin + "/api/radio/tracks/one")).status(), 401);
  await signInFixture(context.request, origin, accounts.learner.login);
  const catalog = await context.request.get(origin + "/api/radio");
  assert.match(catalog.headers()["cache-control"], /private, no-store/);
  assert.deepEqual(await catalog.json(), {
    tracks: tracks.map(({ file: _file, ...track }) => track),
  });
  const url = origin + "/api/radio/tracks/one";
  const head = await context.request.head(url);
  assert.equal(head.status(), 200);
  assert.equal(head.headers()["content-type"], "audio/mpeg");
  assert.match(head.headers()["cache-control"], /private, no-store/);
  assert.equal(head.headers()["accept-ranges"], "bytes");
  assert.equal((await head.body()).length, 0);
  const partial = await context.request.get(url, { headers: { Range: "bytes=0-31" } });
  assert.equal(partial.status(), 206);
  assert.equal(
    partial.headers()["content-range"],
    "bytes 0-31/" + head.headers()["content-length"],
  );
  assert.equal((await partial.body()).length, 32);
  assert.equal(
    (await context.request.get(url, { headers: { Range: "bytes=9999999-" } })).status(),
    416,
  );
  assert.equal(
    (await context.request.get(origin + "/api/radio/tracks/fixture-one.mp3")).status(),
    404,
  );

  const mobile = await browser.newContext({
    viewport: { width: 900, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  await setup(mobile, origin);
  await signInFixture(mobile.request, origin, accounts.learner.login);
  const mobilePage = await mobile.newPage();
  const mobileRadioRequests = [];
  mobilePage.on("request", (req) => {
    if (req.url().includes("/api/radio")) mobileRadioRequests.push(req.url());
  });
  await load(mobilePage, origin, path);
  assert.equal(await station(mobilePage).count(), 0);
  assert.deepEqual(mobileRadioRequests, []);
  await mobile.close();

  const page = await context.newPage();
  const requests = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/radio/tracks/")) requests.push(req.url());
  });
  await load(page, origin, path);
  await station(page).click();
  assert.deepEqual(requests, []);
  await panel(page).getByRole("button", { name: "Включить" }).click();
  await page.waitForFunction(() => window.testRadioAudio.media?.currentTime > 0);
  const first = await trackName(page).textContent();
  assert.match(first, /^Трек [123]$/);
  const level = panel(page).getByRole("slider", { name: "Громкость" });
  await level.focus();
  await page.keyboard.press("Home");
  await page.waitForFunction(() => window.testRadioAudio.media.volume === 0);
  await page.keyboard.press("End");
  await page.waitForFunction(() => window.testRadioAudio.media.volume === 1);
  await panel(page).getByRole("button", { name: "Пауза" }).click();
  assert.equal(await page.evaluate(() => window.testRadioAudio.media.paused), true);
  await panel(page).getByRole("button", { name: "Продолжить" }).click();
  await page.waitForFunction(() => !window.testRadioAudio.media.paused);
  // Move near the end; let the actual media ended event advance the queue.
  await page.evaluate(() => {
    const audio = window.testRadioAudio.media;
    audio.currentTime = audio.duration - 0.3;
  });
  await page.waitForFunction(
    (previous) =>
      window.testRadioAudio.media.src !== previous && window.testRadioAudio.media.currentTime > 0,
    requests.at(0),
  );
  const second = await trackName(page).textContent();
  assert.notEqual(second, first);

  const next = panel(page).getByRole("button", { name: "Следующий трек" });
  await next.click();
  await page.waitForFunction(
    (previous) =>
      document.querySelector(".s-learning-radio-station strong")?.textContent !== previous &&
      window.testRadioAudio.media.currentTime > 0,
    second,
  );
  const third = await trackName(page).textContent();
  assert.equal(new Set([first, second, third]).size, 3);
  await next.click();
  await page.waitForFunction(
    (previous) =>
      document.querySelector(".s-learning-radio-station strong")?.textContent !== previous &&
      window.testRadioAudio.media.currentTime > 0,
    third,
  );
  assert.notEqual(await trackName(page).textContent(), third);
  await page.evaluate(() => window.useNuxtApp().$router.push("/ru/dashboard"));
  await page.waitForURL(/\/dashboard$/);
  await page.waitForFunction(() => !window.testRadioAudio.media.paused);
  assert.equal((await watchAudio(page)).workers, 0);
  assert.equal((await watchAudio(page)).instances, 1);
  await context.close();
  console.log(
    "Study radio: signed-in desktop playback, ranges, pause/resume, volume, automatic transition, shuffle and navigation passed.",
  );
} finally {
  await browser?.close();
  for (const server of servers) await server.stop();
  github?.close();
  await rm(directory, { recursive: true, force: true });
}
