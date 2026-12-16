import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, readdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { setTimeout as delay } from "node:timers/promises";
import { chromePath, chromium } from "./browser.ts";
import { localGitHub } from "./github.ts";
import { accounts, seedLab } from "./lab/seed.mjs";
import { freePort, githubEnv, signInFixture, startScreenshotServer } from "./screenshot-server.mjs";

const instrument = () => {
  const Audio = window.AudioContext;
  const NativeWorker = window.Worker;
  const p = (window.radioProbe = {
    audio: [],
    workers: [],
    jobs: [],
    samples: [],
    started: [],
    ended: [],
    closed: 0,
  });
  window.AudioContext = class extends Audio {
    constructor() {
      super();
      p.audio.push(this);
    }
  };
  window.Worker = class extends NativeWorker {
    constructor(url, options) {
      super(url, options);
      this.radio = String(url).includes("render.worker");
      if (this.radio) {
        p.workers.push(String(url));
        this.addEventListener("message", ({ data }) => p.samples.push(data?.left?.length));
      }
    }
    postMessage(data, transfer) {
      if (this.radio) p.jobs.push(data);
      super.postMessage(data, transfer ?? []);
    }
    terminate() {
      if (this.radio) p.closed++;
      super.terminate();
    }
  };
  const old = Object.getOwnPropertyDescriptor(AudioBufferSourceNode.prototype, "start").value;
  AudioBufferSourceNode.prototype.start = function (when) {
    p.started.push({ when, duration: this.buffer.duration });
    this.addEventListener("ended", () => p.ended.push(this.context.currentTime));
    old.call(this, when);
  };
};

const dev = process.argv.includes("--dev");
const account = (page) => page.locator("button.s-account:visible").first();
const panel = (page) => page.getByRole("region", { name: "Радио для учёбы" });

async function readBundleAssets() {
  const dir = new URL("../.output/public/_nuxt/", import.meta.url);
  const files = await readdir(dir);
  const assets = [];
  for (const name of files.filter((file) => /\.(?:js|css)$/.test(file))) {
    const data = await readFile(new URL(name, dir));
    const kind = name.startsWith("render.worker-")
      ? "worker"
      : data.includes("s-learning-radio-station") || data.includes("startodel-study-music:")
        ? name.endsWith(".css")
          ? "css"
          : "player"
        : undefined;
    if (kind)
      assets.push({ kind, path: "/_nuxt/" + name, size: data.length, gzip: gzipSync(data).length });
  }
  for (const kind of ["worker", "player", "css"])
    assert(
      assets.some((asset) => asset.kind === kind),
      "No built radio " + kind + " asset",
    );
  return assets;
}

const assets = dev ? [] : await readBundleAssets();
const requests = (page, origin) => {
  const observed = new Set();
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin === origin) observed.add(url.pathname);
  });
  return observed;
};

const noRadioResources = (observed, stage, allowPlayer = false) => {
  assert.deepEqual(
    assets.filter(({ kind, path }) => (!allowPlayer || kind === "worker") && observed.has(path)),
    [],
    stage + " fetched radio assets",
  );
};

const noPlayback = async (page, stage) =>
  assert.deepEqual(
    await page.evaluate(() => [radioProbe.audio.length, radioProbe.workers.length]),
    [0, 0],
    stage + " created an AudioContext or radio Worker",
  );

