import { GlobalFonts, loadImage } from "@napi-rs/canvas";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, vi } from "vite-plus/test";
import { ForbiddenCopyError } from "../src/copy.ts";
import { drawBoard, POST_LABELS, type BoardCopy } from "../src/draw-board.ts";
import { renderBoard } from "../src/node/board.ts";
import { ensureFonts } from "../src/node/fonts.ts";
import { createPen } from "../src/node/pen.ts";
import { BOARD, COPPER, INK } from "../src/tokens.ts";
import { countPixels } from "./pixels.ts";

const thumbnail: BoardCopy = { kind: "thumbnail", lines: ["Таймер", "врёт?"] };
const official = readFileSync(new URL("../../../apps/web/public/brand/logo.svg", import.meta.url));

test("the media board uses the light product tokens and the whole outlined logo", async () => {
  const css = readFileSync(
    new URL("../../../apps/web/app/assets/design/tokens.css", import.meta.url),
    "utf8",
  );
  expect(css).toContain("--s-ink: light-dark(" + INK.toLowerCase() + ",");
  expect(css).toContain("--s-copper: light-dark(" + COPPER.toLowerCase() + ",");
  expect(BOARD).toBe("#f3f0e8");
  const { png, phone } = await renderBoard(thumbnail, "timer");
  const full = createPen(1280, 720);
  full.drawImage(await loadImage(png), 0, 0);
  expect([phone.readUInt32BE(16), phone.readUInt32BE(20)]).toEqual([360, 203]);
  const header = createPen(650, 140);
  header.fillStyle = BOARD;
  header.fillRect(0, 0, 650, 140);
  header.ctx.imageSmoothingQuality = "high";
  header.drawImage(await loadImage(official), 64, 56, (189 * 56) / 32, 56);
  expect(header.rgba().equals(Buffer.from(full.getImageData(0, 0, 650, 140).data))).toBe(true);
  const title = full.getImageData(64, 180, 584, 420).data;
  for (const color of [0x141413, 0xb34312])
    expect(countPixels(title, color)).toBeGreaterThan(10000);
  for (const [x, y, w, h] of [
    [0, 0, 63, 720],
    [650, 0, 20, 720],
    [1024, 624, 256, 96],
  ]) {
    expect(countPixels(full.getImageData(x, y, w, h).data, 0xf3f0e8)).toBe(w * h);
  }
});

test("headlines and access labels use the bundled faces and correct tier", async () => {
  ensureFonts();
  const logo = await loadImage(official);
  const pen = createPen(1280, 720);
  const text = vi.spyOn(pen, "fillText");
  const faces: string[] = [];
  text.mockImplementation(() => {
    faces.push(pen.font);
  });
  const lines = ["Когда нужен", "Worker?"];
  for (const [kind, label] of [
    ["public-video", "ВИДЕО ДЛЯ ВСЕХ"],
    ["lesson-stream", "УРОК · ПОДДЕРЖКА"],
    ["dev-stream", "РАЗРАБОТКА · ИНСАЙДЕР"],
  ] as const) {
    drawBoard(pen, { kind, lines }, { logo, art: logo });
    expect(text.mock.calls.at(-1)?.[0]).toBe(label);
    expect(faces.at(-1)).toContain('"Martian Mono Condensed Bold"');
    expect(faces.at(-2)).toContain('"Onest ExtraBold"');
  }
  expect(Object.keys(POST_LABELS)).toHaveLength(3);
  drawBoard(pen, thumbnail, { logo, art: logo });
  expect(faces.at(-1)).toContain('"Montserrat Black"');
  for (const family of ["Montserrat Black", "Martian Mono Condensed Bold", "Onest ExtraBold"])
    expect(GlobalFonts.has(family)).toBe(true);
  const opener = await renderBoard({ kind: "opener", label: "Node.js", lines }, "worker");
  expect([opener.png.readUInt32BE(16), opener.png.readUInt32BE(20)]).toEqual([1920, 1080]);
});

test("bad copy, overflow and missing layers stop the render", async () => {
  await expect(renderBoard(thumbnail)).rejects.toThrow("--art");
  await expect(
    renderBoard({ kind: "thumbnail", lines: ["каждую", "неделю"] }, "worker"),
  ).rejects.toThrow(ForbiddenCopyError);
  for (const lines of [[""], ["a", "b", "c"], ["x".repeat(60)]]) {
    await expect(renderBoard({ kind: "thumbnail", lines }, "timer")).rejects.toThrow("--lines");
  }
  await expect(
    renderBoard({ kind: "opener", label: "x".repeat(60), lines: ["Node.js"] }, "timer"),
  ).rejects.toThrow("--label");
});

