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

// A CodeMirror identifier may share a text node with spaces or punctuation.
export async function pointAtWord(line: import("playwright").Locator, word: string) {
  await line.scrollIntoViewIfNeeded();
  return line.evaluate((el, word) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const start = node.textContent!.indexOf(word);
      if (start < 0) continue;
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, start + word.length);
      const box = range.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    throw new Error("Missing word " + word);
  }, word);
}
