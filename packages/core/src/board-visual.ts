import { z } from "zod";
import type { BoardDetail } from "./board.ts";

// Visuals carry public, literal content only. The display and text equivalent
// preserve exact measurements. Only the renderer determines chart geometry.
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
// Five terms at the measurement limit still fit within Number.MAX_SAFE_INTEGER.
// Sum decimal millionths so 0.1 and 0.2 account for exactly 0.3.
const millionths = (n: number) => Math.round(n * 1_000_000);
const interval = { min: value, max: value };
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
const accent = z.literal("accent");
const compare = z.literal("compare");
const tabular = z.literal("tabular");
const sequence = z.literal("sequence");
const relation = z.literal("relation");
const members = z
  .array(label)
  .min(2)
  .max(4)
  .refine(
    (items) => new Set(items.map((item) => item.normalize())).size === items.length,
    "Use distinct names",
  );
const at = z.union([z.iso.date(), z.iso.time({ precision: -1 })]);
export const BoardVisual = z.discriminatedUnion("variant", [
  z.strictObject({
    type: sequence,
    variant: z.literal("steps"),
    items: z
      .array(z.strictObject({ label, text: description.optional() }))
      .min(2)
      .max(4),
  }),
  z.strictObject({
    type: sequence,
    variant: z.literal("timeline"),
    spacing: z.literal("ordinal"),
    events: z
      .array(z.strictObject({ at, label }))
      .min(2)
      .max(4)
      // ISO dates and same-day minute times each have one sortable, fixed-width form.
      .refine(
        (events) =>
          events.every(
            ({ at }, i) => !i || (events[i - 1]!.at.length === at.length && events[i - 1]!.at < at),
          ),
        "Use increasing dates or increasing times on one day",
      ),
  }),
  z.strictObject({
    type: relation,
    variant: z.literal("decision"),
    question: description,
    branches: z.array(entry).min(2).max(3).refine(distinct, "Label each branch distinctly"),
  }),
  z.strictObject({
    type: relation,
    variant: z.literal("pipeline"),
    input: description,
    change: description,
    output: description,
  }),
  z.strictObject({ type: relation, variant: z.literal("group"), category: label, members }),
  z
    .strictObject({
      type: relation,
      variant: z.literal("hierarchy"),
      parent: label,
      children: members,
    })
    .refine(
      ({ parent, children }) => !children.some((child) => child.normalize() === parent.normalize()),
      "A parent cannot be its own child",
    ),
  z.strictObject({
    type: accent,
    variant: z.literal("callout"),
    intent: z.enum(["takeaway", "caution"]).optional(),
    text: description,
  }),
  z.strictObject({
    type: accent,
    variant: z.literal("checklist"),
    items: z
      .array(z.strictObject({ label, status: z.enum(["met", "unmet", "unknown"]) }))
      .min(1)
      .max(4)
      .refine(distinct, "Use distinct conditions"),
  }),
  z
    .strictObject({
      type,
      variant: z.literal("share"),
      total: value.positive(),
      unit,
      items: z
        .array(z.strictObject({ label, value: value.nonnegative() }))
        .min(2)
        .max(5)
        .refine(distinct, "Use distinct parts"),
    })
    .refine(
      ({ total, items }) =>
        items.reduce((sum, item) => sum + millionths(item.value), 0) === millionths(total),
      "Parts must sum to the stated total",
    ),
  z
    .strictObject({
      type,
      variant: z.literal("range"),
      ...interval,
      unit,
      band: z.strictObject(interval).optional(),
      marker: value.optional(),
    })
    .refine(
      ({ min, max, band, marker }) =>
        min < max &&
        (!band || (min <= band.min && band.min < band.max && band.max <= max)) &&
        (marker === undefined || (min <= marker && marker <= max)),
      "Use increasing bounds and keep the band and marker inside the scale",
    ),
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
  return "variant" in block;
}

const reading = (locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
const ru = reading("ru"),
  en = reading("en");

const formatted = (n: number, locale?: string) =>
  locale ? (locale === "ru" ? ru : en).format(n) : String(n);

// Keep rank, ties, values and units in the same order for every reader.
// The layout estimate uses language-independent figures.
export function boardMeasureRows(block: BoardVisual, locale?: string) {
  if (block.type !== "measure" || block.variant === "share" || block.variant === "range") return [];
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
export type BoardVisualRole =
  | BoardCompareRole
  | "total"
  | "minimum"
  | "maximum"
  | "band"
  | "marker"
  | "takeaway"
  | "caution"
  | "met"
  | "unmet"
  | "unknown"
  | "ordinal"
  | "input"
  | "change"
  | "output"
  | "group"
  | "parent"
  | "children";
type RoleLabel = (role: BoardVisualRole) => string;
export const boardPipelineRoles = ["input", "change", "output"] as const;
export function boardCompareRows(
  block: Extract<BoardVisual, { type: "compare" }>,
  role: (key: BoardCompareRole) => string = (key) => key,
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

export type BoardScale = Extract<BoardVisual, { variant: "range" | "share" }>;

// Derive intervals in [0, 1] from the same exact units as the total check.
// Subtract first, then divide, even for a tiny domain far from zero.
export function boardScaleGeometry(block: BoardScale) {
  if (block.variant === "share") {
    const total = millionths(block.total);
    let end = 0;
    const spans = block.items.map(({ value }) => {
      const start = end;
      end += millionths(value);
      return { start: start / total, end: end / total };
    });
    return { spans };
  }
  const min = millionths(block.min),
    span = millionths(block.max) - min;
  const at = (n: number) => (millionths(n) - min) / span;
  return {
    spans: block.band ? [{ start: at(block.band.min), end: at(block.band.max) }] : [],
    marker: block.marker === undefined ? undefined : at(block.marker),
  };
}

export function boardScaleRows(block: BoardScale, locale?: string, role: RoleLabel = (key) => key) {
  const row = (label: string, n: number) => ({
    label,
    text: formatted(n, locale) + " " + block.unit,
  });
  if (block.variant === "share")
    return [
      row(role("total"), block.total),
      ...block.items.map(({ label, value }) => row(label, value)),
    ];
  const rows = [row(role("minimum"), block.min), row(role("maximum"), block.max)];
  if (block.band)
    rows.push({
      label: role("band"),
      text:
        formatted(block.band.min, locale) +
        " … " +
        formatted(block.band.max, locale) +
        " " +
        block.unit,
    });
  if (block.marker !== undefined) rows.push(row(role("marker"), block.marker));
  return rows;
}

export function boardVisualText(
  block: BoardVisual,
  locale?: string,
  role: RoleLabel = (key) => key,
) {
  switch (block.variant) {
    case "share":
    case "range":
      return boardScaleRows(block, locale, role)
        .map(({ label, text }) => label + " — " + text)
        .join("\n");
    case "callout":
      return role(block.intent ?? "takeaway") + " — " + block.text;
    case "checklist":
      return block.items.map(({ label, status }) => label + " — " + role(status)).join("\n");
    case "steps":
      return block.items
        .map(({ label, text }, i) => i + 1 + ". " + label + (text ? " — " + text : ""))
        .join("\n");
    case "timeline":
      return [role("ordinal"), ...block.events.map(({ at, label }) => at + " — " + label)].join(
        "\n",
      );
    case "decision":
      return [
        block.question,
        ...block.branches.map(({ label, text }) => label + " — " + text),
      ].join("\n");
    case "pipeline":
      return boardPipelineRoles.map((key) => role(key) + " — " + block[key]).join("\n");
    case "group":
      return role("group") + " — " + block.category + "\n" + block.members.join(" · ");
    case "hierarchy":
      return (
        role("parent") +
        " — " +
        block.parent +
        "\n" +
        role("children") +
        " — " +
        block.children.join(" · ")
      );
  }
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
