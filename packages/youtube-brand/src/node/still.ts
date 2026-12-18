import { assertAllowedCopy, endCardText, type EndCardCopy } from "../copy.ts";
import { drawCaptionFrame, type CaptionAssets } from "../draw-captions.ts";
import { drawEndCardFrame, measureEndCard, type EndCardAssets } from "../draw-endcard.ts";
import { FONT_FILES } from "../paths.ts";
import { FRAME_H, FRAME_W, INK } from "../tokens.ts";
import { captionEvents, type CaptionStyle, type CaptionWord } from "../words.ts";
import { ensureFonts, loadEmojiMap } from "./fonts.ts";
import { createPen, type NapiPen } from "./pen.ts";

interface StillFrame {
  png: Buffer;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
  pen: NapiPen;
}

const endCardFonts = {
  monoBold: FONT_FILES.monoBoldFamily,
  monoMedium: FONT_FILES.monoMediumFamily,
  sansBold: FONT_FILES.sansBoldFamily,
  sansSemi: FONT_FILES.sansSemiFamily,
};

export function captionCopy(words: readonly CaptionWord[]) {
  return words.map((word) => word.text).join(" ");
}

export async function renderCaptionStill(
  words: readonly CaptionWord[],
  time: number,
  style?: CaptionStyle,
  background: string | null = INK,
): Promise<StillFrame> {
  assertAllowedCopy(captionCopy(words));
  ensureFonts();
  const events = captionEvents(words, style);
  const emoji = await loadEmojiMap(events);
  const assets: CaptionAssets = {
    fontFamily: FONT_FILES.captionFamily,
    emoji,
    create: createPen,
  };
  const pen = createPen(FRAME_W, FRAME_H);
  if (background) {
    pen.fillStyle = background;
    pen.fillRect(0, 0, FRAME_W, FRAME_H);
  }
  drawCaptionFrame(pen, events, time, assets, style);
  const pixels = pen.getImageData(0, 0, FRAME_W, FRAME_H).data;
  return { png: pen.png(), width: FRAME_W, height: FRAME_H, pixels, pen };
}

export function renderEndCardStill(copy: EndCardCopy, time = 3): StillFrame {
  assertAllowedCopy(endCardText(copy));
  ensureFonts();
  const assets: EndCardAssets = { fonts: endCardFonts, create: createPen };
  const layout = measureEndCard(createPen(1, 1), copy, endCardFonts);
  const pen = createPen(FRAME_W, FRAME_H);
  drawEndCardFrame(pen, time, layout, assets);
  const pixels = pen.getImageData(0, 0, FRAME_W, FRAME_H).data;
  return { png: pen.png(), width: FRAME_W, height: FRAME_H, pixels, pen };
}

export function activeCaptionTime(words: readonly CaptionWord[], style?: CaptionStyle) {
  const events = captionEvents(words, style);
  for (const event of events) {
    const word = event.words.find((item) => item.key);
    if (word) return word.start + 0.12;
  }
  const first = events[0]?.words[0];
  return first ? first.start + 0.12 : 0.2;
}
