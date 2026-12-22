import { assertAllowedCopy } from "./copy.ts";
import type { Pen, PenImage } from "./surface.ts";
import { BOARD, COPPER, INK, WHITE } from "./tokens.ts";

export interface ChapterCopy {
  label: string;
  ordinal: number;
  title: string;
}

const WIDTH = 344;
const HEIGHT = 464;
const MARGIN = 28;
const LOGO_Y = 32;
const LOGO_H = 44;
const BAND = 376;

export type ChapterLayout = ReturnType<typeof chapterLayout>;

export function chapterLayout(layout: string) {
  if (layout !== "1280x720" && layout !== "1920x1080")
    throw new Error("Choose --layout 1280x720 or 1920x1080.");
  const scale = layout === "1280x720" ? 1 : 1.5;
  const width = 1280 * scale;
  const height = 720 * scale;
  const rail = { x: width - WIDTH * scale, y: 0, width: WIDTH * scale, height: HEIGHT * scale };
  return {
    width,
    height,
    rail,
    screen: { x: 0, y: 0, width: rail.x, height },
    camera: { x: rail.x, y: rail.height, width: rail.width, height: height - rail.height },
  };
}

interface ChapterAssets {
  logo: PenImage;
  sansBold: string;
  monoBold: string;
}

function inkWidth(pen: Pen, text: string) {
  const box = pen.measureText(text);
  return box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
}

// Keep short prepositions with their object, and measurements such as "50 мс" together.
function phrases(title: string) {
  const parts: string[] = [];
  for (const word of title.split(" ")) {
    const last = parts.at(-1);
    if (
      last &&
      (/(?:^| )(?:в|к|с|у|о|и|а|не|на|за|из|по|от|до|для|of|to|in|a|the)$/iu.test(last) ||
        (/\d$/u.test(last) && /^(?:мс|с|мин|ms|s|MB|КБ|МБ)\p{P}?$/iu.test(word)))
    ) {
      parts[parts.length - 1] = last + " " + word;
    } else parts.push(word);
  }
  return parts;
}

// For each prefix keep the fewest lines, breaking ties by balanced widths.
function balance(pen: Pen, words: string[], limit: number) {
  const best: { lines: string[]; cost: number }[] = [{ lines: [], cost: 0 }];
  for (let end = 1; end <= words.length; end++) {
    for (let start = end - 1; start >= 0; start--) {
      const line = words.slice(start, end).join(" ");
      const spare = WIDTH - 2 * MARGIN - inkWidth(pen, line);
      if (spare < 0) break;
      const prev = best[start];
      if (prev.lines.length >= limit) continue;
      const next = { lines: [...prev.lines, line], cost: prev.cost + spare ** 2 };
      const current = best[end];
      if (
        !current ||
        next.lines.length < current.lines.length ||
        (next.lines.length === current.lines.length && next.cost < current.cost)
      )
        best[end] = next;
    }
    if (!best[end]) return;
  }
  return best[words.length].lines;
}

function fitTitle(pen: Pen, title: string, family: string) {
  const words = phrases(title);
  // A 36px minimum still gives a 10px headline in a 360px player.
  for (let size = 84; size >= 36; size -= 2) {
    pen.font = `${size}px "${family}"`;
    const step = size * 1.08;
    const lines = balance(pen, words, Math.min(4, Math.floor(224 / step)));
    if (!lines) continue;
    const top = pen.measureText(lines[0]).actualBoundingBoxAscent;
    const bottom =
      (lines.length - 1) * step + pen.measureText(lines[lines.length - 1]).actualBoundingBoxDescent;
    return { lines, step, baseline: (LOGO_Y + LOGO_H + BAND + top - bottom) / 2 };
  }
  throw new Error("Shorten --title. Use up to four lines and keep code identifiers intact.");
}

function footer(pen: Pen, label: string, ordinal: number, family: string) {
  const middle = (BAND + HEIGHT) / 2;
  pen.fillStyle = COPPER;
  pen.fillRect(0, BAND, WIDTH, HEIGHT - BAND);
  pen.fillStyle = WHITE;
  pen.font = `52px "${family}"`;
  const number = String(ordinal).padStart(2, "0");
  const box = pen.measureText(number);
  const numberX = WIDTH - MARGIN - box.actualBoundingBoxRight;
  pen.fillText(
    number,
    numberX,
    middle + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2,
  );

  pen.font = `26px "${family}"`;
  const name = pen.measureText(label);
  const from = MARGIN + name.actualBoundingBoxLeft + name.actualBoundingBoxRight + 24;
  const to = numberX - box.actualBoundingBoxLeft - 24;
  if (to - from < 40) throw new Error("Shorten --label to leave space for the chapter number.");
  pen.fillText(
    label,
    MARGIN + name.actualBoundingBoxLeft,
    middle + (name.actualBoundingBoxAscent - name.actualBoundingBoxDescent) / 2,
  );

  // The trace on UiChapter connects the chapter label to its position.
  pen.fillRect(from, middle - 1.5, to - from, 3);
  for (const [x, r, color] of [
    [from, 6, WHITE],
    [to, 7, WHITE],
    [to, 4, COPPER],
  ] as const) {
    pen.fillStyle = color;
    pen.beginPath();
    pen.ellipse(x, middle, r, r, 0, 0, Math.PI * 2);
    pen.fill();
  }
}

/** Draw the complete rail on a 43:58 surface in 720p design coordinates. */
export function drawChapterRail(pen: Pen, copy: ChapterCopy, assets: ChapterAssets) {
  const label = copy.label.trim().replace(/\s+/gu, " ").toUpperCase();
  const title = copy.title.trim().replace(/\s+/gu, " ");
  if (!label || !title) throw new Error("Pass a non-empty --label and --title.");
  if (!Number.isInteger(copy.ordinal) || copy.ordinal < 1 || copy.ordinal > 99)
    throw new Error("Choose an integer --ordinal from 1 to 99.");
  assertAllowedCopy(label + "\n" + title);
  if (pen.width * HEIGHT !== pen.height * WIDTH)
    throw new Error("Invalid chapter rail aspect ratio.");

  pen.save();
  try {
    pen.scale(pen.width / WIDTH, pen.height / HEIGHT);
    pen.fillStyle = BOARD;
    pen.fillRect(0, 0, WIDTH, HEIGHT);
    const { logo } = assets;
    pen.drawImage(logo, MARGIN, LOGO_Y, (LOGO_H * logo.width) / logo.height, LOGO_H);
    pen.textAlign = "left";
    pen.textBaseline = "alphabetic";
    pen.fillStyle = INK;
    const { lines, baseline, step } = fitTitle(pen, title, assets.sansBold);
    lines.forEach((line, i) =>
      pen.fillText(line, MARGIN + pen.measureText(line).actualBoundingBoxLeft, baseline + i * step),
    );
    footer(pen, label, copy.ordinal, assets.monoBold);
  } finally {
    pen.restore();
  }
}
