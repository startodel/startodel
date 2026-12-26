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
const type = z.literal("measure");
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
]);
export type BoardVisual = z.infer<typeof BoardVisual>;

export function isBoardVisual(block: BoardDetail): block is BoardVisual {
  return block.type === "measure";
}

const reading = (locale: string) => new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
const ru = reading("ru"),
  en = reading("en");

// Keep rank, ties, values and units in the same order for every reader.
// The layout estimate uses language-independent figures.
export function boardMeasureRows(block: BoardVisual, locale?: string) {
  const format = (n: number) => (locale ? (locale === "ru" ? ru : en).format(n) : String(n));
  if (block.variant === "bars") {
    const max = Math.max(...block.items.map((item) => item.value));
    return block.items
      .toSorted((a, b) => b.value - a.value)
      .map(({ label, value }) => ({
        label,
        value: format(value),
        unit: block.unit,
        context: undefined,
        fraction: max ? value / max : 0,
      }));
  }
  return (block.variant === "fact" ? [block] : block.items).map(
    ({ label, value, unit, context }) => ({
      label,
      value: format(value),
      unit,
      context,
      fraction: undefined,
    }),
  );
}

export function boardVisualText(block: BoardVisual, locale?: string) {
  return boardMeasureRows(block, locale)
    .map(
      ({ label, value, unit, context }) =>
        label + " — " + value + " " + unit + (context ? " · " + context : ""),
    )
    .join("\n");
}
