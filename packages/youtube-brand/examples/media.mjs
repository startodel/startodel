// Local proofs. Run from the workspace root after pnpm build with a local lab database and Chromium.
import { loadImage } from "@napi-rs/canvas";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, chromePath } from "../../../apps/web/test/browser.ts";
import { freePort, startScreenshotServer } from "../../../apps/web/test/screenshot-server.mjs";
import { END_CARD_PRESETS, renderCaptionStill, renderEndCardStill } from "../src/index.ts";
import { phoneProof } from "../src/node/board.ts";
import { createPen } from "../src/node/pen.ts";
import { FONT_FILES } from "../src/paths.ts";
import { BOARD, COPPER, FRAME_H, FRAME_W, INK } from "../src/tokens.ts";

const output = ".screenshots/media";
await mkdir(output, { recursive: true });
async function proof(name, png) {
  await writeFile(`${output}/${name}.png`, png);
  await writeFile(`${output}/${name}-360.png`, phoneProof(await loadImage(png)));
}

// Keep the real caption renderer on a neutral camera matte and a readable code sample.
const words = [
  { text: "таймер", start: 0.1, end: 0.5 },
  { text: "ждёт", start: 0.5, end: 1.0 },
];
const caption = await renderCaptionStill(words, 0.7, undefined, null);
const short = createPen(FRAME_W, FRAME_H);
short.fillStyle = INK;
short.fillRect(0, 0, FRAME_W, 808);
short.fillStyle = BOARD;
short.fillRect(0, 808, FRAME_W, FRAME_H - 808);
short.textAlign = "center";
short.font = `36px "${FONT_FILES.monoMediumFamily}"`;
short.fillText("КАМЕРА   1080 × 808", 540, 360);
short.textAlign = "left";
short.fillStyle = COPPER;
short.fillText("NODE.JS", 90, 965);
short.font = `76px "${FONT_FILES.sansBoldFamily}"`;
short.fillStyle = INK;
short.fillText("Что выведет код?", 86, 1085);
short.font = `55px "${FONT_FILES.monoMediumFamily}"`;
["setTimeout(() => {", "  console.log(2)", "}, 0)", "", "console.log(1)"].forEach((line, i) =>
  short.fillText(line, 90, 1240 + i * 88),
);
await writeFile(output + "/short-clean.png", short.png());
await writeFile(output + "/words.json", JSON.stringify(words));
short.drawImage(caption.pen.image(), 0, 0);
await proof("short", short.png());
await proof("endcard", renderEndCardStill(END_CARD_PRESETS.node).png);

// Capture the real local Lesson and public widget in demo mode. Do not read the live feed.
const port = await freePort();
const origin = "http://127.0.0.1:" + port;
const server = startScreenshotServer({
  cwd: process.cwd(),
  port,
  env: {
    ...process.env,
    NODE_ENV: "test",
    SMTP_HOST: "",
    NUXT_APP_SECRET: randomBytes(32).toString("hex"),
    NUXT_PUBLIC_DESIGN_SHOWCASE: "true",
  },
});

let browser;
try {
  await server.ready();
  browser = await chromium.launch({ executablePath: chromePath() });
  const page = await browser.newPage({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || url.pathname === "/api/public/overlay") return route.abort();
    if (/^\/(overlays|fonts)\/[\w-]+\.(html|ttf)$/.test(url.pathname)) {
      return route.fulfill({
        path: fileURLToPath(new URL("../assets" + url.pathname, import.meta.url)),
      });
    }
    return route.continue();
  });
  async function capture(path, width, height) {
    await page.setViewportSize({ width, height });
    const response = await page.goto(origin + path, { waitUntil: "networkidle" });
    if (response) assert.ok(response.ok(), path);
    await page.evaluate(() => document.fonts.ready);
    return page.screenshot({ omitBackground: true, animations: "disabled" });
  }

  // An exact 43:58 source with enough CSS height for the widget header even at 720p.
  const widget = await loadImage(await capture("/ru/overlay?demo=1", 387, 522));
  const column = await page.locator(".s-overlay__column").boundingBox();
  assert.ok(column && column.y >= 0 && column.y + column.height <= widget.height);
  assert.ok(column.x >= 0 && column.x + column.width <= widget.width);
  assert.equal(await page.locator(".s-overlay__signal").innerText(), "Демо");
  assert.ok(await page.locator(".s-overlay__event:visible").count());

  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
  ]) {
    const name = height === 720 ? "layout-720" : "layout";
    await proof(name + "-guide", await capture("/overlays/layout.html", width, height));
    const matte = await loadImage(await capture("/overlays/layout.html#live", width, height));
    const screen = await page.locator(".screen").boundingBox();
    const slot = await page.locator(".widget").boundingBox();
    const camera = await page.locator(".camera").boundingBox();
    assert.equal(slot.width * widget.height, slot.height * widget.width);
    const lesson = await loadImage(
      await capture("/design/screens/lesson?chrome=0", screen.width, screen.height),
    );
    const frame = createPen(width, height);
    frame.drawImage(matte, 0, 0);
    frame.drawImage(lesson, screen.x, screen.y);
    frame.drawImage(widget, slot.x, slot.y, slot.width, slot.height);
    frame.fillStyle = INK;
    frame.fillRect(camera.x, camera.y, camera.width, camera.height);
    frame.fillStyle = BOARD;
    frame.textAlign = "center";
    // Match the neutral camera in the chapter proof so only the widget changes between frames.
    for (const [label, size, alpha, offset] of [
      ["КАМЕРА", 18, 0.72, 0.48],
      [`${camera.width} × ${camera.height}`, 14, 0.5, 0.58],
    ]) {
      frame.font = `${(size * height) / 720}px "${FONT_FILES.monoMediumFamily}"`;
      frame.globalAlpha = alpha;
      frame.fillText(label, camera.x + camera.width / 2, camera.y + camera.height * offset);
    }
    await proof(name, frame.png());
  }
  const lower = await capture(
    "/overlays/lower-third.html?lesson=Почему%20таймер%20ждёт",
    1920,
    1080,
  );
  assert.equal(await page.locator("#lesson").textContent(), "Почему таймер ждёт");
  assert.ok(await page.locator(".bar > svg").isVisible());
  await proof("lower-third", lower);
} finally {
  await browser?.close();
  await server.stop();
}
console.log(output);
