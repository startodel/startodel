import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";

const require = createRequire(resolve(process.env.PLAYWRIGHT_ROOT || "apps/web", "package.json"));
const { chromium } = require("playwright");
const child = spawn(process.execPath, ["scripts/lofi-pilot/serve.mjs", ...process.argv.slice(2)], {
  stdio: ["ignore", "pipe", "inherit"],
});
const exited = once(child, "exit");
const renderer = "http://127.0.0.1:4197";
try {
  let output = "";
  await Promise.race([
    new Promise((resolve) =>
      child.stdout.on("data", (chunk) => {
        process.stdout.write(chunk);
        output += chunk;
        if (output.includes("loopback only")) resolve();
      }),
    ),
    exited.then(([status]) => {
      throw Error("Renderer exited early: " + status);
    }),
    delay(45_000, undefined, { ref: false }).then(() => {
      throw Error("Renderer did not bind");
    }),
  ]);
  const ts = await readFile("apps/web/app/radio/pilot-player.ts", "utf8");
  const vue = await readFile(require.resolve("vue/dist/vue.runtime.esm-browser.prod.js"));
  const app = createServer((req, res) => {
    res.setHeader("Content-Type", "text/javascript");
    if (req.url === "/pilot.js" || req.url === "/pilot-prod.js") {
      return res.end(
        stripTypeScriptTypes(ts.replace("import.meta.dev", String(req.url === "/pilot.js"))),
      );
    }
    if (req.url === "/vue.js") return res.end(vue);
    const module = req.url === "/production" ? "pilot-prod.js" : "pilot.js";
    res.setHeader("Content-Type", "text/html");
    res.end(`<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"vue":"/vue.js"}}</script>
<button id="play">Play</button><button id="pause">Pause / resume</button><button id="stop">Stop</button>
<script type="module">
import {ref} from "vue";
import {createPilotPlayer} from "./${module}";
const stock={phase:ref("off"),volume:ref(20),genres:ref(["lofi","jazz"]),canSkip:ref(false),canRetry:ref(false),
  start(){stock.phase.value="playing"},stop(){stock.phase.value="off"},toggle(){},suspend(){},
  setVolume(){},setGenre(){},skip(){},retryPreload(){},preferences(){}};
window.radio=createPilotPlayer(stock);
document.querySelector("#play").onclick=()=>radio.start();
document.querySelector("#pause").onclick=()=>radio.toggle();
document.querySelector("#stop").onclick=()=>radio.stop();
</script>`);
  });
  await new Promise((r) => app.listen(0, "127.0.0.1", r));
  const parent = "http://127.0.0.1:" + app.address().port;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const samples = new Set(),
      responses = new Set(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      const url = new URL(r.url());
      responses.add(url.origin);
      if (r.ok() && url.pathname.endsWith(".mp3")) samples.add(url.pathname);
    });
    const realtime = process.env.LOFI_PILOT_REALTIME === "1";
    await page.addInitScript((realtime) => {
      if (window.parent === window) return;
      // oxlint-disable-next-line typescript/unbound-method -- Preserve the native receiver with .call.
      const native = AudioNode.prototype.connect;
      const taps = new WeakMap();
      window.audioProbe = {
        blocks: 0,
        peak: 0,
        state: "none",
        time: 0,
        quietFrames: 0,
        deadline: 0,
      };
      // Only accelerate the pilot's inaudible one-frame end marker. The score,
      // volume, browser context, sample bank and live rendering are unmodified.
      // oxlint-disable-next-line typescript/unbound-method -- Preserve the native receiver with .call.
      const nativeStop = AudioBufferSourceNode.prototype.stop;
      AudioBufferSourceNode.prototype.stop = function (end) {
        if (this.loop && this.buffer?.length === 1 && end) {
          const start = this.context.currentTime;
          audioProbe.deadline = end - start;
          if (!realtime) return nativeStop.call(this, start + audioProbe.deadline / 12);
        }
        return nativeStop.call(this, end);
      };
      AudioNode.prototype.connect = function (node, ...args) {
        const result = native.call(this, node, ...args);
        if (node instanceof AudioDestinationNode) {
          const ctx = this.context;
          if (!taps.has(ctx)) {
            const tap = ctx.createScriptProcessor(4096, 2, 2);
            const mute = ctx.createGain();
            mute.gain.value = 0;
            taps.set(ctx, tap);
            native.call(tap, mute);
            native.call(mute, ctx.destination);
            ctx.addEventListener("statechange", () => {
              audioProbe.state = ctx.state;
              audioProbe.time = ctx.currentTime;
            });
            tap.onaudioprocess = (e) => {
              let peak = 0;
              for (const value of e.inputBuffer.getChannelData(0))
                peak = Math.max(peak, Math.abs(value));
              if (peak > 0.004) audioProbe.blocks++;
              audioProbe.quietFrames = peak < 1e-5 ? audioProbe.quietFrames + 1 : 0;
              audioProbe.peak = Math.max(audioProbe.peak, peak);
            };
          }
          native.call(this, taps.get(ctx), ...args);
        }
        return result;
      };
    }, realtime);
    await page.goto(parent, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(
      () => window.radio?.phase.value === "off" && radio.localPilot.value,
      null,
      { timeout: 100_000 },
    );
    const frame = page.frames().find((f) => new URL(f.url()).origin === renderer);
    assert(frame);
    assert.equal([...samples].filter((f) => f.includes("NonStopElectric/")).length, 9);
    for (const n of ["kick", "snare", "hat"])
      assert(samples.has("/assets/engine/DrumSamples/" + n + ".mp3"));
    await page.evaluate(() => {
      const nonce = new URL(document.querySelector("iframe").src).searchParams.get("session");
      window.postMessage({ source: "startodel-lofi", type: "failed", nonce }, location.origin);
    });
    assert(await page.evaluate(() => radio.localPilot.value));
    await page.locator("#play").click();
    await page.waitForFunction(
      () => window.radio.phase.value === "playing" && radio.localPilot.value,
      null,
      { timeout: 7500 },
    );
    await frame.waitForFunction(() => window.audioProbe.blocks > 10);
    const before = await frame.evaluate(() => window.audioProbe);
    assert(before.peak > 0);
    assert(Math.abs(before.deadline - 120) < 0.03);
    await page.evaluate(() => radio.setVolume(0));
    await frame.waitForFunction(() => window.audioProbe.quietFrames >= 4);
    const muted = await frame.evaluate(() => window.audioProbe.blocks);
    await delay(350);
    assert.equal((await frame.evaluate(() => window.audioProbe)).blocks, muted);
    await page.evaluate(() => radio.setVolume(100));
    await frame.waitForFunction((count) => window.audioProbe.blocks > count + 3, muted);
    await page.locator("#pause").click();
    await page.waitForFunction(() => window.radio.phase.value === "paused");
    await delay(110);
    const paused = await frame.evaluate(() => window.audioProbe);
    await delay(410);
    assert.equal(paused.state, "suspended");
    assert.equal((await frame.evaluate(() => window.audioProbe)).blocks, paused.blocks);
    assert.equal(await frame.evaluate(() => window.audioProbe.time), paused.time);
    assert(!frame.isDetached());
    await page.locator("#pause").click();
    await page.waitForFunction(() => window.radio.phase.value === "playing");
    await frame.waitForFunction((count) => window.audioProbe.blocks > count + 3, paused.blocks);
    if (!frame.isDetached()) {
      await page.waitForEvent("framedetached", {
        predicate: (detached) => detached === frame,
        timeout: realtime ? 124_000 : 25_000,
      });
    }
    await page.waitForFunction(() => window.radio.phase.value === "off");
    const freshFrame = page.frames().find((f) => new URL(f.url()).origin === renderer);
    assert(freshFrame && freshFrame !== frame);
    assert.equal(await freshFrame.evaluate(() => window.audioProbe.blocks), 0);
    await page.locator("#play").click();
    await page.waitForFunction(() => window.radio.phase.value === "playing");
    await freshFrame.waitForFunction(() => window.audioProbe.blocks > 3);
    await page.locator("#stop").click();
    await page.waitForFunction(() => document.querySelectorAll("iframe").length === 0);
    assert(freshFrame.isDetached());
    assert.deepEqual(errors, []);
    assert.deepEqual(responses, new Set([parent, renderer]));

    const missing = await browser.newPage();
    await missing.clock.install();
    await missing.route(renderer + "/**", (r) => r.abort());
    await missing.goto(parent, { waitUntil: "domcontentloaded" });
    await missing.waitForFunction(() => window.radio?.localPilot.value);
    await missing.clock.fastForward(91_000);
    await missing.waitForFunction(() => !window.radio.localPilot.value);
    assert.equal(await missing.locator("iframe").count(), 0);
    assert.deepEqual(await missing.evaluate(() => radio.genres.value), ["lofi", "jazz"]);
    await missing.locator("#play").click();
    assert.equal(await missing.evaluate(() => radio.phase.value), "playing");

    const prod = await browser.newPage();
    await prod.route(renderer + "/**", () =>
      assert.fail("Production requested the local renderer"),
    );
    await prod.goto(parent + "/production", { waitUntil: "domcontentloaded" });
    await prod.waitForFunction(() => window.radio);
    assert.equal(await prod.locator("iframe").count(), 0);
    assert.deepEqual(await prod.evaluate(() => radio.genres.value), ["lofi", "jazz"]);
    console.log(
      "Chromium",
      browser.version(),
      "verified audible original playback, actual mute/restore, pause/resume, finite duration/replay, teardown, bad-message rejection, fallback, production isolation",
      { peak: before.peak },
    );
  } finally {
    await browser.close();
    await new Promise((r) => app.close(r));
  }
} finally {
  child.kill("SIGTERM");
  await exited;
}
