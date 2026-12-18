import { easeMechanical } from "./motion.ts";
import type { Pen, PenFactory, PenImage } from "./surface.ts";
import {
  BOARD,
  COPPER,
  COPPER_LINE,
  FRAME_H,
  FRAME_W,
  GRID,
  INK,
  INK_SOFT,
  LINE,
  RAISED,
  rgba,
  WHITE,
} from "./tokens.ts";
import type { EndCardCopy } from "./copy.ts";

const PAD_X = 112;
const PAD_R = 128;
const PAD_TOP = 168;
const PAD_BOTTOM = 268;
const CONTENT_W = FRAME_W - PAD_X - PAD_R;
const RADIUS = 10;

const END_CARD_SAFE = {
  x0: PAD_X,
  y0: PAD_TOP,
  x1: FRAME_W - PAD_R,
  y1: FRAME_H - PAD_BOTTOM,
};

interface EndCardFonts {
  monoBold: string;
  monoMedium: string;
  sansBold: string;
  sansSemi: string;
}

export interface EndCardAssets extends PenFactory {
  fonts: EndCardFonts;
}

interface EndCardLayout {
  copy: EndCardCopy;
  wmSize: number;
  headSize: number;
  headlines: string[];
  buttonSize: number;
  buttonLines: string[];
  tagSize: number;
  tagLines: string[];
  cx: number;
  top: number;
  mark: number;
  headerH: number;
  headLh: number;
  buttonH: number;
  tagLh: number;
  g1: number;
  g2: number;
  g3: number;
  g4: number;
}

export function measureEndCard(pen: Pen, copy: EndCardCopy, fonts: EndCardFonts): EndCardLayout {
  const wmSize = fitSize(pen, "startodel", fonts.monoBold, 420, 72, 40);
  let headSize = 0;
  let first = wrapFit(pen, copy.line1, fonts.sansBold, CONTENT_W, 92, 44, 2);
  let second = copy.line2?.trim()
    ? wrapFit(pen, copy.line2, fonts.sansBold, CONTENT_W, 100, 44, 2)
    : { size: 0, lines: [] as string[] };
  headSize = Math.min(first.size, second.size || first.size);
  if (headSize !== first.size)
    first = wrapFit(pen, copy.line1, fonts.sansBold, CONTENT_W, headSize, 44, 2);
  if (copy.line2?.trim() && headSize !== second.size)
    second = wrapFit(pen, copy.line2, fonts.sansBold, CONTENT_W, headSize, 44, 2);
  const headlines = [...first.lines, ...second.lines];
  const button = wrapFit(pen, copy.sub, fonts.sansSemi, CONTENT_W - 88, 44, 26, 2);
  const tag = copy.tag?.trim()
    ? wrapFit(pen, copy.tag, fonts.monoMedium, CONTENT_W, 36, 24, 2)
    : { size: 0, lines: [] as string[] };
  const mark = 96;
  const wmH = textHeight(pen, "startodel", fonts.monoBold, wmSize);
  const headerH = Math.max(mark, wmH);
  const headLh = Math.round(headSize * 1.15);
  const buttonBox = buttonSize(pen, button.lines, fonts.sansSemi, button.size);
  const tagLh = tag.lines.length > 0 ? Math.round(tag.size * 1.35) : 0;
  const tagH = tagLh * tag.lines.length;
  const g1 = 36;
  const g2 = 56;
  const g3 = 48;
  const g4 = 40;
  const total =
    headerH +
    g1 +
    2 +
    g2 +
    headLh * headlines.length +
    g3 +
    buttonBox.height +
    (tagH ? g4 + tagH : 0);
  const safeH = END_CARD_SAFE.y1 - END_CARD_SAFE.y0;
  if (total > safeH + 2)
    throw new Error(`End card is ${total}px tall and the safe area is ${safeH}px.`);
  return {
    copy,
    wmSize,
    headSize,
    headlines,
    buttonSize: button.size,
    buttonLines: button.lines,
    tagSize: tag.size,
    tagLines: tag.lines,
    cx: (END_CARD_SAFE.x0 + END_CARD_SAFE.x1) / 2,
    top: END_CARD_SAFE.y0 + Math.max(0, Math.floor((safeH - total) / 2)),
    mark,
    headerH,
    headLh,
    buttonH: buttonBox.height,
    tagLh,
    g1,
    g2,
    g3,
    g4,
  };
}

