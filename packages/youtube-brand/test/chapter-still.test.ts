import { loadImage } from "@napi-rs/canvas";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vite-plus/test";
import {
  brandFile,
  chapterLayout,
  drawChapterRail,
  ForbiddenCopyError,
  renderChapterStill,
} from "../src/index.ts";
import { ensureFonts } from "../src/node/fonts.ts";
import { createPen } from "../src/node/pen.ts";
import { FONT_FILES } from "../src/paths.ts";
import { countPixels } from "./pixels.ts";

const copy = { label: "Глава", ordinal: 2, title: "Почему таймер ждёт 50 мс" };
const official = readFileSync(new URL("../../../apps/web/public/brand/logo.svg", import.meta.url));

test.each([
  ["1280x720", 1],
  ["1920x1080", 1.5],
] as const)("%s leaves every screen and camera pixel transparent", async (layout, scale) => {
  const frame = await renderChapterStill(copy, layout);
  const x = 936 * scale;
  const w = 344 * scale;
  const h = 464 * scale;
  expect(chapterLayout(layout)).toEqual({
    width: 1280 * scale,
    height: 720 * scale,
    screen: { x: 0, y: 0, width: x, height: 720 * scale },
    camera: { x, y: h, width: w, height: 256 * scale },
    rail: { x, y: 0, width: w, height: h },
  });
  expect([frame.png.readUInt32BE(16), frame.png.readUInt32BE(20)]).toEqual([
    1280 * scale,
    720 * scale,
  ]);
  let errors = 0;
  for (let y = 0; y < frame.height; y++) {
    for (let i = 0; i < frame.width; i++) {
      const expected = i >= x && y < h ? 255 : 0;
      if (frame.pixels[4 * (y * frame.width + i) + 3] !== expected) errors++;
    }
  }
  expect(errors).toBe(0);
  const rail = await renderChapterStill(copy, layout, true);
  expect([rail.width, rail.height]).toEqual([w, h]);
  const crop = frame.pen.getImageData(x, 0, w, h).data;
  expect(Buffer.from(crop).equals(Buffer.from(rail.pixels))).toBe(true);
  for (const [rgb, min] of [
    [0xf3f0e8, 90000],
    [0x141413, 7000],
    [0xb34312, 25000],
    [0xffffff, 1200],
  ]) {
    expect(countPixels(crop, rgb)).toBeGreaterThan(min * scale ** 2);
  }

  // Compare the entire header to the unmodified product export at its native aspect.
  expect(readFileSync(brandFile("logo.svg")).equals(official)).toBe(true);
  const logo = await loadImage(official);
  expect([logo.width, logo.height]).toEqual([189, 32]);
  const master = createPen(344 * 3, 96 * 3);
  master.fillStyle = "#f3f0e8";
  master.fillRect(0, 0, master.width, master.height);
  master.drawImage(logo, 28 * 3, 32 * 3, (189 * 132) / 32, 132);
  const header = createPen(w, 96 * scale);
  header.ctx.imageSmoothingQuality = "high";
  header.drawImage(master.image(), 0, 0, w, header.height);
  expect(header.rgba().equals(Buffer.from(crop.subarray(0, w * header.height * 4)))).toBe(true);
});

test.each(
  [
    ["Цикл", "событий"],
    ["Почему", "таймер", "ждёт 50 мс"],
    ["Как", "работает", "Promise.all"],
    ["Почему", "таймер", "срабатывает", "позже срока"],
  ].map((lines) => ({ lines })),
)("keeps all title lines in the type area: $lines", async ({ lines }) => {
  ensureFonts();
  const pen = createPen(344 * 3, 464 * 3);
  const text = vi.spyOn(pen, "fillText");
  drawChapterRail(
    pen,
    { ...copy, title: lines.join(" ") },
    {
      logo: await loadImage(official),
      monoBold: FONT_FILES.monoBoldFamily,
      sansBold: FONT_FILES.sansBoldFamily,
    },
  );
  expect(text.mock.calls.map(([line]) => line)).toEqual([...lines, "02", "ГЛАВА"]);
  // No ink is allowed in the margins or in the gutters above and below the title.
  for (const [x, y, w, h] of [
    [0, 96, 26, 260],
    [318, 96, 26, 260],
    [0, 80, 344, 24],
    [0, 348, 344, 28],
  ]) {
    const strip = pen.getImageData(x * 3, y * 3, w * 3, h * 3);
    expect(countPixels(strip.data, 0xf3f0e8)).toBe(strip.width * strip.height);
  }
});

test("rejects uncertain geometry, bad copy and overflow instead of clipping", async () => {
  await expect(renderChapterStill(copy, "720x1280")).rejects.toThrow("--layout");
  for (const ordinal of [0, 1.5, 100]) {
    await expect(renderChapterStill({ ...copy, ordinal }, "1280x720")).rejects.toThrow("--ordinal");
  }
  for (const title of ["  ", "x".repeat(80), "Очень длинная строка ".repeat(10)]) {
    await expect(renderChapterStill({ ...copy, title }, "1280x720")).rejects.toThrow("--title");
  }
  await expect(
    renderChapterStill({ ...copy, label: "Слишком длинная метка" }, "1280x720"),
  ).rejects.toThrow("--label");
  await expect(renderChapterStill({ ...copy, title: "Каждую неделю" }, "1280x720")).rejects.toThrow(
    ForbiddenCopyError,
  );
});

test("the chapter CLI writes the native rail and refuses style overrides", async () => {
  const directory = mkdtempSync(join(tmpdir(), "youtube-chapter-"));
  try {
    const file = join(directory, "chapter.png");
    const args = [
      fileURLToPath(new URL("../src/cli.ts", import.meta.url)),
      "chapter",
      "--layout",
      "1920x1080",
      "--label",
      copy.label,
      "--ordinal",
      "02",
      "--title",
      copy.title,
      "--rail-only",
      "--still",
      file,
    ];
    execFileSync(process.execPath, args);
    expect(readFileSync(file).equals((await renderChapterStill(copy, "1920x1080", true)).png)).toBe(
      true,
    );
    expect(() =>
      execFileSync(process.execPath, [...args, "--background", "none"], { stdio: "pipe" }),
    ).toThrow("Unknown chapter option");
  } finally {
    rmSync(directory, { recursive: true });
  }
});
