// Local proofs only. Run from the workspace root after pnpm build.
import { loadImage } from "@napi-rs/canvas";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromePath, chromium } from "../../../apps/web/test/browser.ts";
import { freePort, startScreenshotServer } from "../../../apps/web/test/screenshot-server.mjs";
import { chapterLayout, renderChapterStill } from "../src/index.ts";
import { createPen } from "../src/node/pen.ts";
import { FONT_FILES } from "../src/paths.ts";
import { BOARD, INK } from "../src/tokens.ts";

const output = ".screenshots/chapters";
const scenes = [
  ["loop", "1280x720", "Цикл событий", "/design/screens/track?chrome=0"],
  ["timer", "1920x1080", "Почему таймер ждёт 50 мс", "/design/screens/lesson?chrome=0"],
  ["code", "1920x1080", "Как работает Promise.all", "/ru/design/components"],
];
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
  await mkdir(output, { recursive: true });
  await server.ready();
  browser = await chromium.launch({ executablePath: chromePath() });
  for (const [index, [name, layout, title, route]] of scenes.entries()) {
    const { width, height, screen, camera } = chapterLayout(layout);
    const overlay = await renderChapterStill({ title, ordinal: index + 1, label: "Глава" }, layout);
    const scale = name === "code" ? 1.5 : 1;
    const theme = name === "timer" ? "dark" : "light";
    const context = await browser.newContext({
      viewport: { width: screen.width / scale, height: screen.height / scale },
      deviceScaleFactor: scale,
      colorScheme: theme,
      reducedMotion: "reduce",
    });
    await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
    await context.route("**/*", (request) =>
      new URL(request.request().url()).origin === origin ? request.continue() : request.abort(),
    );
    const page = await context.newPage();
    const response = await page.goto(origin + route, { waitUntil: "networkidle" });
    if (!response.ok()) throw new Error(`Could not capture ${route} (${response.status()})`);
    if (name === "loop") {
      await page.getByRole("button", { name: "Topic map", exact: true }).click();
      await page.locator(".s-board").evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.locator(".vue-flow__node").first().waitFor();
    }
    if (name === "code") {
      await page
        .locator("#specimen-diff-split")
        .getByRole("button", { name: "Развернуть" })
        .click();
      await page.getByRole("dialog").locator(".s-segmented__option").last().click();
    }
    await page.evaluate(() => document.fonts.ready);
    const capture = await loadImage(await page.screenshot({ animations: "disabled" }));
    await context.close();

    // Only the proof has a camera matte. The export leaves this rectangle transparent.
    const frame = createPen(width, height);
    frame.drawImage(capture, 0, 0);
    frame.fillStyle = INK;
    frame.fillRect(camera.x, camera.y, camera.width, camera.height);
    frame.fillStyle = BOARD;
    frame.textAlign = "center";
    frame.font = `${(18 * height) / 720}px "${FONT_FILES.monoMediumFamily}"`;
    frame.globalAlpha = 0.72;
    frame.fillText("КАМЕРА", camera.x + camera.width / 2, camera.y + camera.height * 0.48);
    frame.font = `${(14 * height) / 720}px "${FONT_FILES.monoMediumFamily}"`;
    frame.globalAlpha = 0.5;
    frame.fillText(
      `${camera.width} × ${camera.height}`,
      camera.x + camera.width / 2,
      camera.y + camera.height * 0.58,
    );
    frame.globalAlpha = 1;
    frame.drawImage(await loadImage(overlay.png), 0, 0);
    await writeFile(`${output}/${name}-frame.png`, frame.png());
    const phone = createPen(360, 203);
    phone.ctx.imageSmoothingQuality = "high";
    phone.drawImage(frame.image(), 0, 0, 360, 203);
    await writeFile(`${output}/${name}-360.png`, phone.png());
  }
  console.log(output);
} finally {
  await browser?.close();
  await server.stop();
}
