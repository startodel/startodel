import { z } from "zod";
import type { BoardDetail } from "./board.ts";

// Visuals carry public, literal content only. The display and text equivalent
// must never round a measurement away or let the author set a chart scale.
const caption = (length: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(length)
    .refine((s) => !/[\p{Cc}\u2028\u2029]/u.test(s) && s.isWellFormed());
const label = caption(48);
const unit = caption(16);
const context = caption(100).optional();
const value = z
  .number()
  .min(-999_999_999)
  .max(999_999_999)
  .refine((n) => Number(n.toFixed(6)) === n, "Use at most six decimal places")
  .overwrite((n) => (n === 0 ? 0 : n));
const metric = z.strictObject({ label, value, unit, context });
const distinct = (items: { label: string }[]) =>
  new Set(items.map((item) => item.label.normalize())).size === items.length;
const description = caption(100);
const entry = z.strictObject({ label, text: description });
const cell = z.strictObject({
  text: caption(48),
  tone: z.enum(["positive", "caution"]).optional(),
});
const column = z.strictObject({ label, unit: unit.optional() });
const columnLabel = ({ label, unit }: z.infer<typeof column>) =>
  unit ? label + " (" + unit + ")" : label;
const type = z.literal("measure");
const compare = z.literal("compare");
const tabular = z.literal("tabular");
export const BoardVisual = z.discriminatedUnion("variant", [
  z.strictObject({ type, variant: z.literal("fact"), ...metric.shape }),
  z.strictObject({
    type,
    variant: z.literal("pair"),
    items: z.array(metric).length(2).refine(distinct, "Use distinct labels"),
  }),
  z.strictObject({
    type,
    variant: z.literal("bars"),
    unit,
    items: z
      .array(z.strictObject({ label, value: value.nonnegative() }))
      .min(2)
      .max(5)
      .refine(distinct, "Use distinct labels"),
  }),
  z
    .strictObject({
      type: compare,
      variant: z.literal("before-after"),
      before: description,
      after: description,
    })
    .refine(({ before, after }) => before.normalize() !== after.normalize(), "Describe a change"),
  z.strictObject({
    type: compare,
    variant: z.literal("options"),
    items: z.array(entry).min(2).max(3).refine(distinct, "Use distinct options"),
  }),
  z
    .strictObject({
      type: compare,
      variant: z.literal("tradeoff"),
      benefit: description,
      limitation: description,
    })
    .refine(
      ({ benefit, limitation }) => benefit.normalize() !== limitation.normalize(),
      "Describe both sides",
    ),
  z.strictObject({
    type: tabular,
    variant: z.literal("key-value"),
    items: z.array(entry).min(1).max(4).refine(distinct, "Use distinct keys"),
  }),
  z
    .strictObject({
      type: tabular,
      variant: z.literal("matrix"),
      heading: label,
      columns: z.array(label).min(1).max(3),
      rows: z
        .array(z.strictObject({ label, cells: z.array(cell).min(1).max(3) }))
        .min(1)
        .max(3)
        .refine(distinct, "Use distinct rows"),
    })
    .refine(
      ({ heading, columns }) => distinct([heading, ...columns].map((label) => ({ label }))),
      "Use distinct headers",
    )
    .refine(
      ({ columns, rows }) => rows.every((row) => row.cells.length === columns.length),
      "Provide one cell per column",
    ),
  // The stub identifying each row counts toward the table's three columns.
  z
    .strictObject({
      type: tabular,
      variant: z.literal("table"),
      heading: label,
      columns: z.array(column).min(1).max(2),
      rows: z
        .array(
          z.strictObject({
            label,
            values: z
              .array(z.union([value, caption(48)]))
              .min(1)
              .max(2),
          }),
        )
        .min(1)
        .max(4)
        .refine(distinct, "Use distinct rows"),
    })
    .refine(
      ({ heading, columns }) =>
        distinct([{ label: heading }, ...columns]) &&
        distinct([{ label: heading }, ...columns.map((c) => ({ label: columnLabel(c) }))]),
      "Use distinct headers",
    )
    .refine(
      ({ columns, rows }) =>
        rows.every(
          (row) =>
            row.values.length === columns.length &&
            row.values.every(
              (v, i) => (typeof v === "number") === (columns[i]!.unit !== undefined),
            ),
        ),
      "Use one value per column, numbers for columns with units and text otherwise",
    ),
]);
export type BoardVisual = z.infer<typeof BoardVisual>;

export function isBoardVisual(block: BoardDetail): block is BoardVisual {
  return block.type === "measure" || block.type === "compare" || block.type === "tabular";
}

const reading = (locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
const ru = reading("ru"),
  en = reading("en");

const formatted = (n: number, locale?: string) =>
  locale ? (locale === "ru" ? ru : en).format(n) : String(n);

// Keep rank, ties, values and units in the same order for every reader.
// The layout estimate uses language-independent figures.
export function boardMeasureRows(block: BoardVisual, locale?: string) {
  if (block.type !== "measure") return [];
  if (block.variant === "bars") {
    const max = Math.max(...block.items.map((item) => item.value));
    return block.items
      .toSorted((a, b) => b.value - a.value)
      .map(({ label, value }) => ({
        label,
        value: formatted(value, locale),
        unit: block.unit,
        context: undefined,
        fraction: max ? value / max : 0,
      }));
  }
  return (block.variant === "fact" ? [block] : block.items).map(
    ({ label, value, unit, context }) => ({
      label,
      value: formatted(value, locale),
      unit,
      context,
      fraction: undefined,
    }),
  );
}

export type BoardCompareRole = "before" | "after" | "benefit" | "limitation";
type RoleLabel = (role: BoardCompareRole) => string;
export function boardCompareRows(
  block: Extract<BoardVisual, { type: "compare" }>,
  role: RoleLabel = (key) => key,
) {
  if (block.variant === "options") return block.items;
  if (block.variant === "tradeoff")
    return [
      { label: role("benefit"), text: block.benefit },
      { label: role("limitation"), text: block.limitation },
    ];
  return [
    { label: role("before"), text: block.before },
    { label: role("after"), text: block.after },
  ];
}

export function boardGrid(
  block: Extract<BoardVisual, { variant: "matrix" | "table" }>,
  locale?: string,
) {
  const columns = block.columns.map((c) =>
    typeof c === "string"
      ? { label: c, numeric: false }
      : { label: columnLabel(c), numeric: !!c.unit },
  );
  const rows = block.rows.map((row) => ({
    label: row.label,
    cells:
      "cells" in row
        ? row.cells
        : row.values.map((v) => ({
            text: typeof v === "string" ? v : formatted(v, locale),
            tone: undefined,
          })),
  }));
  return { columns, rows };
}

export function boardVisualText(block: BoardVisual, locale?: string, role?: RoleLabel) {
  if (block.type === "compare" || block.variant === "key-value") {
    const rows = block.type === "compare" ? boardCompareRows(block, role) : block.items;
    return rows.map(({ label, text }) => label + " — " + text).join("\n");
  }
  if (block.type === "tabular") {
    const { columns, rows } = boardGrid(block, locale);
    return rows
      .map(({ label, cells }) =>
        [
          block.heading + " — " + label,
          ...cells.map((cell, i) => columns[i]!.label + " — " + cell.text),
        ].join(" · "),
      )
      .join("\n");
  }
  return boardMeasureRows(block, locale)
    .map(
      ({ label, value, unit, context }) =>
        label + " — " + value + " " + unit + (context ? " · " + context : ""),
    )
    .join("\n");
}
