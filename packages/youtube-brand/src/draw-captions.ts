import { chunkMotion, FADEOUT, popScale, punchJitter } from "./motion.ts";
import type { Pen, PenFactory, PenImage } from "./surface.ts";
import {
  BASE_SIZE,
  CAPTION_CY,
  CREAM,
  FRAME_W,
  INK,
  KEY_MULT,
  MAX_GROUP_W,
  rgba,
  STROKE,
  WHITE,
  COPPER,
  COPPER_EDGE,
} from "./tokens.ts";
import type { CaptionEvent, CaptionStyle, DrawnWord } from "./words.ts";

const PAD_X = 26;
const PAD_Y = 14;
const PILL_R = 30;
const GAP = 18;

export interface CaptionAssets extends PenFactory {
  fontFamily: string;
  emoji: ReadonlyMap<string, PenImage>;
}

export function drawCaptionFrame(
  pen: Pen,
  events: readonly CaptionEvent[],
  time: number,
  assets: CaptionAssets,
  style?: CaptionStyle,
) {
  const cy = style?.captionCy ?? CAPTION_CY;
  const maxGroupW = style?.maxGroupW ?? MAX_GROUP_W;
  for (const event of events) {
    if (time < event.t0 - 0.001 || time >= event.t1) continue;
    for (const placed of layoutEvent(event, time, assets, style, maxGroupW)) {
      pen.save();
      pen.globalAlpha = placed.opacity;
      pen.translate(placed.cx, cy + placed.dy + placed.jy);
      pen.rotate((-placed.angle * Math.PI) / 180);
      pen.scale(placed.scale, placed.scale);
      pen.drawImage(placed.image, -placed.image.width / 2, -placed.image.height / 2);
      pen.restore();
    }
  }
}

interface Placed {
  image: PenImage;
  cx: number;
  scale: number;
  angle: number;
  opacity: number;
  dy: number;
  jx: number;
  jy: number;
}

function layoutEvent(
  event: CaptionEvent,
  time: number,
  assets: CaptionAssets,
  style: CaptionStyle | undefined,
  maxGroupW: number,
): Placed[] {
  const motion = chunkMotion(time - event.t0);
  const remain = event.t1 - time;
  const opacity = remain < FADEOUT ? Math.max(0, remain / FADEOUT) : 1;
  if (opacity <= 0.02) return [];
  const items: Placed[] = [];
  for (let index = 0; index < event.words.length; index++) {
    const word = event.words[index];
    if (!word) continue;
    const dt = time - word.start;
    const pop = popScale(dt);
    if (pop <= 0.02) continue;
    const next = event.words[index + 1]?.start;
    const active = dt >= 0 && (next === undefined || time < next);
    const jitter = word.punch && dt >= 0 ? punchJitter(dt, word.seed) : { x: 0, y: 0, zoom: 1 };
    let angle = word.angle;
    if (dt < 0.18) {
      const u = Math.max(0, dt / 0.18);
      const settle = 1 - (1 - Math.min(1, u)) ** 3;
      angle = word.angle * (1.4 - 0.4 * settle);
    }
    items.push({
      image: wordSprite(word, active, assets, style),
      cx: 0,
      scale: motion.scale * pop * jitter.zoom,
      angle,
      opacity,
      dy: motion.dy,
      jx: jitter.x,
      jy: jitter.y,
    });
  }
  if (items.length === 0) return [];
  const widths = items.map((item) => bounds(item).width);
  let total = sum(widths) + GAP * (items.length - 1);
  let fit = 1;
  if (total > maxGroupW) {
    fit = maxGroupW / total;
    total = sum(widths.map((width) => width * fit)) + GAP * (items.length - 1);
  }
  let x = (FRAME_W - total) / 2;
  return items.map((item, index) => {
    const width = (widths[index] ?? 0) * fit;
    const placed = { ...item, scale: item.scale * fit, cx: x + width / 2 + item.jx };
    x += width + GAP;
    return placed;
  });
}