export function drawEndCardFrame(
  pen: Pen,
  time: number,
  layout: EndCardLayout,
  assets: EndCardAssets,
) {
  const gridOpacity = easeMechanical(time / 0.2);
  pen.fillStyle = BOARD;
  pen.fillRect(0, 0, pen.width, pen.height);
  drawGrid(pen, gridOpacity);
  const { cx, top } = layout;
  const header = appear(time, 0.1, 0.32);
  const wordmark = textImage(assets, "startodel", layout.wmSize, assets.fonts.monoBold, INK);
  const gap = 20;
  const groupW = layout.mark + gap + (wordmark.width - 32);
  const hx = cx - groupW / 2;
  drawMark(
    pen,
    hx,
    top + header.dy + (layout.headerH - layout.mark) / 2,
    layout.mark,
    header.opacity,
  );
  paint(
    pen,
    wordmark,
    hx + layout.mark + gap + (wordmark.width - 32) / 2,
    top + layout.headerH / 2 + header.dy,
    header.opacity,
  );
  const yLine = top + layout.headerH + layout.g1;
  const grown = easeMechanical((time - 0.18) / 0.28);
  if (grown > 0) {
    const hw = (CONTENT_W - 8) * grown;
    pen.fillStyle = COPPER;
    pen.fillRect(cx - hw / 2, yLine, hw, 2);
  }
  let y = yLine + 2 + layout.g2;
  for (let i = 0; i < layout.headlines.length; i++) {
    const line = layout.headlines[i];
    if (!line) continue;
    const motion = appear(time, 0.26 + i * 0.07, 0.32);
    const image = textImage(assets, line, layout.headSize, assets.fonts.sansBold, INK);
    paint(pen, image, cx, y + layout.headLh / 2 + motion.dy, motion.opacity);
    y += layout.headLh;
  }
  const buttonMotion = appear(time, 0.46, 0.28);
  const fill = easeMechanical((time - 0.54) / 0.3);
  const button = drawButton(
    assets,
    layout.buttonLines,
    layout.buttonSize,
    assets.fonts.sansSemi,
    fill,
  );
  paint(
    pen,
    button,
    cx,
    y + layout.g3 + layout.buttonH / 2 + buttonMotion.dy,
    buttonMotion.opacity,
  );
  if (layout.tagLines.length > 0) {
    let yTag = y + layout.g3 + layout.buttonH + layout.g4;
    for (let i = 0; i < layout.tagLines.length; i++) {
      const line = layout.tagLines[i];
      if (!line) continue;
      const motion = appear(time, 0.66 + i * 0.06, 0.28);
      const image = textImage(assets, line, layout.tagSize, assets.fonts.monoMedium, INK_SOFT);
      paint(pen, image, cx, yTag + layout.tagLh / 2 + motion.dy, motion.opacity);
      yTag += layout.tagLh;
    }
  }
}

function appear(time: number, start: number, dur: number) {
  const opacity = easeMechanical((time - start) / dur);
  return { opacity, dy: (1 - opacity) * 28 };
}

function paint(pen: Pen, image: PenImage, cx: number, cy: number, opacity: number) {
  if (opacity <= 0) return;
  pen.save();
  pen.globalAlpha = opacity;
  pen.drawImage(image, cx - image.width / 2, cy - image.height / 2);
  pen.restore();
}

function textImage(assets: PenFactory, text: string, size: number, family: string, fill: string) {
  const probe = assets.create(1, 1);
  probe.font = css(size, family);
  const metrics = probe.measureText(text);
  const width = Math.ceil(metrics.width + 32);
  const height = Math.ceil(
    (metrics.actualBoundingBoxAscent || size * 0.8) +
      (metrics.actualBoundingBoxDescent || size * 0.2) +
      32,
  );
  const pen = assets.create(width, height);
  pen.font = css(size, family);
  pen.fillStyle = fill;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText(text, width / 2, height / 2);
  return pen.image();
}

