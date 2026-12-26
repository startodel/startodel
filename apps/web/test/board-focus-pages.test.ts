import { boardVisualText, type BoardVisual } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { inlineCodeTokens } from "../app/utils/code-tokens";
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

test("if the relationship labels cannot repeat, each character still appears before the lead", () => {
  const subtitle = "Source → Long destination";
  const pages = focusPages(
    "Explanation",
    [],
    (page) => (page.subtitle?.length ?? 0) + focusPageLength(page) <= 10,
    undefined,
    subtitle,
  );
  expect(pages.map((page) => (page.subtitle ?? "") + (page.lead ?? "")).join("")).toBe(
    subtitle + "Explanation",
  );
  expect(pages.at(-1)?.subtitle).toBe("");
});

test("a continuation inside a Rust string keeps the colors of the complete example", async () => {
  const source = 'let s = "' + "x".repeat(120) + '"; println!("{s}");';
  const pages = focusPages(
    "Intro",
    [{ type: "code", language: "rust", text: source }],
    (page) => focusPageLength(page) <= 36,
  );
  const slices = pages.flatMap((page) => page.details).filter((block) => block.type === "code");
  expect(slices.length).toBeGreaterThan(3);
  const complete = await inlineCodeTokens(source, "rust");
  const tokens = await Promise.all(
    slices.map((block) => inlineCodeTokens(block.text, "rust", block.codeRange)),
  );
  const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const characters = (parts: typeof complete) =>
    parts?.flatMap((t) =>
      Array.from(graphemes.segment(t.content), ({ segment }) => [segment, t.color]),
    );
  expect(tokens.flatMap(characters)).toEqual(characters(complete));
});

test("a measurement stays intact on its own page and a narrow fallback has the same reading offset", () => {
  const block = {
    type: "measure",
    variant: "bars",
    unit: "ms",
    items: [
      { label: "Parse", value: 1.25 },
      { label: "Fetch", value: 20 },
    ],
  } as const;
  const blocks = [{ ...block, items: [...block.items] }];
  const pages = focusPages("Start", blocks, (page) => !page.lead || !page.details.length);
  expect(pages).toEqual([{ lead: "Start", details: [] }, { details: blocks }]);
  const narrow = focusPages(
    "Start",
    blocks,
    (page) => !page.details.some((b) => b.type === "measure") && focusPageLength(page) <= 10,
  );
  expect(narrow.every((page) => focusPageLength(page) > 0)).toBe(true);
  const text = narrow
    .flatMap((page) => page.details)
    .map((b) => (b.type === "paragraph" ? b.text : ""))
    .join("");
  expect(text).toBe("Fetch — 20 ms\nParse — 1.25 ms");
  expect(focusPageLength(pages[1]!)).toBe(text.length);
});

test("localized comparisons and grids keep the same offset after fallback and resize", () => {
  const details = [
    {
      type: "compare" as const,
      variant: "before-after" as const,
      before: "Оригинал",
      after: "Печать",
    },
    {
      type: "tabular" as const,
      variant: "table" as const,
      heading: "Этап",
      columns: [{ label: "Время", unit: "с" }],
      rows: [{ label: "Печать", values: [0.25] }],
    },
  ];
  const read = (block: BoardVisual) =>
    boardVisualText(block, "ru", (key) => (key === "before" ? "До" : "После"));
  const limit = 12;
  const narrow = focusPages("Старт", details, (page) => focusPageLength(page, read) <= limit, read);
  const text = narrow
    .flatMap((page) => page.details)
    .map((b) => (b.type === "paragraph" ? b.text : ""))
    .join("");
  expect(text).toBe("До — Оригинал\nПосле — ПечатьЭтап — Печать · Время (с) — 0,25");
  expect(focusPageLength({ details }, read)).toBe(text.length);
  for (const page of narrow) expect(focusPageLength(page, read)).toBeLessThanOrEqual(limit);
});

test("timeline and group readings retain their offsets across narrow continuations", () => {
  const details: BoardVisual[] = [
    {
      type: "sequence",
      variant: "timeline",
      spacing: "ordinal",
      events: [
        { at: "11:00", label: "Вход" },
        { at: "12:30", label: "Начало" },
      ],
    },
    { type: "relation", variant: "group", category: "Залы", members: ["А", "Б"] },
  ];
  const read = (block: BoardVisual) =>
    boardVisualText(block, "ru", (key) => (key === "ordinal" ? "Порядок" : "Группа"));
  const narrow = focusPages("", details, (page) => focusPageLength(page, read) <= 10, read);
  expect(narrow.every((page) => focusPageLength(page, read) > 0)).toBe(true);
  const text = narrow
    .flatMap((page) => page.details)
    .map((b) => (b.type === "paragraph" ? b.text : ""))
    .join("");
  expect(text).toBe("Порядок\n11:00 — Вход\n12:30 — НачалоГруппа — Залы\nА · Б");
  expect(focusPageLength({ details }, read)).toBe(text.length);
  for (const page of narrow) expect(focusPageLength(page, read)).toBeLessThanOrEqual(10);
});

test("localized shares and conditions keep identical offsets through read-only text continuations", () => {
  const details: BoardVisual[] = [
    {
      type: "measure",
      variant: "share",
      unit: "м",
      total: 2.5,
      items: [
        { label: "А", value: 2.5 },
        { label: "Б", value: 0 },
      ],
    },
    {
      type: "accent",
      variant: "checklist",
      items: [
        { label: "Проверено", status: "met" },
        { label: "Согласовано", status: "met" },
      ],
    },
  ];
  const read = (block: BoardVisual) =>
    boardVisualText(block, "ru", (key) => (key === "total" ? "Всего" : "Да"));
  const narrow = focusPages("", details, (page) => focusPageLength(page, read) <= 17, read);
  const text = narrow
    .flatMap((page) => page.details)
    .map((b) => (b.type === "paragraph" ? b.text : ""))
    .join("");
  expect(text).toBe("Всего — 2,5 м\nА — 2,5 м\nБ — 0 мПроверено — Да\nСогласовано — Да");
  for (const page of narrow) expect(focusPageLength(page, read)).toBeLessThanOrEqual(17);
  expect(focusPageLength({ details }, read)).toBe(text.length);
});

test("a diagram fallback keeps branch labels with the outcomes that fit on the next page", () => {
  const decision: BoardVisual = {
    type: "relation",
    variant: "decision",
    question: "Stock?",
    branches: [
      { label: "Yes", text: "Reserve." },
      { label: "No", text: "Offer a restock alert." },
    ],
  };
  const pages = focusPages("Order", [decision], (page) => focusPageLength(page) <= 35);
  expect(pages.flatMap((page) => page.details)).toEqual([
    { type: "paragraph", text: "Stock?\nYes — Reserve.\n" },
    { type: "paragraph", text: "No — Offer a restock alert." },
  ]);
});
