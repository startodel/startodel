/**
 * Date and time for a viewer's zone. Callers pass the zone from the browser after mount so the
 * server HTML and the first client render stay identical.
 */
export const localTimestampFields = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
} as const satisfies Intl.DateTimeFormatOptions;

export function formatLocalTimestamp(locale: string, iso: string, timeZone: string) {
  return new Intl.DateTimeFormat(locale, { ...localTimestampFields, timeZone }).format(
    new Date(iso),
  );
}