function drawMark(pen: Pen, x: number, y: number, size: number, opacity: number) {
  const s = size / 32;
  const points: [number, number][] = [
    [22.5, 9.5],
    [12.5, 9.5],
    [9.5, 12.5],
    [9.5, 13],
    [12.5, 16],
    [19.5, 16],
    [22.5, 19],
    [22.5, 19.5],
    [19.5, 22.5],
    [14.1, 22.5],
  ];
  pen.save();
  pen.globalAlpha *= opacity;
  pen.translate(x, y);
  pen.strokeStyle = COPPER;
  pen.fillStyle = COPPER;
  pen.lineCap = "round";
  pen.lineJoin = "round";
  pen.lineWidth = Math.max(2, Math.round(3 * s));
  pen.beginPath();
  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    if (!point) continue;
    const px = point[0] * s;
    const py = point[1] * s;
    if (i === 0) pen.moveTo(px, py);
    else pen.lineTo(px, py);
  }
  pen.stroke();
  const pad = 3.4 * s;
  pen.beginPath();
  pen.ellipse(22.5 * s, 9.5 * s, pad, pad, 0, 0, Math.PI * 2);
  pen.fill();
  pen.lineWidth = Math.max(2, Math.round(2 * s));
  pen.beginPath();
  pen.ellipse(9.5 * s, 22.5 * s, 2.6 * s, 2.6 * s, 0, 0, Math.PI * 2);
  pen.stroke();
  pen.restore();
}

function drawGrid(pen: Pen, opacity: number) {
  if (opacity <= 0) return;
  pen.save();
  pen.fillStyle = rgba(GRID, 0.7 * opacity);
  for (let y = 0; y < FRAME_H; y += 16) {
    for (let x = 0; x < FRAME_W; x += 16) {
      pen.beginPath();
      pen.ellipse(x, y, 1.1, 1.1, 0, 0, Math.PI * 2);
      pen.fill();
    }
  }
  pen.restore();
}

function drawButton(
  assets: EndCardAssets,
  lines: string[],
  size: number,
  family: string,
  fill: number,
) {
  const probe = assets.create(1, 1);
  const box = buttonSize(probe, lines, family, size);
  const pen = assets.create(box.width, box.height);
  pen.fillStyle = LINE;
  pen.beginPath();
  pen.roundRect(0, 2, box.width, box.height - 2, RADIUS);
  pen.fill();
  pen.fillStyle = RAISED;
  pen.beginPath();
  pen.roundRect(0, 0, box.width, box.height - 2, RADIUS);
  pen.fill();
  pen.strokeStyle = COPPER_LINE;
  pen.lineWidth = 2;
  pen.beginPath();
  pen.roundRect(1, 1, box.width - 2, box.height - 4, RADIUS);
  pen.stroke();
  const wiped = Math.max(0, Math.min(1, fill)) * box.width;
  if (wiped > 0) {
    pen.save();
    pen.beginPath();
    pen.roundRect(0, 0, box.width, box.height - 2, RADIUS);
    pen.clip();
    pen.fillStyle = COPPER;
    pen.fillRect(0, 0, wiped, box.height);
    pen.fillStyle = "rgba(0, 0, 0, 0.2)";
    pen.fillRect(0, box.height - 6, wiped, 4);
    pen.restore();
  }
  const font = css(size, family);
  drawButtonText(pen, lines, font, box, INK);
  if (wiped > 0) {
    pen.save();
    pen.beginPath();
    pen.rect(0, 0, wiped, box.height);
    pen.clip();
    drawButtonText(pen, lines, font, box, WHITE);
    pen.restore();
  }
  return pen.image();
}

