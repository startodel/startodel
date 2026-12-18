/** Ink and copper match the light tokens in apps/web/app/assets/design/tokens.css. */
export const BOARD = "#f3f0e8";
export const INK = "#141413";
export const CREAM = BOARD;
export const COPPER = "#B34312";
export const COPPER_EDGE = "#a5460e";
export const WHITE = "#ffffff";

/** Neutrals used only on the end card, still on the light board. */
export const RAISED = WHITE;
export const LINE = "#d9d4c7";
export const GRID = "#cdc7b8";
export const INK_SOFT = "#414b47";
export const COPPER_LINE = "#d9a37a";

export const FRAME_W = 1080;
export const FRAME_H = 1920;
export const FPS = 30;

export const CAPTION_CY = 690;
export const MAX_GROUP_W = 900;
export const BASE_SIZE = 108;
export const KEY_MULT = 1.4;
export const STROKE = 11;
export const HOLD = 0.32;

/** Spoken word stays on screen at least this long when the gap allows. */
export const MIN_WORD = 0.1;
/** A caption group shorter than this is merged so it does not flash. */
export const MIN_EVENT = 0.12;

export const END_CARD_DURATION = 3.5;

export const AUDIO = {
  sampleRate: 48_000,
  channels: 2,
  bitrate: "192k",
} as const;

function hexRgb(hex: string): [number, number, number] {
  const n = hex.replace("#", "");
  return [
    Number.parseInt(n.slice(0, 2), 16),
    Number.parseInt(n.slice(2, 4), 16),
    Number.parseInt(n.slice(4, 6), 16),
  ];
}

export function rgba(hex: string, alpha = 1) {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