test("a tall portrait scales uniformly and leaves the supporting graphic visible", async () => {
  ensureFonts();
  const pen = createPen(1280, 720);
  const draw = vi.spyOn(pen, "drawImage");
  const logo = await loadImage(official);
  const portrait = createPen(800, 1088).image();
  const art = createPen(1088, 544).image();
  drawBoard(pen, thumbnail, { logo, art, portrait });
  expect(draw.mock.calls.slice(1)).toEqual([
    [art, 672, 144, 320, 160],
    [portrait, 844, 176, 400, 544],
  ]);
  drawBoard(pen, thumbnail, { logo, portrait: createPen(800, 1328).image() });
  expect(draw.mock.calls.at(-1)?.slice(1)).toEqual([744, 56, 400, 664]);
});

test("the 9:16 Short cover keeps one subject and a two to four word hook", async () => {
  const copy: BoardCopy = { kind: "short-thumbnail", lines: ["Таймер", "врёт?"] };
  const { png, phone } = await renderBoard(copy, "timer");
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2160, 3840]);
  expect([phone.readUInt32BE(16), phone.readUInt32BE(20)]).toEqual([360, 640]);
  const pen = createPen(1080, 1920);
  const logo = await loadImage(official);
  const portrait = createPen(840, 1000).image();
  const draw = vi.spyOn(pen, "drawImage");
  drawBoard(pen, copy, { logo, portrait });
  expect(draw.mock.calls).toEqual([
    [logo, 96, 128, (189 * 72) / 32, 72],
    [portrait, 36, 720, 1008, 1200],
  ]);
  expect(countPixels(pen.getImageData(0, 720, 1080, 1200).data, 0xb34312)).toBeGreaterThan(700000);
  expect(() => drawBoard(pen, copy, { logo, art: logo, portrait })).toThrow("one subject");
  for (const lines of [["Сразу?"], ["Почему он", "всё ещё ждёт?"]])
    expect(() => drawBoard(pen, { ...copy, lines }, { logo, portrait })).toThrow("2–4");
});

test("the CLI places an external cutout intact over separate artwork and protects both files", async () => {
  const dir = mkdtempSync(join(tmpdir(), "board-"));
  const file = (name: string) => join(dir, name + ".png");
  const cli = fileURLToPath(new URL("../src/media.ts", import.meta.url));
  const run = (kind: string, out: string, ...args: string[]) =>
    execFileSync(
      process.execPath,
      [cli, kind, "--lines", "Worker|быстрее?", "--out", out, ...args],
      { stdio: "pipe" },
    );
  try {
    const sample = createPen(880, 1088);
    sample.fillStyle = "#316891";
    sample.fillRect(40, 100, 800, 988);
    sample.clearRect(100, 200, 320, 320);
    const original = sample.png();
    writeFileSync(file("portrait"), original);
    const args = ["--art", "worker", "--portrait", file("portrait")];
    run("thumbnail", file("output"), ...args);
    const image = await loadImage(readFileSync(file("output")));
    expect([image.width, image.height]).toEqual([1280, 720]);
    expect(readFileSync(file("output-360")).readUInt32BE(16)).toBe(360);
    const actual = createPen(1280, 720);
    actual.drawImage(image, 0, 0);
    const expected = createPen(1280, 720);
    expected.drawImage(
      await loadImage(
        (await renderBoard({ kind: "thumbnail", lines: ["Worker", "быстрее?"] }, "worker")).png,
      ),
      0,
      0,
    );
    expected.ctx.imageSmoothingQuality = "high";
    expected.fillStyle = BOARD;
    expected.fillRect(672, 80, 544, 544);
    const art = await loadImage(readFileSync(new URL("../assets/art/worker.svg", import.meta.url)));
    expected.drawImage(art, 672, 64, 320, 320);
    expected.drawImage(sample.image(), 824, 176, 440, 544);
    expect(actual.rgba().equals(expected.rgba())).toBe(true);
    expect(() => run("thumbnail", file("portrait"), ...args)).toThrow("EEXIST");
    expect(readFileSync(file("portrait")).equals(original)).toBe(true);
    expect(() => run("thumbnail", join(process.cwd(), "private.png"), ...args)).toThrow("outside");
    expect(() => run("short", file("short"), ...args)).toThrow("No Shorts");
    expect(() => run("dev-stream", file("dev"), "--label", "Поддержка", ...args)).toThrow(
      "--label",
    );
    expect(() => run("public-video", file("post"), "--art", cli)).toThrow("outside");
    await expect(renderBoard(thumbnail, file("output"))).rejects.toThrow("transparent");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
