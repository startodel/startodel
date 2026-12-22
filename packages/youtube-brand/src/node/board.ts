import { loadImage } from "@napi-rs/canvas";
import { readFile } from "node:fs/promises";
import { type BoardCopy, drawBoard } from "../draw-board.ts";
import type { PenImage } from "../surface.ts";
import { ensureFonts } from "./fonts.ts";
import { createPen } from "./pen.ts";

const logo = new URL("../../../../apps/web/public/brand/logo.svg", import.meta.url);

export function builtInArt(art: string) {
  return art === "timer" || art === "worker";
}

async function layer(file: string) {
  const data = await readFile(file);
  if (data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
    throw new Error("Use a transparent PNG.");
  const image = await loadImage(data);
  if (Math.max(image.width, image.height) < 544)
    throw new Error("Supply at least 544px on the long edge.");
  // Check visible and transparent areas at layout scale, including files with an opaque alpha channel.
  const scale = 544 / Math.max(image.width, image.height);
  const proof = createPen(Math.round(image.width * scale), Math.round(image.height * scale));
  proof.drawImage(image, 0, 0, proof.width, proof.height);
  const pixels = proof.rgba();
  let clear = false;
  let visible = false;
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] === 0) clear = true;
    if (pixels[i] > 0) visible = true;
  }
  if (!clear || !visible) throw new Error("Use a cutout PNG with visible and transparent pixels.");
  return image;
}

export function phoneProof(source: PenImage) {
  const phone = createPen(360, Math.round((source.height * 360) / source.width));
  phone.ctx.imageSmoothingQuality = "high";
  phone.drawImage(source, 0, 0, phone.width, phone.height);
  return phone.png();
}

export async function renderBoard(copy: BoardCopy, art?: string, portrait?: string) {
  ensureFonts();
  const pen =
    copy.kind === "short-thumbnail"
      ? createPen(2160, 3840)
      : copy.kind === "opener"
        ? createPen(1920, 1080)
        : createPen(1280, 720);
  pen.ctx.imageSmoothingQuality = "high";
  const illustration =
    art && builtInArt(art)
      ? await loadImage(await readFile(new URL(`../../assets/art/${art}.svg`, import.meta.url)))
      : art
        ? await layer(art)
        : undefined;
  drawBoard(pen, copy, {
    logo: await loadImage(await readFile(logo)),
    art: illustration,
    portrait: portrait ? await layer(portrait) : undefined,
  });
  return { png: pen.png(), phone: phoneProof(pen.image()) };
}
