import { GlobalFonts, loadImage, type Image } from "@napi-rs/canvas";
import { existsSync } from "node:fs";
import { emojiFile, type CaptionEvent } from "../words.ts";
import { emojiFilePath, FONT_FILES, fontFile } from "../paths.ts";
import type { PenImage } from "../surface.ts";

let registered = false;

export function ensureFonts() {
  if (registered) return;
  const files = [
    [FONT_FILES.caption, FONT_FILES.captionFamily],
    [FONT_FILES.monoBold, FONT_FILES.monoBoldFamily],
    [FONT_FILES.monoMedium, FONT_FILES.monoMediumFamily],
    [FONT_FILES.sansBold, FONT_FILES.sansBoldFamily],
    [FONT_FILES.sansSemi, FONT_FILES.sansSemiFamily],
  ] as const;
  for (const [file, family] of files) {
    const path = fontFile(file);
    if (!existsSync(path)) throw new Error(`Missing font ${path}`);
    if (!GlobalFonts.registerFromPath(path, family))
      throw new Error(`Could not register ${family}`);
  }
  registered = true;
}

const emojiCache = new Map<string, Image>();

export async function loadEmojiMap(
  events: readonly CaptionEvent[],
): Promise<Map<string, PenImage>> {
  const map = new Map<string, PenImage>();
  const symbols = new Set<string>();
  for (const event of events) {
    for (const word of event.words) {
      if (word.emoji) symbols.add(word.emoji);
    }
  }
  for (const symbol of symbols) {
    const file = emojiFile(symbol);
    if (!file) continue;
    let image = emojiCache.get(file);
    if (!image) {
      const path = emojiFilePath(file);
      if (!existsSync(path)) continue;
      image = await loadImage(path);
      emojiCache.set(file, image);
    }
    map.set(symbol, image);
    map.set(symbol.replaceAll("\uFE0F", ""), image);
  }
  return map;
}
