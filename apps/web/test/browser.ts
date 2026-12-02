import { existsSync } from "node:fs";
import { createRequire } from "node:module";
const web = createRequire(new URL("../package.json", import.meta.url));

export const { chromium }: typeof import("playwright") = web("playwright");

export function chromePath() {
  return [
    process.env.CHROME,
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    chromium.executablePath(),
  ].find((path) => path && existsSync(path));
}
