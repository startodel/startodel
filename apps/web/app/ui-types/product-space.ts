import type { LinkTarget } from "./nav";

export interface ProductLinks {
  learning?: LinkTarget;
  boards?: LinkTarget;
  hub?: LinkTarget;
}

export type ProductSpace = "learning" | "boards";

/** A shared Settings page can remember a product, never an arbitrary return URL. */
export function settingsOrigin(value: unknown): ProductSpace | undefined {
  return value === "learning" || value === "boards" ? value : undefined;
}

export function spaceHome(space?: ProductSpace) {
  return space === "learning" ? "/dashboard" : space === "boards" ? "/boards" : "/app";
}

export function settingsDestination(path: "/settings" | "/settings/connect", space?: ProductSpace) {
  return space ? { path, query: { from: space } } : { path };
}
