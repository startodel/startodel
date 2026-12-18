import { expect, test } from "vite-plus/test";
import { END_CARD_PRESETS, ForbiddenCopyError, renderEndCardStill } from "../src/index.ts";
import { pixelsOutsideSafe } from "../src/draw-endcard.ts";
import { countPixels } from "./pixels.ts";

test("an end card still is a 1080x1920 PNG on the light board", () => {
  const frame = renderEndCardStill(END_CARD_PRESETS.boosty, 3);
  expect(frame.png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(frame.png.subarray(12, 16).toString("ascii")).toBe("IHDR");
  expect(frame.png.readUInt32BE(16)).toBe(1080);
  expect(frame.png.readUInt32BE(20)).toBe(1920);
  expect(countPixels(frame.pixels, 0xf3f0e8)).toBeGreaterThan((frame.width * frame.height) / 2);
  expect(countPixels(frame.pixels, 0xb34312)).toBeGreaterThan(1000);
  expect(countPixels(frame.pixels, 0x141413)).toBeGreaterThan(1000);
  const outside = pixelsOutsideSafe(frame.pen);
  expect(outside.violations, outside.samples.join("; ")).toBeLessThanOrEqual(20);
});

test("the github preset renders and forbidden copy is refused", () => {
  const frame = renderEndCardStill(END_CARD_PRESETS.github, 3);
  expect(frame.width).toBe(1080);
  expect(frame.height).toBe(1920);
  expect(() =>
    renderEndCardStill({ line1: "Смотри — бесплатно", sub: "t.me/kosarevspace" }),
  ).toThrow(ForbiddenCopyError);
});
