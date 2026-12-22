// Local proofs. Run from the workspace root with Chromium installed.
import { loadImage } from "@napi-rs/canvas";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium, chromePath } from "../../../apps/web/test/browser.ts";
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

const browser = await chromium.launch({ executablePath: chromePath() });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  // Serve only the bundled overlay resources in memory. No server or file:// access.
  await page.route("**/*", (route) => {
    const { pathname } = new URL(route.request().url());
    if (!/^\/(overlays|fonts|brand)\/[\w-]+\.(html|ttf|png)$/.test(pathname)) return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL("../assets" + pathname, import.meta.url)) });
  });
  for (const name of ["layout", "lower-third"]) {
    const url = new URL("http://127.0.0.1/overlays/" + name + ".html");
    if (name === "lower-third") url.searchParams.set("lesson", "Почему таймер ждёт");
    await page.goto(url.href);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(() => [...document.fonts].every((font) => font.status === "loaded")),
    );
    if (name === "lower-third") {
      assert.equal(await page.locator("#lesson").textContent(), "Почему таймер ждёт");
      assert.ok(await page.locator(".logo").evaluate((img) => img.naturalWidth > 0));
    }
    await proof(name, await page.screenshot({ omitBackground: true }));
  }
} finally {
  await browser.close();
}
console.log(output);
