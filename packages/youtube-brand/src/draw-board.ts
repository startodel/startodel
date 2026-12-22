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
  | { kind: "thumbnail" | "short-thumbnail" }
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

function headline(pen: Pen, lines: string[], kind: BoardCopy["kind"]) {
  const vertical = kind === "short-thumbnail";
  const thumbnail = kind === "thumbnail" || vertical;
  const family = thumbnail ? FONT_FILES.captionFamily : FONT_FILES.sansBoldFamily;
  const [x, width, centre, height] = vertical
    ? [96, 856, 472, 416]
    : thumbnail
      ? [64, 584, 390, 416]
      : [64, 584, 354, 340];
  // Measure visible glyphs, including diacritics and descenders. Preserve editorial line breaks.
  for (let size = thumbnail ? 176 : 130; size >= 72; size -= 2) {
    pen.font = `${size}px "${family}"`;
    const boxes = lines.map((line) => pen.measureText(line));
    if (boxes.some((box) => box.actualBoundingBoxLeft + box.actualBoundingBoxRight > width))
      continue;
    const gap = size * 0.13;
    const total = boxes.reduce(
      (n, box) => n + box.actualBoundingBoxAscent + box.actualBoundingBoxDescent + gap,
      -gap,
    );
    if (total > height) continue;
    let top = centre - total / 2;
    for (const [i, line] of lines.entries()) {
      const box = boxes[i];
      pen.fillStyle = kind === "thumbnail" && i === lines.length - 1 ? COPPER : INK;
      const baseline = top + box.actualBoundingBoxAscent;
      pen.fillText(line, x + box.actualBoundingBoxLeft, baseline);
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
  const vertical = copy.kind === "short-thumbnail";
  const thumbnail = copy.kind === "thumbnail" || vertical;
  if (!lines.length || lines.length > (thumbnail ? 2 : 3) || lines.some((line) => !line))
    throw new Error("Use one or two --lines for thumbnails, up to three for titles.");
  assertAllowedCopy(lines.join(" "));
  if (!art && !portrait) throw new Error("Choose --art or --portrait.");
  if (vertical) {
    const words = lines
      .join(" ")
      .split(" ")
      .filter((word) => /[\p{L}\p{N}]/u.test(word));
    if (words.length < 2 || words.length > 4) throw new Error("Use a 2–4 word hook.");
    if (art && portrait) throw new Error("Choose one subject for a Short.");
  }
  const [width, height] = vertical ? [1080, 1920] : [1280, 720];
  const scale = pen.width / width;
  if (pen.height !== height * scale) throw new Error("Unexpected board aspect ratio.");
  pen.save();
  try {
    pen.scale(scale, scale);
    pen.fillStyle = BOARD;
    pen.fillRect(0, 0, width, height);
    const [x, y, h] = vertical ? [96, 128, 72] : [64, 56, 56];
    pen.drawImage(logo, x, y, (h * logo.width) / logo.height, h);
    pen.textAlign = "left";
    pen.textBaseline = "alphabetic";
    headline(pen, lines, copy.kind);
    if (vertical) {
      if (portrait) {
        pen.fillStyle = COPPER;
        pen.beginPath();
        pen.ellipse(540, 1300, 480, 480, 0, 0, Math.PI * 2);
        pen.fill();
        contain(pen, portrait, 36, 720, 1008, 1200, true);
      } else if (art) contain(pen, art, 64, 750, 952, 952);
      return;
    }
    if (copy.kind === "opener") byline(pen, copy.label);
    else if (copy.kind !== "thumbnail" && copy.kind !== "short-thumbnail")
      byline(pen, POST_LABELS[copy.kind]);
    if (art && portrait) {
      // Keep the subject of the illustration beside the face, behind the original portrait.
      contain(pen, art, 672, 64, 320, 320);
      contain(pen, portrait, 824, 176, 440, 544, true);
    } else if (art) contain(pen, art, 672, 80, 544, 544);
    else if (portrait) contain(pen, portrait, 672, 56, 544, 664, true);
  } finally {
    pen.restore();
  }
}
