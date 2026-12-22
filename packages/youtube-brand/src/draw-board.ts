import { assertAllowedCopy } from "./copy.ts";
import { FONT_FILES } from "./paths.ts";
import type { Pen, PenImage } from "./surface.ts";
import { BOARD, COPPER, INK } from "./tokens.ts";

export const POST_LABELS = {
  "public-video": "Видео для всех",
  "lesson-stream": "Урок · Поддержка",
  "dev-stream": "Разработка · Инсайдер",
} as const;

export type BoardCopy = { lines: string[] } & (
  | { kind: "thumbnail" }
  | { kind: "opener"; label: string }
  | { kind: keyof typeof POST_LABELS }
);

interface BoardAssets {
  logo: PenImage;
  art?: PenImage;
  portrait?: PenImage;
}

// In design pixels. Preserve the entire layer, including the transparent margins.
function contain(
  pen: Pen,
  image: PenImage,
  x: number,
  y: number,
  w: number,
  h: number,
  bottom = false,
) {
  const scale = Math.min(w / image.width, h / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  pen.drawImage(image, x + (w - width) / 2, y + (h - height) * (bottom ? 1 : 0.5), width, height);
}

function headline(pen: Pen, lines: string[], thumbnail: boolean) {
  const family = thumbnail ? FONT_FILES.captionFamily : FONT_FILES.sansBoldFamily;
  const height = thumbnail ? 416 : 340;
  const centre = thumbnail ? 390 : 354;
  // Measure visible glyphs, including diacritics and descenders. Preserve editorial line breaks.
  for (let size = thumbnail ? 176 : 130; size >= 72; size -= 2) {
    pen.font = `${size}px "${family}"`;
    const boxes = lines.map((line) => pen.measureText(line));
    if (boxes.some((box) => box.actualBoundingBoxLeft + box.actualBoundingBoxRight > 584)) continue;
    const gap = size * 0.13;
    const total = boxes.reduce(
      (n, box) => n + box.actualBoundingBoxAscent + box.actualBoundingBoxDescent + gap,
      -gap,
    );
    if (total > height) continue;
    let top = centre - total / 2;
    for (const [i, line] of lines.entries()) {
      const box = boxes[i];
      pen.fillStyle = thumbnail && i === lines.length - 1 ? COPPER : INK;
      const baseline = top + box.actualBoundingBoxAscent;
      pen.fillText(line, 64 + box.actualBoundingBoxLeft, baseline);
      top = baseline + box.actualBoundingBoxDescent + gap;
    }
    return;
  }
  throw new Error("Shorten --lines. Keep type at least 72px and leave code identifiers intact.");
}

function byline(pen: Pen, label: string) {
  const text = label.trim().toUpperCase();
  assertAllowedCopy(text);
  pen.font = `40px "${FONT_FILES.monoBoldFamily}"`;
  const measure = pen.measureText(text);
  if (!text || measure.actualBoundingBoxLeft + measure.actualBoundingBoxRight > 510)
    throw new Error("Use a short --label.");
  pen.fillStyle = COPPER;
  pen.fillRect(74, 608, 44, 5);
  for (const [x, r, color] of [
    [74, 10, COPPER],
    [118, 12, COPPER],
    [118, 6, BOARD],
  ] as const) {
    pen.fillStyle = color;
    pen.beginPath();
    pen.ellipse(x, 610.5, r, r, 0, 0, Math.PI * 2);
    pen.fill();
  }
  pen.fillStyle = COPPER;
  pen.fillText(
    text,
    148 + measure.actualBoundingBoxLeft,
    610 + (measure.actualBoundingBoxAscent - measure.actualBoundingBoxDescent) / 2,
  );
}

export function drawBoard(pen: Pen, copy: BoardCopy, { logo, art, portrait }: BoardAssets) {
  const lines = copy.lines.map((s) => s.trim().replace(/\s+/gu, " "));
  const thumbnail = copy.kind === "thumbnail";
  if (!lines.length || lines.length > (thumbnail ? 2 : 3) || lines.some((line) => !line))
    throw new Error("Use one or two --lines for thumbnails, up to three for titles.");
  assertAllowedCopy(lines.join(" "));
  if (!art && !portrait) throw new Error("Choose --art or --portrait.");
  const scale = pen.width / 1280;
  if (pen.height !== 720 * scale) throw new Error("Use a 16:9 board.");
  pen.save();
  try {
    pen.scale(scale, scale);
    pen.fillStyle = BOARD;
    pen.fillRect(0, 0, 1280, 720);
    pen.drawImage(logo, 64, 56, (56 * logo.width) / logo.height, 56);
    pen.textAlign = "left";
    pen.textBaseline = "alphabetic";
    headline(pen, lines, thumbnail);
    if (!thumbnail) byline(pen, copy.kind === "opener" ? copy.label : POST_LABELS[copy.kind]);
    if (art) contain(pen, art, 672, 80, 544, 544);
    if (portrait) contain(pen, portrait, 672, 56, 544, 664, true);
  } finally {
    pen.restore();
  }
}
