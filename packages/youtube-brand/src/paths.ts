import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../assets");

export function fontFile(name: string) {
  return join(root, "fonts", name);
}

export function emojiFilePath(name: string) {
  return join(root, "emoji", name);
}

export function brandFile(name: string) {
  return join(root, "brand", name);
}

export function overlayFile(name: string) {
  return join(root, "overlays", name);
}

export const FONT_FILES = {
  caption: "Montserrat-Black.ttf",
  captionFamily: "Montserrat Black",
  monoBold: "MartianMono-CondensedBold.ttf",
  monoBoldFamily: "Martian Mono Condensed Bold",
  monoMedium: "MartianMono-CondensedMedium.ttf",
  monoMediumFamily: "Martian Mono Condensed Medium",
  sansBold: "Onest-ExtraBold.ttf",
  sansBoldFamily: "Onest ExtraBold",
  sansSemi: "Onest-SemiBold.ttf",
  sansSemiFamily: "Onest SemiBold",
} as const;