function drawButtonText(
  pen: Pen,
  lines: string[],
  font: string,
  box: { width: number; height: number; lineH: number; padY: number },
  fill: string,
) {
  pen.font = font;
  pen.fillStyle = fill;
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  let y = box.padY;
  for (const line of lines) {
    pen.fillText(line, box.width / 2, y + box.lineH / 2);
    y += box.lineH + 8;
  }
}

function buttonSize(pen: Pen, lines: string[], family: string, size: number) {
  pen.font = css(size, family);
  const widths = lines.map((line) => pen.measureText(line).width);
  const tw = Math.max(1, ...widths);
  const lineH = Math.round(size * 1.2);
  const padX = 44;
  const padY = 28;
  const width = Math.min(CONTENT_W, Math.max(280, Math.ceil(tw + padX * 2)));
  const height = lineH * lines.length + 8 * Math.max(0, lines.length - 1) + padY * 2;
  return { width, height, lineH, padY };
}

function textHeight(pen: Pen, text: string, family: string, size: number) {
  pen.font = css(size, family);
  const metrics = pen.measureText(text);
  return Math.ceil(
    (metrics.actualBoundingBoxAscent || size) + (metrics.actualBoundingBoxDescent || 0),
  );
}

function fitSize(
  pen: Pen,
  text: string,
  family: string,
  maxW: number,
  maxSize: number,
  minSize: number,
) {
  let best = minSize;
  let lo = minSize;
  let hi = maxSize;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    pen.font = css(mid, family);
    if (pen.measureText(text).width <= maxW) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best;
}

function wrapFit(
  pen: Pen,
  text: string,
  family: string,
  maxW: number,
  maxSize: number,
  minSize: number,
  maxLines: number,
) {
  const words = text.split(/\s+/).filter(Boolean);
  for (let size = maxSize; size >= minSize; size -= 2) {
    pen.font = css(size, family);
    const lines: string[] = [];
    let current = "";
    let ok = true;
    for (const word of words) {
      const trial = current ? `${current} ${word}` : word;
      if (pen.measureText(trial).width <= maxW) current = trial;
      else {
        if (current) lines.push(current);
        current = word;
        if (pen.measureText(word).width > maxW) {
          ok = false;
          break;
        }
      }
    }
    if (current) lines.push(current);
    if (ok && lines.length <= maxLines && lines.length > 0) return { size, lines };
  }
  pen.font = css(minSize, family);
  let clipped = text;
  while (clipped && pen.measureText(`${clipped}…`).width > maxW) clipped = clipped.slice(0, -1);
  return { size: minSize, lines: [clipped === text ? clipped : `${clipped}…`] };
}

function css(size: number, family: string) {
  return `${size}px "${family}"`;
}

const BOARD_RGB = [243, 240, 232] as const;
const GRID_RGB = [216, 211, 198] as const;

/** Count ink that sits outside the safe area. Grid dots on the board do not count. */
export function pixelsOutsideSafe(pen: Pen) {
  const { x0, y0, x1, y1 } = END_CARD_SAFE;
  const image = pen.getImageData(0, 0, pen.width, pen.height);
  let violations = 0;
  const samples: string[] = [];
  for (let y = 0; y < pen.height; y++) {
    const outsideY = y < y0 || y >= y1;
    for (let x = 0; x < pen.width; x++) {
      if (!outsideY && x >= x0 && x < x1) continue;
      const i = (y * pen.width + x) * 4;
      const r = image.data[i] ?? 0;
      const g = image.data[i + 1] ?? 0;
      const b = image.data[i + 2] ?? 0;
      const a = image.data[i + 3] ?? 0;
      if (a < 200) continue;
      if (near(r, g, b, BOARD_RGB, 16) || near(r, g, b, GRID_RGB, 8)) continue;
      violations += 1;
      if (samples.length < 8) samples.push(`${x},${y} ${r},${g},${b}`);
    }
  }
  return { violations, samples };
}

function near(
  r: number,
  g: number,
  b: number,
  rgb: readonly [number, number, number],
  tol: number,
) {
  return Math.abs(r - rgb[0]) <= tol && Math.abs(g - rgb[1]) <= tol && Math.abs(b - rgb[2]) <= tol;
}
