import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, test } from "vite-plus/test";
import { brandFile, overlayFile } from "../src/index.ts";
import { COPPER, INK } from "../src/tokens.ts";

test("both OBS overlays use the renderer's ink and copper", () => {
  for (const name of ["layout.html", "lower-third.html"]) {
    const html = readFileSync(overlayFile(name), "utf8").toLowerCase();
    expect(html).toContain(INK.toLowerCase());
    expect(html).toContain(COPPER.toLowerCase());
  }
});

test("the lower third loads the bundled rounded mark", () => {
  const file = overlayFile("lower-third.html");
  const src = readFileSync(file, "utf8").match(/<img[^>]+src="([^"]+)"/)?.[1];
  const mark = brandFile("startodel-icon-rounded-1024.png");
  expect(resolve(dirname(file), src ?? "")).toBe(mark);
  expect(existsSync(mark)).toBe(true);
});
