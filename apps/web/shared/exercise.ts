export function fenced(source: string, language?: string): string;
export function fenced(source: string | undefined, language?: string): string | undefined;
export function fenced(source: string | undefined, language = "") {
  if (source === undefined) return;
  let length = 3;
  for (const match of source.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
  const marker = "`".repeat(length);
  const info = /^[\w+#.-]+$/.test(language) ? language : "";
  return `${marker}${info}\n${source}\n${marker}`;
}
