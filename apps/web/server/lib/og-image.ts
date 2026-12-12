import { fileURLToPath } from "node:url";
import { Resvg, renderAsync } from "@resvg/resvg-js";
import { artwork, fontUrls, ogPalette } from "virtual:og-assets";
import { escapeXml } from "./xml";

const font = { loadSystemFonts: false, fontFiles: fontUrls.map((url) => fileURLToPath(url)) };

function lines(value: string, columns: number, limit: number) {
  // Bound the work even for long unbroken titles. Preserve code points when wrapping.
  const chars = Array.from(
    value
      .slice(0, 512)
      .toWellFormed()
      .replace(/[^\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
  const result = [];
  while (chars.length > columns && result.length < limit - 1) {
    const space = chars.lastIndexOf(" ", columns);
    const chunk = chars.splice(0, space > 0 ? space + 1 : columns);
    result.push(chunk.join("").trimEnd());
  }
  if (chars.length > columns) {
    result.push(
      chars
        .slice(0, columns - 1)
        .join("")
        .trimEnd() + "…",
    );
  } else {
    result.push(chars.join(""));
  }
  return result.map(escapeXml);
}

export async function ogImage(title: string, kicker: string, subtitle = "") {
  const size = title.length > 36 ? 48 : 60;
  const titleLines = lines(title, size === 48 ? 20 : 15, 4);
  const leading = Math.ceil(size * 1.2);
  const top = 340 - ((titleLines.length - 1) * leading) / 2;
  const copy = `
      <text y="${top - size - 12}" font-size="18" fill="${ogPalette.stone}">${lines(kicker, 40, 1)[0]}</text>
      ${titleLines.map((line, i) => `<text y="${top + i * leading}" font-size="${size}" fill="${ogPalette.ink}">${line}</text>`).join("")}
      <text y="${top + (titleLines.length - 1) * leading + 43}" font-size="20" fill="${ogPalette.muted}">${lines(subtitle, 39, 1)[0]}</text>`;
  // Proportional text can exceed the column even with the character limit.
  // Measure only the bounded, escaped copy and scale both axes together.
  const frame = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
      width="1200" height="630" font-family="Literata">`;
  const bounds = new Resvg(frame + copy + "</svg>", { font }).innerBBox();
  const scale = Math.min(1, 552 / (bounds?.width || 1));
  const svg = `${frame}
    <defs><pattern id="grid" x="7" y="7" width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="16" height="16" fill="${ogPalette.bg}"/><circle cx="1" cy="1" r="1" fill="${ogPalette.grid}"/>
    </pattern></defs>
    <image width="1200" height="630" xlink:href="${artwork}"/>
    <rect x="48" y="128" width="592" height="400" fill="url(#grid)"/>
    <g transform="translate(72 320) scale(${scale}) translate(0 -320)">${copy}</g>
  </svg>`;
  const rendered = await renderAsync(svg, { font });
  return new Response(new Uint8Array(rendered.asPng()), {
    headers: { "content-type": "image/png" },
  });
}
