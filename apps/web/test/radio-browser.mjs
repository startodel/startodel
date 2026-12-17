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
  const buffers = new WeakMap();
  const p = (window.radioProbe = {
    audio: [],
    workers: [],
    jobs: [],
    samples: [],
    started: [],
    mixes: [],
    voices: 0,
    lateVoices: 0,
    ended: [],
    closed: 0,
  });
  window.AudioContext = class extends Audio {
    constructor() {
      super();
      p.audio.push(this);
    }
    createGain() {
      const gain = super.createGain();
      // The first gain in a new station is its master, after both sources.
      if (!this.master) {
        this.master = gain;
        this.meter = this.createAnalyser();
        this.meter.fftSize = 32768;
        gain.connect(this.meter);
      }
      return gain;
    }
  };
  window.Worker = class extends NativeWorker {
    constructor(url, options) {
      super(url, options);
      this.radio = String(url).includes("render.worker");
      if (this.radio) {
        p.workers.push(String(url));
        this.addEventListener("message", (event) => {
          p.samples.push(event.data?.left?.length);
          if (p.samples.length === p.holdSample) {
            event.stopImmediatePropagation();
            p.held = this;
          }
        });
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
    if (!(this.context instanceof Audio)) {
      p.voices++;
      if (when < this.context.currentTime) p.lateVoices++;
      return old.call(this, when);
    }
    if (!buffers.has(this.buffer) && this.buffer.sampleRate === 44_100) {
      const l = this.buffer.getChannelData(0),
        r = this.buffer.getChannelData(1);
      let mid = 0,
        side = 0,
        peak = 0;
      for (let i = 0; i < l.length; i++) {
        mid += (l[i] + r[i]) ** 2;
        side += (l[i] - r[i]) ** 2;
        peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
      }
      p.mixes.push({ peak, side: Math.sqrt(side / mid), rate: this.buffer.sampleRate });
    }
    if (!buffers.has(this.buffer)) buffers.set(this.buffer, p.started.length);
    p.started.push({ when, duration: this.buffer.duration, id: buffers.get(this.buffer) });
    this.addEventListener("ended", () => p.ended.push(this.context.currentTime));
    old.call(this, when);
  };
};

const dev = process.argv.includes("--dev");
const account = (page) => page.locator("button.s-account:visible").first();
const station = (page) => page.locator("button.s-nav-radio:visible");
const nextTrack = (page) => panel(page).getByRole("button", { name: "Следующий трек" });
const signal = (page) => station(page).locator(".s-nav-radio__signal i");
const panel = (page) => page.getByRole("region", { name: "Радио для учёбы" });

const assertPeak = async (page, transition) => {
  const peak = await page.evaluate(() => {
    const { meter } = radioProbe.audio[0];
    const samples = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(samples);
    return samples.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  });
  assert(peak > 0 && peak < 1, transition + ": silent or clipped audio");
  console.log(transition, "sampled peak at 100%:", peak);
};

async function readBundleAssets() {
  const dir = new URL("../.output/public/_nuxt/", import.meta.url);
  const files = await readdir(dir);
  const assets = [];
  for (const name of files.filter((file) => /\.(?:js|css)$/.test(file))) {
    const data = await readFile(new URL(name, dir));
    const kind =
      data.includes("Unknown study music sample") ||
      data.includes("upright_1_") ||
      data.includes("guitar_")
        ? "score"
        : data.includes("s-nav-radio__signal")
          ? "navigation"
          : name.startsWith("render.worker-")
            ? "worker"
            : data.includes("s-learning-radio-station") || data.includes("startodel-study-music:")
              ? name.endsWith(".css")
                ? "css"
                : "player"
              : undefined;
    if (kind)
      assets.push({ kind, path: "/_nuxt/" + name, size: data.length, gzip: gzipSync(data).length });
  }
  for (const kind of ["navigation", "worker", "player", "css", "score"])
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

const noRadioResources = (observed, stage, allowed = []) => {
  assert(![...observed].some((path) => path.startsWith("/radio/")), stage + " fetched recordings");
  assert.deepEqual(
    assets.filter(({ kind, path }) => !allowed.includes(kind) && observed.has(path)),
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
  if (enabled) env.NUXT_PUBLIC_LEARNING_RADIO = String(enabled);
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

async function verifyScored(origin) {
  for (const [width, height, touch] of [
    [390, 740, true],
    [932, 430, true],
    [832, 740, false],
  ]) {
    const device = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
    });
    await strictLocal(device, origin);
    await signInFixture(device.request, origin, accounts.learner.login);
    const phone = await device.newPage();
    const seen = requests(phone, origin);
    await phone.goto(origin + track, { waitUntil: "networkidle" });
    assert.equal(await phone.locator(".s-nav-radio").count(), 0);
    noRadioResources(seen, "scored: no rail");
    await noPlayback(phone, "scored: no rail");
    await device.close();
  }
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  await strictLocal(context, origin);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const seen = requests(page, origin);
  await page.goto(origin + routes[0], { waitUntil: "networkidle" });
  assert.equal(await page.locator(".s-nav-radio").count(), 0);
  noRadioResources(seen, "scored: guest");
  await noPlayback(page, "scored: guest");
  await signInFixture(context.request, origin, accounts.learner.login);
  await page.goto(origin + track, { waitUntil: "networkidle" });
  noRadioResources(seen, "scored: before opening", ["navigation"]);
  const trigger = station(page);
  await trigger.click();
  const deck = panel(page);
  const choices = deck.getByRole("button", { name: /Станции/ });
  await choices.click();
  assert.equal(await deck.getByRole("checkbox").count(), 2);
  const jazz = deck.getByRole("checkbox", { name: "Джаз" });
  const lofi = deck.getByRole("checkbox", { name: "Lo-fi" });
  await lofi.click();
  assert(await jazz.isDisabled());
  await deck.getByRole("slider").press("ArrowRight");
  await noPlayback(page, "scored: changing preferences");
  noRadioResources(seen, "scored: before Play", ["navigation", "player", "css"]);

  const play = deck.getByRole("button", { name: "Включить" });
  const pause = deck.getByRole("button", { name: "Пауза" });
  const samples = "**/radio/*.ogg";
  await page.route(samples, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await play.click();
  await deck.getByText(/Не удалось включить/).waitFor();
  assert.equal(await page.evaluate(() => radioProbe.started.length), 0);
  // Lose the desktop rail while the first render is still fetching. The
  // cancelled response must not start audio or strand the deck on Preparing.
  await page.evaluate(() => {
    const original = window.fetch;
    window.fetch = (...args) => {
      if (typeof args[0] !== "string" || !args[0].startsWith("/radio/")) return original(...args);
      window.fetch = original;
      radioProbe.firstLoad = args[1].signal;
      return new Promise((_, reject) => {
        radioProbe.firstLoad.addEventListener("abort", () => reject(radioProbe.firstLoad.reason));
      });
    };
  });
  await play.click();
  await page.waitForFunction(() => !!radioProbe.firstLoad);
  await page.setViewportSize({ width: 800, height: 900 });
  await page.waitForFunction(
    () => radioProbe.firstLoad.aborted && radioProbe.audio.at(-1).state === "suspended",
  );
  assert.equal(await page.evaluate(() => radioProbe.started.length), 0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await trigger.click();
  const startTime = Date.now();
  await deck.getByRole("button", { name: "Продолжить" }).click();
  await page.waitForFunction(
    () => {
      const ctx = radioProbe.audio.at(-1);
      if (!radioProbe.started.length || ctx.state !== "running") return false;
      const data = new Float32Array(ctx.meter.fftSize);
      ctx.meter.getFloatTimeDomainData(data);
      return data.some((x) => Math.abs(x) > 0.001);
    },
    null,
    { timeout: 60_000 },
  );
  console.log(
    "Scored resume after initial resize to output, including recording fetches (ms):",
    Date.now() - startTime,
  );
  const starts = () => page.evaluate(() => radioProbe.started);
  await pause.waitFor();
  assert.deepEqual(
    (await starts()).map(({ duration, id }) => [duration, id]),
    [
      [150, 0],
      [150, 0],
    ],
  );
  assert(await nextTrack(page).isDisabled());
  assert.equal([...seen].filter((path) => path.startsWith("/radio/")).length, 38);
  await page.keyboard.press("Escape");
  await deck.waitFor({ state: "hidden" });
  assert(await trigger.evaluate((e) => e === document.activeElement));
  await page.locator("main a[href*='/lessons/']:visible").first().click();
  await page.waitForURL(/\/lessons\//);
  await trigger.click();
  await pause.waitFor();
  assert.equal((await starts()).length, 2);
  await choices.click();

  // Remove a station during its preload and release that stale response.
  // The current piece keeps playing, with no stale skip target.
  await page.evaluate(() => {
    const original = window.fetch;
    const gate = new Promise((resolve) => {
      radioProbe.release = resolve;
    });
    window.fetch = async (...args) => {
      const response = await original(...args);
      if (typeof args[0] === "string" && args[0].startsWith("/radio/")) {
        radioProbe.pending = args[1].signal;
        await gate;
      }
      return response;
    };
  });
  await lofi.click();
  await page.waitForFunction(() => !!radioProbe.pending);
  await lofi.click();
  assert(
    await page.evaluate(() => {
      radioProbe.release();
      return radioProbe.pending.aborted;
    }),
  );
  await page.waitForFunction(() => radioProbe.started.length >= 3);
  assert.equal((await starts()).at(-1).id, 0);
  assert(await nextTrack(page).isDisabled());
  // Fail the next piece, not the current one. Six concurrent fetches
  // share one signal per attempt; count jobs, not individual files.
  await page.evaluate(() => {
    const original = window.fetch;
    radioProbe.attempts = [];
    const seen = new WeakSet();
    window.fetch = (...args) => {
      if (typeof args[0] !== "string" || !args[0].startsWith("/radio/")) return original(...args);
      const signal = args[1].signal;
      if (!seen.has(signal)) {
        seen.add(signal);
        radioProbe.attempts.push(performance.now());
      }
      return Promise.resolve(new Response(null, { status: 503 }));
    };
    radioProbe.recover = () => (window.fetch = original);
  });
  await lofi.click();
  await deck.getByText("Следующий трек не загрузился").waitFor();
  const attempts = await page.evaluate(() => radioProbe.attempts);
  assert.equal(attempts.length, 3);
  assert(attempts[1] - attempts[0] >= 1_990 && attempts[2] - attempts[1] >= 7_990);
  assert.equal((await starts()).length, 3);
  assert(await pause.isVisible());
  assert.equal(await page.evaluate(() => radioProbe.audio.at(-1).state), "running");
  await page.evaluate(() => {
    radioProbe.recover();
  });
  await deck.getByRole("button", { name: "Загрузить следующий трек ещё раз" }).click();
  await page.waitForFunction(() => radioProbe.started.length >= 4, null, { timeout: 60_000 });
  const scheduled = (await starts()).at(-1);
  assert([142, 146].includes(scheduled.duration));
  assert(scheduled.when > 140);
  assert.equal(await page.evaluate(() => radioProbe.workers.length), 0);
  // From a Jazz-only start, both Lo-fi charts must play before a repeat.
  // Removing Jazz from the selection must keep the second chart queued.
  await nextTrack(page).click();
  await page.waitForFunction(() => radioProbe.started.length >= 6, null, { timeout: 60_000 });
  const other = (await starts()).at(-1);
  assert.equal((await starts()).at(-2).id, scheduled.id);
  assert.notEqual(other.id, scheduled.id);
  assert.deepEqual(
    [scheduled.duration, other.duration].sort((a, b) => a - b),
    [142, 146],
  );
  assert.equal([...seen].filter((path) => path.startsWith("/radio/")).length, 68);
  assert.equal(await page.evaluate(() => radioProbe.lateVoices), 0);
  const meters = await page.evaluate(() => radioProbe.mixes);
  assert.equal(meters.length, 3);
  assert.equal(await page.evaluate(() => radioProbe.voices), 677 + 905 + 909);
  for (const { peak, side, rate } of meters) {
    assert.equal(rate, 44_100);
    assert(peak > 0.25 && peak < 0.95);
    assert(side > 0.15 && side < 0.5);
  }
  console.log("Scored stereo buffers (absolute peak, side/mid ratio, sample rate)", meters);
  if (!(await jazz.isVisible())) await choices.click();
  await jazz.click();
  assert(await lofi.isDisabled());
  await nextTrack(page).click();
  await page.waitForFunction(() => radioProbe.started.length >= 8);
  assert.deepEqual(
    (await starts()).slice(-2).map((s) => s.id),
    [other.id, scheduled.id],
  );
  assert.equal(await page.evaluate(() => radioProbe.voices), 677 + 905 + 909);
  await pause.click();
  await page.waitForFunction(() => radioProbe.audio.at(-1).state === "suspended");
  await deck.getByRole("button", { name: "Продолжить" }).click();
  await page.waitForFunction(() => radioProbe.audio.at(-1).state === "running");
  await page.setViewportSize({ width: 800, height: 900 });
  await page.waitForFunction(() => radioProbe.audio.at(-1).state === "suspended");
  await page.setViewportSize({ width: 1440, height: 900 });
  await trigger.click();
  await deck.getByRole("button", { name: "Продолжить" }).waitFor();
  await page.goto(origin + track.replace(/^\/ru\//, "/"), { waitUntil: "networkidle" });
  await trigger.click();
  const english = page.getByRole("region", { name: "Study music" });
  await english.getByRole("button", { name: /Stations/ }).click();
  assert.equal(await english.getByRole("checkbox", { checked: true }).count(), 1);
  assert(await english.getByRole("checkbox", { name: "Lo-fi" }).isChecked());
  assert.equal(await english.getByRole("slider").getAttribute("aria-valuetext"), "21%");
  await noPlayback(page, "scored: preferences after reload");
  assert.deepEqual(errors, []);
  console.log(
    "Scored: gated assets, sample failure/retry, RU/EN, Play → Lesson → replace preload → Next → pause, resize and separate preferences passed.",
  );
  await context.close();
}

try {
  browser = await chromium.launch({ executablePath: chromePath() });
  for (const disabledFlag of [false, "false"]) {
    const off = await browser.newContext();
    const disabledOrigin = await start(disabledFlag);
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
    assert.equal(await disabled.locator(".s-nav-radio").count(), 0);
    await noPlayback(disabled, "signed-in, default flag");
    noRadioResources(disabledRequests, "signed-in, default flag");
    await off.close();
    await servers.pop().stop();
  }
  console.log("Signed-in, default and explicit false: no player fetch, Worker or AudioContext.");

  await verifyScored(await start("scored"));
  await servers.pop().stop();
  const origin = await start(true);
  const level = (page) => panel(page).getByRole("slider", { name: "Громкость" });
  const volume = async (page) => {
    const slider = level(page);
    const value = await slider.getAttribute("aria-valuetext");
    assert.equal(await slider.getAttribute("aria-valuemin"), "0");
    assert.equal(await slider.getAttribute("aria-valuemax"), "100");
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
    reducedMotion: "no-preference",
  });
  await strictLocal(desktop, origin);
  const guest = await desktop.newPage();
  const observed = requests(guest, origin);
  assert.equal((await guest.goto(origin + routes[0], { waitUntil: "networkidle" })).status(), 200);
  await guest.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  assert.equal(await panel(guest).count(), 0);
  assert.equal(await guest.locator(".s-nav-radio").count(), 0);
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
  noRadioResources(observed, "signed-in, before menu", ["navigation"]);
  await account(page).click();
  await page.getByRole("button", { name: "Выйти", exact: true }).waitFor();
  assert.equal(await panel(page).count(), 0);
  noRadioResources(observed, "account open", ["navigation"]);
  await page.keyboard.press("Escape");
  const trigger = station(page);
  await trigger.waitFor();
  assert(
    await page.locator(".s-rail").getByRole("button", { name: "Радио для учёбы" }).isVisible(),
  );
  await trigger.focus();
  await page.keyboard.press("Enter");
  await panel(page).waitFor();
  await page.getByRole("dialog", { name: "Радио для учёбы" }).waitFor();
  assert.equal(await trigger.getAttribute("aria-expanded"), "true");
  await page.waitForFunction(() =>
    document.activeElement?.classList.contains("s-learning-radio-station__play"),
  );
  assert.equal(await account(page).getAttribute("aria-expanded"), "false");
  assert.equal(await page.getByRole("dialog").count(), 1);
  assert.equal(await page.getByRole("button", { name: "Стоп", exact: true }).count(), 0);
  assert(await nextTrack(page).isDisabled());
  assert.equal(await signal(page).count(), 0);
  await page.getByText("Жанры", { exact: true }).last().waitFor();
  assert.equal((await panel(page).getByRole("status").innerText()).trim(), "Выключено");
  for (const { kind, path } of assets.filter(({ kind }) => ["player", "css"].includes(kind)))
    assert(observed.has(path), "Opening radio did not request " + kind + ": " + path);
  const loaded = ["navigation", "player", "css"];
  await noPlayback(page, "radio open, before Play");
  noRadioResources(observed, "radio open, before Play", loaded);
  assert.equal(await volume(page), "20%");
  await level(page).press("End");
  assert.equal(await volume(page), "100%");
  await level(page).press("ArrowLeft");
  assert.equal(await volume(page), "99%");
  await level(page).press("Home");
  assert.equal(await volume(page), "0%");
  const bar = await panel(page).locator(".s-learning-radio-station__slider").boundingBox();
  const y = bar.y + bar.height / 2;
  await page.mouse.move(bar.x, y);
  await page.mouse.down();
  for (const pct of [9, 20, 35, 44, 69, 70, 71, 87, 100, 20]) {
    await page.mouse.move(bar.x + (bar.width * pct) / 100, y);
    assert.equal(await volume(page), pct + "%");
  }
  await page.mouse.up();
  await noPlayback(page, "changing volume before Play");
  noRadioResources(observed, "changing volume before Play", loaded);
  assert.equal(
    await page.evaluate(
      (id) => JSON.parse(localStorage.getItem("startodel-study-music:" + id)).volume,
      learnerId,
    ),
    20,
  );
  console.log(
    "Opening the account loads no player. Radio opens: 0–100 via drag and keyboard, no audio or Worker until Play.",
  );

  const houseContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  await strictLocal(houseContext, origin);
  await signInFixture(houseContext.request, origin, accounts.learner.login);
  const mixing = await houseContext.newPage();
  mixing.on("pageerror", (e) => errors.push(e.message));
  const openGenres = async () => {
    await mixing.goto(origin + track, { waitUntil: "networkidle" });
    await noPlayback(mixing, "house fixture before Play");
    await station(mixing).click();
    await panel(mixing).getByRole("button", { name: /Жанры/ }).click();
  };
  const house = panel(mixing).getByRole("checkbox", { name: "Мягкий хаус" });
  const softBeats = panel(mixing).getByRole("checkbox", { name: "Мягкие биты" });
  const playGenres = async () => {
    await noPlayback(mixing, "house choice without Play");
    await panel(mixing).getByRole("button", { name: /Жанры/ }).click();
    await panel(mixing).getByRole("button", { name: "Включить" }).click();
    await mixing.waitForFunction(
      () => radioProbe.started.length === 2 && radioProbe.samples.length === 2,
      null,
      { timeout: 25_000 },
    );
    return mixing.evaluate(() => ({
      jobs: radioProbe.jobs.map(({ preset }) => preset),
      samples: radioProbe.samples,
      count: radioProbe.workers.length,
    }));
  };

  await openGenres();
  assert.equal(await panel(mixing).getByRole("checkbox").count(), 6);
  assert.equal(await house.getAttribute("aria-checked"), "false");
  await house.click();
  await softBeats.click();
  assert.equal(await house.getAttribute("aria-checked"), "true");
  assert(await house.isDisabled()); // At least one choice is required.
  assert.deepEqual(await playGenres(), {
    jobs: ["house", "house"],
    samples: [120 * 24_000, 180 * 24_000],
    count: 1,
  });

  await openGenres();
  // Genre persists across reload; playback does not. A mix is limited to the selection.
  assert.equal(await house.getAttribute("aria-checked"), "true");
  assert.equal(await softBeats.getAttribute("aria-checked"), "false");
  await softBeats.click();
  const shuffled = await playGenres();
  assert.deepEqual(new Set(shuffled.jobs), new Set(["house", "pocket"]));
  assert.deepEqual(shuffled.samples, [120 * 24_000, 180 * 24_000]);
  assert.equal(shuffled.count, 1);
  await houseContext.close();
  console.log(
    "Soft House: sixth option, real 120/180s Worker, reload opt-in and selected shuffle pass.",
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
    assert.deepEqual(probe.sizes, [120 * 24000, 180 * 24000]);
    assert.equal(probe.workers.length, 1);
    if (!dev)
      assert(
        assets.some(
          ({ kind, path }) => kind === "worker" && new URL(probe.workers[0]).pathname === path,
        ),
        "Play did not use the isolated radio Worker",
      );
    console.log("Production radio assets (bytes, gzip bytes):", assets);
    assert.equal(probe.jobs[1].seconds, 180);
    assert(Math.abs(probe.started[0].when + 120 - probe.started[1].when - 1.2) < 0.0001);
    const status = panel(page).getByRole("status");
    assert.equal((await status.innerText()).trim(), "Играет");
    assert.equal(await signal(page).count(), 5);
    assert(
      await signal(page)
        .first()
        .evaluate((bar) => bar.getAnimations().length > 0),
    );
    await level(page).press("Home");
    assert.equal(await volume(page), "0%");
    assert.equal((await status.innerText()).trim(), "Без звука");
    assert.equal(await signal(page).count(), 0);
    await page.waitForFunction(() => radioProbe.audio[0].master.gain.value < 0.00001);
    await level(page).press("End");
    await page.waitForFunction(() => radioProbe.audio[0].master.gain.value > 0.999);
    await page.screenshot({
      path: ".screenshots/radio/Study-radio-playing-light.png",
      animations: "disabled",
    });
    await panel(page).getByRole("button", { name: "Пауза" }).click();
    assert.equal((await status.innerText()).trim(), "На паузе");
    await page.waitForFunction(() => radioProbe.audio[0].state === "suspended");
    assert.equal(await signal(page).count(), 0);
    assert(await nextTrack(page).isDisabled());
    await nextTrack(page).evaluate((b) => b.click());
    assert.equal(await page.evaluate(() => radioProbe.started.length), 2);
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
    await trigger.click();
    await panel(page).getByRole("button", { name: "Пауза" }).waitFor();
    console.log("Guest, opt-in, actual 120+180s Worker, pause, Escape and Track → Lesson: pass.");
    // Already in the natural blend: Next must not restart the music we hear.
    await page.waitForFunction(
      () => radioProbe.audio[0].currentTime >= radioProbe.started[1].when,
      null,
      { timeout: 135_000 },
    );
    await nextTrack(page).evaluate((b) => b.click());
    await page.waitForFunction(() => radioProbe.ended.length === 1);
    await assertPeak(page, "Natural join");
    await page.waitForFunction(() => radioProbe.started.length === 3);
    assert.deepEqual(await page.evaluate(() => radioProbe.samples), [
      120 * 24000,
      180 * 24000,
      120 * 24000,
    ]);
    const skip = nextTrack(page);
    assert(await skip.isEnabled());
    await skip.press("Enter");
    await skip.evaluate((b) => b.click());
    await page.waitForFunction(() => radioProbe.jobs.length === 4);
    await assertPeak(page, "Manual skip");
    await page.waitForFunction(() => radioProbe.started.length >= 5);
    const afterSkip = await page.evaluate(() => ({
      started: radioProbe.started,
      jobs: radioProbe.jobs.map((job) => job.seconds),
      workers: radioProbe.workers.length,
    }));
    assert.deepEqual(afterSkip.jobs, [120, 180, 120, 180]);
    assert.deepEqual(
      afterSkip.started.map(({ id }) => id),
      [0, 1, 2, 2, 4],
    );
    assert.equal(afterSkip.workers, 1);
    assert(afterSkip.started[3].when < afterSkip.started[2].when - 120);
    assert(Math.abs(afterSkip.started[3].when + 120 - afterSkip.started[4].when - 1.2) < 0.0001);
    assert(await skip.isEnabled());
    // Lifecycle teardown still applies with no separate Stop button.
    await page.evaluate((path) => window.useNuxtApp().$router.push(path), routes[0]);
    await page.waitForFunction(() => radioProbe.audio[0].state === "closed");
    assert.equal(await page.evaluate(() => radioProbe.closed), 1);
    await page.evaluate((path) => window.useNuxtApp().$router.push(path), track);
    await station(page).click();
    assert.equal(await volume(page), "100%");
    await panel(page).getByRole("button", { name: "Включить" }).click();
    await page.waitForFunction(() => radioProbe.started.length >= 6);
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.evaluate(() => radioProbe.audio.length), 0);
    console.log(
      "Natural and manual joins, reuse of queued audio, repeated Next, teardown, no resume on reload: pass.",
    );
  }

  // A phone can be wider than the rail breakpoint in landscape. A narrow
  // desktop can have a mouse. Neither may fetch controls or start audio.
  for (const [width, height, touch] of [
    [390, 740, true],
    [932, 430, true],
    [832, 740, false],
  ]) {
    const device = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
    });
    await strictLocal(device, origin);
    await signInFixture(device.request, origin, accounts.learner.login);
    const probe = await device.newPage();
    const seen = requests(probe, origin);
    probe.on("pageerror", (e) => errors.push(e.message));
    await probe.goto(origin + href, { waitUntil: "networkidle" });
    await account(probe).scrollIntoViewIfNeeded();
    await account(probe).focus();
    await probe.keyboard.press("Enter");
    await probe.getByRole("button", { name: "Выйти", exact: true }).waitFor();
    await probe.waitForLoadState("networkidle");
    assert.equal(await probe.locator(".s-nav-radio").count(), 0);
    assert.equal(await panel(probe).count(), 0);
    await noPlayback(probe, "ineligible device");
    noRadioResources(seen, "ineligible device");
    await device.close();
  }
  console.log("Narrow desktop, portrait and landscape touch-only: no radio or radio assets.");

  const reduced = await browser.newContext({
    viewport: { width: 980, height: 740 },
    colorScheme: "dark",
    reducedMotion: "reduce",
  });
  await strictLocal(reduced, origin);
  await signInFixture(reduced.request, origin, accounts.learner.login);
  await reduced.addCookies([{ name: "startodel-theme", value: "dark", url: origin }]);
  const desk = await reduced.newPage();
  const reducedRequests = requests(desk, origin);
  desk.on("pageerror", (e) => errors.push(e.message));
  await desk.goto(origin + href, { waitUntil: "networkidle" });
  await noPlayback(desk, "fresh authenticated page, before menu");
  noRadioResources(reducedRequests, "fresh authenticated page, before menu", ["navigation"]);
  await desk.locator(".s-rail").getByRole("button", { name: "Радио для учёбы" }).click();
  await panel(desk).waitFor();
  await noPlayback(desk, "desktop radio open, before Play");
  noRadioResources(reducedRequests, "desktop radio open, before Play", loaded);
  const rect = await panel(desk).boundingBox();
  assert(rect && rect.x >= 0 && rect.x + rect.width <= 980 && rect.y + rect.height <= 740);
  assert(await desk.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  const trackBox = await panel(desk).locator(".s-learning-radio-station__slider").boundingBox();
  assert(trackBox && trackBox.height >= 44);
  await desk.mouse.click(trackBox.x + trackBox.width / 2, trackBox.y + trackBox.height / 2);
  assert.equal(await volume(desk), "50%");
  await panel(desk).getByRole("button", { name: "Включить" }).click();
  await desk.waitForFunction(() => radioProbe.started.length === 2, null, { timeout: 25_000 });
  assert.deepEqual(await desk.evaluate(() => radioProbe.samples), [120 * 24000, 180 * 24000]);
  assert.equal(await signal(desk).count(), 5);
  assert(
    await signal(desk)
      .first()
      .evaluate((bar) => bar.getAnimations().length === 0),
  );
  // Safari's hardware interruption cannot be induced reliably from CI. Drive the real
  // Chromium context's event path with the state Safari reports, then let its native
  // suspend/resume and clock verify that the UI and transport agree.
  const interrupted = () =>
    desk.evaluate(() => {
      const audio = radioProbe.audio[0];
      Object.defineProperty(audio, "state", { value: "interrupted", configurable: true });
      audio.dispatchEvent(new Event("statechange"));
    });
  const externalReturn = () =>
    desk.evaluate(async () => {
      const audio = radioProbe.audio[0];
      Reflect.deleteProperty(audio, "state");
      await audio.resume();
    });
  const resume = panel(desk).getByRole("button", { name: "Продолжить" });
  await desk.setViewportSize({ width: 832, height: 740 });
  await station(desk).waitFor({ state: "hidden" });
  await panel(desk).waitFor({ state: "hidden" });
  await desk.waitForFunction(() => radioProbe.audio[0].state === "suspended");
  await desk.setViewportSize({ width: 833, height: 740 });
  await station(desk).click();
  await resume.waitFor();
  assert.equal(await desk.evaluate(() => radioProbe.audio[0].state), "suspended");
  assert.equal(await signal(desk).count(), 0);
  assert.equal(await volume(desk), "50%");
  await resume.click();
  await desk.waitForFunction(() => radioProbe.audio[0].state === "running");
  await interrupted();
  await resume.waitFor();
  await externalReturn();
  await desk.waitForFunction(() => radioProbe.audio[0].state === "suspended");
  assert(await resume.isVisible());
  assert.equal(await desk.evaluate(() => radioProbe.started.length), 2);
  await resume.click();
  await desk.waitForFunction(() => radioProbe.audio[0].state === "running");
  await panel(desk).getByRole("button", { name: "Пауза" }).click();
  await desk.waitForFunction(() => radioProbe.audio[0].state === "suspended");
  await interrupted();
  await externalReturn();
  await desk.waitForFunction(() => radioProbe.audio[0].state === "suspended");
  assert(await resume.isVisible());
  await resume.click();
  await desk.waitForFunction(() => radioProbe.audio[0].state === "running");
  console.log(
    "Simulated interruption and OS return preserve explicit Resume and deliberate pause.",
  );

  const genres = panel(desk).getByRole("button", { name: /Жанры/ });
  await genres.click();
  const ambient = panel(desk).getByRole("checkbox", { name: "Эмбиент" });
  const beats = panel(desk).getByRole("checkbox", { name: "Мягкие биты" });
  assert(await beats.isDisabled());
  await ambient.click();
  assert.match(await genres.innerText(), /Микс · 2/);
  await desk.setViewportSize({ width: 833, height: 365 });
  const popup = desk.getByRole("dialog").filter({ has: panel(desk) });
  await station(desk).scrollIntoViewIfNeeded();
  await desk.waitForFunction(() => {
    const rect = document
      .querySelector(".s-learning-radio-station")
      ?.closest('[role="dialog"]')
      ?.getBoundingClientRect();
    return rect && rect.top >= 0 && rect.bottom <= innerHeight;
  });
  const small = await popup.boundingBox();
  assert(
    small &&
      small.x >= 0 &&
      small.y >= 0 &&
      small.x + small.width <= 833 &&
      small.y + small.height <= 365,
  );
  assert(await popup.evaluate((e) => e.scrollWidth <= e.clientWidth));
  await desk.screenshot({
    path: ".screenshots/radio/Study-radio-expanded-dark.png",
    animations: "disabled",
  });
  await panel(desk).getByRole("checkbox", { name: "Мягкий хаус" }).scrollIntoViewIfNeeded();
  await beats.click();
  await desk.setViewportSize({ width: 980, height: 740 });
  await desk.waitForFunction(() => radioProbe.jobs.length === 3 && radioProbe.started.length === 3);
  assert.deepEqual(await desk.evaluate(() => radioProbe.jobs.map((job) => job.preset)), [
    "pocket",
    "pocket",
    "ambient",
  ]);
  assert.equal(await desk.evaluate(() => radioProbe.audio.length), 1);
  assert(await ambient.isDisabled());
  await genres.click();
  await desk.screenshot({
    path: ".screenshots/radio/Study-radio-desktop-dark.png",
    animations: "disabled",
  });
  await nextTrack(desk).click();
  await desk.waitForFunction(() => radioProbe.started.length === 5);
  assert.deepEqual(await desk.evaluate(() => radioProbe.jobs.map(({ preset }) => preset)), [
    "pocket",
    "pocket",
    "ambient",
    "ambient",
  ]);
  assert.deepEqual(
    await desk.evaluate(() => radioProbe.jobs.map((job) => job.seconds)),
    [120, 180, 180, 120],
  );
  await signInFixture(reduced.request, origin, accounts.owner.login);
  const ownerId = await refreshSession(desk);
  assert.notEqual(ownerId, learnerId);
  await desk.waitForFunction(
    () => radioProbe.audio.length === 1 && radioProbe.audio[0].state === "closed",
  );
  assert.match(await panel(desk).innerText(), /Мягкие биты/);
  assert.equal(await volume(desk), "20%");
  await level(desk).press("ArrowRight");
  assert.equal(await volume(desk), "21%");
  await signInFixture(reduced.request, origin, accounts.learner.login);
  assert.equal(await refreshSession(desk), learnerId);
  assert.match(await panel(desk).innerText(), /Эмбиент/);
  assert.equal(await volume(desk), "50%");
  assert.equal(await desk.evaluate(() => radioProbe.audio.length), 1);
  assert.deepEqual(
    await desk.evaluate(
      ([owner, learner]) => [
        JSON.parse(localStorage.getItem("startodel-study-music:" + owner)),
        JSON.parse(localStorage.getItem("startodel-study-music:" + learner)),
      ],
      [ownerId, learnerId],
    ),
    [
      { genres: ["pocket"], volume: 21 },
      { genres: ["ambient"], volume: 50 },
    ],
  );
  console.log("Same-document account switch stopped the Worker and isolated both preference keys.");
  // Delay the next piece's delivery to the app through logout. The current
  // source is playing, with one render pending and no skippable buffer.
  await desk.evaluate(() => (radioProbe.holdSample = radioProbe.samples.length + 2));
  await panel(desk).getByRole("button", { name: "Включить" }).click();
  await desk.waitForFunction(() => radioProbe.audio.length === 2);
  await interrupted(); // The first context was closed on account switch.
  await panel(desk).getByRole("button", { name: "Пауза" }).waitFor();
  assert.equal(await desk.evaluate(() => radioProbe.audio[1].state), "running");
  await desk.evaluate(() => Reflect.deleteProperty(radioProbe.audio[0], "state"));

  await desk.waitForFunction(() => !!radioProbe.held, null, { timeout: 25_000 });
  assert(await nextTrack(desk).isDisabled());
  await account(desk).click();
  await panel(desk).waitFor({ state: "hidden" });
  assert.equal(await station(desk).getAttribute("aria-expanded"), "false");
  assert.equal(await desk.getByRole("dialog").count(), 1);
  await desk.getByRole("button", { name: "Выйти", exact: true }).click();
  await desk.waitForFunction(
    () => !radioProbe.audio.length || radioProbe.audio.every((audio) => audio.state === "closed"),
  );
  await panel(desk).waitFor({ state: "hidden" });
  await station(desk).waitFor({ state: "hidden" });
  assert(
    await desk.evaluate(() => {
      const p = radioProbe;
      p.held.dispatchEvent(new MessageEvent("message", { data: null }));
      return p.workers.length === 2 && p.closed === 2 && p.audio.every((a) => a.state === "closed");
    }),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Rail resize, deliberate resume, volume, genre and queue replacement, logout, no page errors: pass.",
  );
} finally {
  await browser?.close();
  await Promise.all(servers.map((server) => server.stop()));
  github.close();
}
