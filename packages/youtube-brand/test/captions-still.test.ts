import { expect, test } from "vite-plus/test";
import { captionEvents, ForbiddenCopyError, renderCaptionStill } from "../src/index.ts";
import { countPixels } from "./pixels.ts";

const words = [
  { text: "этот", start: 0.2, end: 0.5 },
  { text: "курс", start: 0.5, end: 1 },
];

test("the quick-start still shows a copper pill and cream type on DS v3 ink", async () => {
  const events = captionEvents(words);
  const active = events[0]?.words.find((word) => word.key);
  expect(active?.text).toBe("КУРС");
  expect(active?.emoji).toBe("📚");
  const frame = await renderCaptionStill(words, 0.7);
  expect(pngSize(frame.png)).toEqual({ width: 1080, height: 1920 });
  expect([...frame.pixels.subarray(0, 4)]).toEqual([20, 20, 19, 255]);
  const band = frame.pixels.subarray(520 * frame.width * 4, 860 * frame.width * 4);
  expect(countPixels(band, 0xb34312)).toBeGreaterThan(1000);
  expect(countPixels(band, 0xf3f0e8)).toBeGreaterThan(1000);
  expect(countPixels(band, 0xffffff)).toBeGreaterThan(1000);
});

test("caption rendering rejects forbidden copy", async () => {
  await expect(
    renderCaptionStill([{ text: "это бесплатно", start: 0, end: 0.4 }], 0.2),
  ).rejects.toBeInstanceOf(ForbiddenCopyError);
});

function pngSize(png: Buffer) {
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(png.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