function bounds(item: Placed) {
  const rad = (Math.abs(item.angle) * Math.PI) / 180;
  const w = item.image.width * item.scale;
  const h = item.image.height * item.scale;
  return {
    width: Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)),
    height: Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad)),
  };
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

const sprites = new WeakMap<CaptionAssets, Map<string, PenImage>>();

function wordSprite(word: DrawnWord, active: boolean, assets: CaptionAssets, style?: CaptionStyle) {
  const cache = sprites.get(assets) ?? new Map<string, PenImage>();
  if (!sprites.has(assets)) sprites.set(assets, cache);
  const base = style?.baseSize ?? BASE_SIZE;
  const mult = style?.keyMult ?? KEY_MULT;
  const size = Math.round(base * (word.key ? mult : 1));
  const emoji = word.emoji;
  const key = `${word.text}|${size}|${active}|${word.key}|${emoji ?? ""}|${style?.stroke ?? STROKE}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const sprite = renderWord(
    word.text,
    size,
    active,
    word.key,
    emoji,
    assets,
    style?.stroke ?? STROKE,
  );
  cache.set(key, sprite);
  return sprite;
}

function renderWord(
  text: string,
  size: number,
  active: boolean,
  key: boolean,
  emoji: string | null,
  assets: CaptionAssets,
  stroke: number,
) {
  const probe = assets.create(1, 1);
  probe.font = `${size}px "${assets.fontFamily}"`;
  const metrics = probe.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent || size * 0.8;
  const descent = metrics.actualBoundingBoxDescent || size * 0.2;
  const left = metrics.actualBoundingBoxLeft || 0;
  const right = metrics.actualBoundingBoxRight || metrics.width;
  const inkW = left + right + stroke * 2;
  const inkH = ascent + descent + stroke * 2;
  const padX = active ? PAD_X : 10;
  const padY = active ? PAD_Y : 8;
  const margin = 4;
  const innerW = inkW + padX * 2;
  const innerH = inkH + padY * 2;
  const emojiSize = emoji ? Math.round(size * 0.72) : 0;
  const emojiGap = emoji ? 12 : 0;
  const boxW = Math.ceil(margin * 2 + innerW + (emoji ? emojiGap + emojiSize : 0));
  const boxH = Math.ceil(margin * 2 + Math.max(innerH, emojiSize));
  const inner = assets.create(boxW, boxH);
  if (active) {
    inner.fillStyle = COPPER_EDGE;
    inner.beginPath();
    inner.roundRect(margin - 2, margin - 2, innerW + 4, innerH + 4, PILL_R + 2);
    inner.fill();
    inner.fillStyle = COPPER;
    inner.beginPath();
    inner.roundRect(margin, margin, innerW, innerH, PILL_R);
    inner.fill();
  }
  const fill = active ? WHITE : key ? INK : CREAM;
  const strokeFill = key && !active ? CREAM : INK;
  const centerX = margin + innerW / 2;
  const centerY = margin + innerH / 2;
  const tx = centerX - (right - left) / 2;
  const ty = centerY + (ascent - descent) / 2;
  inner.font = `${size}px "${assets.fontFamily}"`;
  inner.textBaseline = "alphabetic";
  inner.lineJoin = "round";
  inner.miterLimit = 2;
  inner.lineWidth = stroke * 2;
  inner.strokeStyle = strokeFill;
  inner.strokeText(text, tx, ty);
  inner.fillStyle = fill;
  inner.fillText(text, tx, ty);
  if (emoji) {
    const image = assets.emoji.get(emoji);
    if (image) {
      const ex = margin + innerW + emojiGap;
      const ey = margin + (Math.max(innerH, emojiSize) - emojiSize) / 2;
      inner.drawImage(image, ex, ey, emojiSize, emojiSize);
    }
  }
  const pad = 5 * 2 + 9 + 4;
  const framed = assets.create(boxW + pad * 2 + 6, boxH + pad * 2 + 9);
  framed.shadowColor = rgba(INK, 0.67);
  framed.shadowBlur = 5;
  framed.shadowOffsetX = 6;
  framed.shadowOffsetY = 9;
  framed.drawImage(inner.image(), pad, pad);
  return framed.image();
}