await mkdir(".screenshots/radio", { recursive: true });
const routes = await seedLab();
const track = routes.at(-1);
assert(track.startsWith("/ru/tracks/"));
const github = await localGitHub(true, Object.values(accounts));
const servers = [];
let browser;
async function start(enabled) {
  const port = await freePort();
  const origin = "http://127.0.0.1:" + port;
  const env = {
    ...process.env,
    NODE_ENV: dev ? "development" : "test",
    SMTP_HOST: "",
    NUXT_APP_SECRET: randomBytes(32).toString("hex"),
    NUXT_SESSION_COOKIE: JSON.stringify({ secure: false }),
    ...githubEnv(github, origin),
  };
  if (enabled) env.NUXT_PUBLIC_LEARNING_RADIO = "true";
  else delete env.NUXT_PUBLIC_LEARNING_RADIO;
  const server = startScreenshotServer({ cwd: process.cwd(), dev, port, mail: new Map(), env });
  servers.push(server);
  await server.ready();
  return origin;
}
async function strictLocal(context, origin) {
  await context.addInitScript(instrument);
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
}

try {
  browser = await chromium.launch({ executablePath: chromePath() });
  const off = await browser.newContext();
  const disabledOrigin = await start(false);
  await strictLocal(off, disabledOrigin);
  await signInFixture(off.request, disabledOrigin, accounts.learner.login);
  const disabled = await off.newPage();
  const disabledRequests = requests(disabled, disabledOrigin);
  assert.equal(
    (await disabled.goto(disabledOrigin + track, { waitUntil: "networkidle" })).status(),
    200,
  );
  await disabled.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  await account(disabled).click();
  await disabled.getByRole("button", { name: "Выйти", exact: true }).waitFor();
  await disabled.waitForLoadState("networkidle");
  assert.equal(await panel(disabled).count(), 0);
  await noPlayback(disabled, "signed-in, default flag");
  noRadioResources(disabledRequests, "signed-in, default flag");
  await off.close();
  console.log(
    "Signed-in, default flag: account menu, no radio, no fetch, no Worker or AudioContext.",
  );

  const origin = await start(true);
  const level = (page) => panel(page).getByRole("slider", { name: "Громкость" });
  const volume = async (page) => {
    const slider = level(page);
    const value = await slider.getAttribute("aria-valuetext");
    assert.equal(await slider.getAttribute("aria-valuemax"), "70");
    assert.equal((await slider.getAttribute("aria-valuenow")) + "%", value);
    return value;
  };
  // Use real sealed Session cookies, then apply the same browser Session refresh as auth-utils
  // without a page reload, to exercise app-level owner changes rather than just SSR/hydration.
  const refreshSession = (page) =>
    page.evaluate(async () => {
      const response = await fetch("/api/_auth/session");
      if (!response.ok) throw new Error("Cannot refresh the fixture Session");
      const session = await response.json();
      window.useNuxtApp().payload.state["$snuxt-session"] = session;
      return session.user.id;
    });
  const errors = [];
  const desktop = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  await strictLocal(desktop, origin);
  const guest = await desktop.newPage();
  const observed = requests(guest, origin);
  assert.equal((await guest.goto(origin + routes[0], { waitUntil: "networkidle" })).status(), 200);
  await guest.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  assert.equal(await panel(guest).count(), 0);
  await noPlayback(guest, "guest, enabled flag");
  noRadioResources(observed, "guest, enabled flag");
  await signInFixture(desktop.request, origin, accounts.learner.login);
  await desktop.addCookies([{ name: "startodel-theme", value: "light", url: origin }]);
  const page = guest;
  page.on("pageerror", (e) => errors.push(e.message));
  const learnerId = await refreshSession(page);
  await page.evaluate((path) => window.useNuxtApp().$router.push(path), track);
  await page.waitForURL(/\/tracks\//);
  await noPlayback(page, "signed-in, before menu");
  noRadioResources(observed, "signed-in, before menu");
  const trigger = account(page);
  await trigger.focus();
  await page.keyboard.press("Enter");
  await panel(page).waitFor();
  await page.getByText("Жанры", { exact: true }).last().waitFor();
  assert.equal((await panel(page).getByRole("status").innerText()).trim(), "Выключено");
  for (const { kind, path } of assets.filter(({ kind }) => kind !== "worker"))
    assert(observed.has(path), "Opening account did not request radio " + kind + ": " + path);
  await noPlayback(page, "account open, before Play");
  noRadioResources(observed, "account open, before Play", true);
  assert.equal(await volume(page), "20%");
  await level(page).press("End");
  assert.equal(await volume(page), "70%");
  await level(page).press("ArrowLeft");
  assert.equal(await volume(page), "50%");
  await level(page).press("ArrowLeft");
  assert.equal(await volume(page), "35%");
  await level(page).press("ArrowLeft");
  assert.equal(await volume(page), "20%");
  await noPlayback(page, "changing volume before Play");
  noRadioResources(observed, "changing volume before Play", true);
  assert.equal(
    await page.evaluate(
      (id) => JSON.parse(localStorage.getItem("startodel-study-music:" + id)).volume,
      learnerId,
    ),
    20,
  );
  console.log(
    "Guest and signed-in page: no radio fetch. Account opens: player loads; no audio or Worker until Play.",
  );
  let href = track;
  if (!process.argv.includes("--accounts-only")) {
    await page.screenshot({
      path: ".screenshots/radio/Study-radio-desktop-light.png",
      animations: "disabled",
    });
    await panel(page).getByRole("button", { name: "Включить" }).click();
    await page.waitForFunction(() => radioProbe.started.length === 2, null, { timeout: 25_000 });
    const probe = await page.evaluate(() => ({
      sizes: radioProbe.samples,
      jobs: radioProbe.jobs,
      started: radioProbe.started,
      workers: radioProbe.workers,
    }));
    assert.deepEqual(probe.sizes, [60 * 24000, 120 * 24000]);
    assert.equal(probe.workers.length, 1);
    if (!dev)
      assert(
        assets.some(
          ({ kind, path }) => kind === "worker" && new URL(probe.workers[0]).pathname === path,
        ),
        "Play did not use the isolated radio Worker",
      );
    console.log("Production radio assets (bytes, gzip bytes):", assets);
    assert.equal(probe.jobs[1].seconds, 120);
    assert(Math.abs(probe.started[0].when + 60 - probe.started[1].when - 1.2) < 0.0001);
    const status = panel(page).getByRole("status");
    assert.equal((await status.innerText()).trim(), "Играет");
    await level(page).press("Home");
    assert.equal(await volume(page), "0%");
    assert.equal((await status.innerText()).trim(), "Без звука");
    await level(page).press("ArrowRight");
    await level(page).press("ArrowRight");
    await panel(page).getByRole("button", { name: "Пауза" }).click();
    assert.equal((await status.innerText()).trim(), "На паузе");
    await page.waitForFunction(() => radioProbe.audio[0].state === "suspended");
    const clock = await page.evaluate(() => radioProbe.audio[0].currentTime);
    await delay(350);
    assert.equal(await page.evaluate(() => radioProbe.audio[0].currentTime), clock);
    await panel(page).getByRole("button", { name: "Продолжить" }).click();
    await page.waitForFunction(() => radioProbe.audio[0].state === "running");
    await page.keyboard.press("Escape");
    await panel(page).waitFor({ state: "hidden" });
    assert(await trigger.evaluate((e) => e === document.activeElement));
    const lesson = page.locator("main a[href*='/lessons/']:visible").first();
    href = await lesson.getAttribute("href");
    assert(href);
    await lesson.click();
    await page.waitForURL(/\/lessons\//);
    assert.equal(await page.evaluate(() => radioProbe.audio.length), 1);
    await account(page).click();
    await panel(page).getByRole("button", { name: "Пауза" }).waitFor();
    console.log("Guest, opt-in, actual 60+120s Worker, pause, Escape and Track → Lesson: pass.");
    await page.waitForFunction(
      () => radioProbe.ended.length === 1 && radioProbe.started.length === 3,
      null,
      { timeout: 75_000 },
    );
    assert.deepEqual(await page.evaluate(() => radioProbe.samples), [
      60 * 24000,
      120 * 24000,
      180 * 24000,
    ]);
    await panel(page).getByRole("button", { name: "Стоп" }).press("Enter");
    assert(
      await panel(page)
        .getByRole("button", { name: "Включить" })
        .evaluate((e) => e === document.activeElement),
    );
    await page.waitForFunction(() => radioProbe.audio[0].state === "closed");
    assert.equal(await page.evaluate(() => radioProbe.closed), 1);
    await panel(page).getByRole("button", { name: "Включить" }).click();
    await page.waitForFunction(() => radioProbe.started.length >= 4);
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.evaluate(() => radioProbe.audio.length), 0);
    console.log(
      "Real Web Audio transition, rolling 180s generation, teardown, no resume on reload: pass.",
    );
  }

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 740 },
    colorScheme: "dark",
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  await strictLocal(mobile, origin);
  await signInFixture(mobile.request, origin, accounts.learner.login);
  await mobile.addCookies([{ name: "startodel-theme", value: "dark", url: origin }]);
  const phone = await mobile.newPage();
  const mobileRequests = requests(phone, origin);
  phone.on("pageerror", (e) => errors.push(e.message));
  await phone.goto(origin + href, { waitUntil: "networkidle" });
  await noPlayback(phone, "fresh authenticated page, before menu");
  noRadioResources(mobileRequests, "fresh authenticated page, before menu");
  await account(phone).click();
  await panel(phone).waitFor();
  await noPlayback(phone, "mobile account open, before Play");
  noRadioResources(mobileRequests, "mobile account open, before Play", true);
  const rect = await panel(phone).boundingBox();
  assert(rect && rect.x >= 0 && rect.x + rect.width <= 390 && rect.y + rect.height <= 740);
  assert(await phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  const trackBox = await panel(phone).locator(".s-learning-radio-station__slider").boundingBox();
  assert(trackBox && trackBox.height >= 44);
  await phone.touchscreen.tap(trackBox.x + trackBox.width / 5, trackBox.y + trackBox.height / 2);
  assert.equal(await volume(phone), "10%");
  await panel(phone).getByRole("button", { name: "Включить" }).click();
  await phone.waitForFunction(() => radioProbe.started.length === 2, null, { timeout: 25_000 });
  assert.deepEqual(await phone.evaluate(() => radioProbe.samples), [60 * 24000, 60 * 24000]);
  // Safari's hardware interruption cannot be induced reliably from CI. Drive the real
  // Chromium context's event path with the state Safari reports, then let its native
  // suspend/resume and clock verify that the UI and transport agree.
  const interrupted = () =>
    phone.evaluate(() => {
      const audio = radioProbe.audio[0];
      Object.defineProperty(audio, "state", { value: "interrupted", configurable: true });
      audio.dispatchEvent(new Event("statechange"));
    });
  const externalReturn = () =>
    phone.evaluate(async () => {
      const audio = radioProbe.audio[0];
      Reflect.deleteProperty(audio, "state");
      await audio.resume();
    });
  const resume = panel(phone).getByRole("button", { name: "Продолжить" });
  await interrupted();
  await resume.waitFor();
  await externalReturn();
  await phone.waitForFunction(() => radioProbe.audio[0].state === "suspended");
  assert(await resume.isVisible());
  assert.equal(await phone.evaluate(() => radioProbe.started.length), 2);
  await resume.click();
  await phone.waitForFunction(() => radioProbe.audio[0].state === "running");
  await panel(phone).getByRole("button", { name: "Пауза" }).click();
  await phone.waitForFunction(() => radioProbe.audio[0].state === "suspended");
  await interrupted();
  await externalReturn();
  await phone.waitForFunction(() => radioProbe.audio[0].state === "suspended");
  assert(await resume.isVisible());
  await resume.click();
  await phone.waitForFunction(() => radioProbe.audio[0].state === "running");
  console.log(
    "Simulated interruption and OS return preserve explicit Resume and deliberate pause.",
  );

  const genres = panel(phone).getByRole("button", { name: /Жанры/ });
  await genres.click();
  const ambient = panel(phone).getByRole("checkbox", { name: "Эмбиент" });
  const beats = panel(phone).getByRole("checkbox", { name: "Мягкие биты" });
  assert(await beats.isDisabled());
  await ambient.click();
  assert.match(await genres.innerText(), /Микс · 2/);
  await phone.setViewportSize({ width: 320, height: 568 });
  const popup = phone.getByRole("dialog").filter({ has: panel(phone) });
  const small = await popup.boundingBox();
  assert(
    small &&
      small.x >= 0 &&
      small.y >= 0 &&
      small.x + small.width <= 320 &&
      small.y + small.height <= 568,
  );
  assert(await popup.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await panel(phone).getByRole("checkbox", { name: "Даунтемпо" }).scrollIntoViewIfNeeded();
  await beats.click();
  await phone.setViewportSize({ width: 390, height: 740 });
  await phone.waitForFunction(
    () => radioProbe.jobs.length === 3 && radioProbe.started.length === 3,
  );
  assert.deepEqual(await phone.evaluate(() => radioProbe.jobs.map((job) => job.preset)), [
    "pocket",
    "pocket",
    "ambient",
  ]);
  assert.equal(await phone.evaluate(() => radioProbe.audio.length), 1);
  assert(await ambient.isDisabled());
  await genres.click();
  await phone.screenshot({
    path: ".screenshots/radio/Study-radio-mobile-dark.png",
    animations: "disabled",
  });
  await signInFixture(mobile.request, origin, accounts.owner.login);
  const ownerId = await refreshSession(phone);
  assert.notEqual(ownerId, learnerId);
  await phone.waitForFunction(
    () => radioProbe.audio.length === 1 && radioProbe.audio[0].state === "closed",
  );
  assert.match(await panel(phone).innerText(), /Мягкие биты/);
  assert.equal(await volume(phone), "20%");
  await level(phone).press("ArrowRight");
  assert.equal(await volume(phone), "35%");
  await signInFixture(mobile.request, origin, accounts.learner.login);
  assert.equal(await refreshSession(phone), learnerId);
  assert.match(await panel(phone).innerText(), /Эмбиент/);
  assert.equal(await volume(phone), "10%");
  assert.equal(await phone.evaluate(() => radioProbe.audio.length), 1);
  assert.deepEqual(
    await phone.evaluate(
      ([owner, learner]) => [
        JSON.parse(localStorage.getItem("startodel-study-music:" + owner)),
        JSON.parse(localStorage.getItem("startodel-study-music:" + learner)),
      ],
      [ownerId, learnerId],
    ),
    [
      { genres: ["pocket"], volume: 35 },
      { genres: ["ambient"], volume: 10 },
    ],
  );
  console.log("Same-document account switch stopped the Worker and isolated both preference keys.");
  await panel(phone).getByRole("button", { name: "Включить" }).click();
  await phone.waitForFunction(() => radioProbe.audio.length === 2);
  await interrupted(); // The first context was closed on account switch.
  await panel(phone).getByRole("button", { name: "Пауза" }).waitFor();
  assert.equal(await phone.evaluate(() => radioProbe.audio[1].state), "running");
  await phone.evaluate(() => Reflect.deleteProperty(radioProbe.audio[0], "state"));

  await phone.getByRole("button", { name: "Выйти", exact: true }).click();
  await phone.waitForFunction(
    () => !radioProbe.audio.length || radioProbe.audio.every((audio) => audio.state === "closed"),
  );
  await panel(phone).waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log(
    "Narrow 60s guard, volume, genre and queue replacement, logout, no page errors: pass.",
  );
} finally {
  await browser?.close();
  await Promise.all(servers.map((server) => server.stop()));
  github.close();
}
