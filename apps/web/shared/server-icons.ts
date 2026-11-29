import type { Icon } from "@modelcontextprotocol/sdk/types.js";

/** Square mark sizes advertised on MCP `initialize` and in the web manifest. */
export const serverIconSizes = [48, 96, 192, 512] as const;

/** Brand files that can sit in a shared cache. The art changes rarely and the URLs are stable. */
export const brandIconCacheControl = "public, max-age=604800";

/** Absolute icon URLs for MCP `Implementation.icons`. PNGs are rasterized from `favicon.svg`. */
export function serverIcons(origin: string): Icon[] {
  const base = new URL(origin).origin;
  return [
    ...serverIconSizes.map((size) => ({
      src: new URL(`/brand/icon-${size}.png`, base).href,
      mimeType: "image/png",
      sizes: [`${size}x${size}`],
    })),
    {
      src: new URL("/brand/favicon.svg", base).href,
      mimeType: "image/svg+xml",
      sizes: ["any"],
    },
  ];
}

/** Largest PNG, used where a single logo URL is accepted. */
export function serverLogoUri(origin: string) {
  return new URL("/brand/icon-512.png", new URL(origin).origin).href;
}
