import { toValue, type MaybeRefOrGetter } from "vue";

type DateStyle = "medium" | "short";

export function createDisplayDate(locale: string, style: DateStyle, timeZone = "UTC") {
  if (style === "medium") {
    const format = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone });
    return (value: string) => format.format(new Date(value));
  }
  const options: Intl.DateTimeFormatOptions = {
    month: locale === "ru" ? "long" : "short",
    day: "numeric",
    timeZone,
  };
  const withinYear = new Intl.DateTimeFormat(locale, options);
  const withYear = new Intl.DateTimeFormat(locale, { ...options, year: "numeric" });
  return (value: string) => {
    const date = new Date(value);
    const currentYear = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }).format(
      new Date(),
    );
    const dateYear = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }).format(date);
    const format = dateYear === currentYear ? withinYear : withYear;
    return format.format(date);
  };
}

export function useDisplayDate(style: DateStyle = "medium", timeZone?: MaybeRefOrGetter<string>) {
  const { locale } = useI18n();
  const format = computed(() =>
    createDisplayDate(locale.value, style, timeZone === undefined ? "UTC" : toValue(timeZone)),
  );
  return (value: string) => format.value(value);
}
