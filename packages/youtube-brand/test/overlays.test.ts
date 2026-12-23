import { loadImage } from "@napi-rs/canvas";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vite-plus/test";
import { chromePath, chromium } from "../../../apps/web/test/browser.ts";
import { overlayFile } from "../src/index.ts";
import { createPen } from "../src/node/pen.ts";
import { countPixels } from "./pixels.ts";
import { COPPER, INK } from "../src/tokens.ts";

test("both OBS overlays use the renderer's ink and copper", () => {
  for (const name of ["layout.html", "lower-third.html"]) {
    const html = readFileSync(overlayFile(name), "utf8").toLowerCase();
    expect(html).toContain(INK.toLowerCase());
    expect(html).toContain(COPPER.toLowerCase());
  }
});

test("the offline lower third embeds the complete light product logo byte for byte", () => {
  const html = readFileSync(overlayFile("lower-third.html"), "utf8");
  const source = readFileSync(new URL("../../../apps/web/public/brand/logo.svg", import.meta.url));
  expect(Buffer.from(html).includes(source)).toBe(true);
  expect(html.match(/<svg\b/g)).toHaveLength(1);
  expect(html).not.toMatch(/<img\b|class="word"/);
});

const executablePath = chromePath();
describe.runIf(!!executablePath)("OBS in Chromium", () => {
  let browser: Awaited<ReturnType<typeof chromium.launch>>;

  // Wait once for the DevTools handshake. Let Playwright report its launch log
  // before the hook deadline, outside either overlay's rendering budget.
  beforeAll(async () => {
    browser = await chromium.launch({ executablePath, timeout: 30_000 });
    return () => browser.close();
  }, 35_000);

  test("the OBS logo retains its aspect and the lesson stays in place", async () => {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    try {
      await page.route("**/*", (route) => route.abort());
      await page.setContent(readFileSync(overlayFile("lower-third.html"), "utf8"));
      const bar = await page.locator(".bar").boundingBox();
      expect(bar).toEqual({ x: 0, y: 930, width: 1920, height: 150 });
      const logo = await page.locator(".bar > svg").boundingBox();
      if (!logo) throw new Error("No visible product logo");
      expect(logo.x).toBe(32);
      expect(logo.width).toBeCloseTo(275.2, 1);
      expect(logo.height).toBeCloseTo((logo.width * 32) / 189, 1);
      expect(logo.y + logo.height / 2).toBeCloseTo(1006.5, 1);
      const copy = await page.locator(".copy").boundingBox();
      expect(copy?.x).toBeCloseTo(335.2, 1);
    } finally {
      await page.close();
    }
  }, 30_000);

  test("the OBS guide fills both canvases with content, widget and camera only", async () => {
    const page = await browser.newPage();
    try {
      await page.route("**/*", (route) =>
        route.request().resourceType() === "document"
          ? route.fulfill({ path: overlayFile("layout.html") })
          : route.abort(),
      );
      for (const [width, height, split, top] of [
        [1280, 720, 936, 464],
        [1920, 1080, 1404, 696],
      ]) {
        await page.setViewportSize({ width, height });
        const url = "http://127.0.0.1/overlays/layout.html";
        await page.goto(url);
        const regions = [
          [".screen", 0, 0, split, height, 0xf3f0e8],
          [".widget", split, 0, width - split, top, 0x141413],
          [".camera", split, top, width - split, height - top, 0xb34312],
        ] as const;
        expect(await page.locator("section").count()).toBe(3);
        for (const [selector, x, y, w, h] of regions) {
          const slot = page.locator(selector);
          expect(await slot.boundingBox()).toEqual({ x, y, width: w, height: h });
          await slot.getByText(w + " × " + h, { exact: true }).waitFor({ timeout: 2000 });
        }
        await page.goto(url + "#live");
        const frame = createPen(width, height);
        frame.drawImage(await loadImage(await page.screenshot({ omitBackground: true })), 0, 0);
        for (const [, x, y, w, h, rgb] of regions) {
          expect(countPixels(frame.getImageData(x, y, w, h).data, rgb)).toBe(w * h);
        }
      }
    } finally {
      await page.close();
    }
  }, 30_000);
});
