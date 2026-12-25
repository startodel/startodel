import { expect, test } from "vite-plus/test";
import { focusPages, focusPageLength } from "../app/ui-types/board-focus-pages";

test("focus continuation preserves every grapheme and code line, including an unbroken token", () => {
  const paragraph = "An explanation with spaces followed by " + "𐐷".repeat(60);
  const code = "one();\n" + "x".repeat(80) + "\nfinish();\n";
  const list = ["first item", "second item", "third item", "fourth item"];
  const lead = "Introduction";
  const pages = focusPages(
    lead,
    [
      { type: "paragraph", text: paragraph },
      { type: "code", text: code, language: "js" },
      { type: "list", ordered: true, items: list },
    ],
    (page) => focusPageLength(page) <= 23,
  );
  expect(pages.length).toBeGreaterThan(6);
  expect(pages.map((page) => page.lead ?? "").join("")).toBe(lead);
  const blocks = pages.flatMap((page) => page.details);
  expect(blocks.flatMap((block) => (block.type === "paragraph" ? [block.text] : [])).join("")).toBe(
    paragraph,
  );
  expect(blocks.flatMap((block) => (block.type === "code" ? [block.text] : [])).join("")).toBe(
    code,
  );
  const lists = blocks.filter((block) => block.type === "list");
  expect(lists.flatMap((block) => block.items)).toEqual(list);
  expect(lists.map((block) => block.start ?? 1)).toEqual([1, 3]);
  for (const page of pages) expect(focusPageLength(page)).toBeLessThanOrEqual(23);
});
