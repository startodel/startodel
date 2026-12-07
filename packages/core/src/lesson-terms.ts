import MarkdownIt, { type Token } from "markdown-it";
import { parseHttpUrl, type LessonTerms } from "./content.ts";

/** The checker and reader parse the same visible prose, including automatic links. */
export function lessonMarkdownParser() {
  const md = new MarkdownIt({ html: false, linkify: true });
  md.validateLink = (url) => parseHttpUrl(url) !== undefined;
  return md;
}

const word = "[\\p{L}\\p{N}\\p{M}_]";
// Escape a literal outside a character class. A hyphen is already literal in Unicode mode.
function escapeSpelling(name: string) {
  return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termPatterns(terms: LessonTerms) {
  const names = terms.flatMap(({ id, term, aliases }) =>
    [term, ...(aliases ?? [])].map((name) => ({ id, name: name.normalize("NFC") })),
  );
  return [...Map.groupBy(names, ({ name }) => name.length)]
    .sort(([a], [b]) => b - a)
    .map(([, spellings]) => {
      const alternatives = spellings.map(({ name }) => "(" + escapeSpelling(name) + ")").join("|");
      // A lookahead also finds overlapping phrases that begin at different words.
      return {
        spellings,
        regex: new RegExp(`(?<!${word})(?=(?:${alternatives})(?!${word}))`, "giu"),
      };
    });
}

type Scan = { patterns: ReturnType<typeof termPatterns>; seen: Set<string> };

// These rules only measure literal syntax. None of their HTML or link tokens are rendered.
// Diagram captions remain plain text, including any Markdown delimiters the author typed.
const literalSyntax = new MarkdownIt("zero", { html: true }).enable([
  "html_inline",
  "backticks",
  "link",
  "image",
  "autolink",
]);
function* protectedRanges(text: string, caption: boolean) {
  if (!caption && !text.includes("<")) return;
  const starts = caption ? /[<`![]/g : /</g;
  const state = new literalSyntax.inline.State(text, literalSyntax, {}, []);
  for (const match of text.matchAll(starts)) {
    if (match.index < state.pos) continue;
    state.pos = match.index;
    literalSyntax.inline.skipToken(state);
    if (state.pos > match.index + 1) yield { start: match.index, end: state.pos };
  }
}

function textToken(content: string, type = "text") {
  const part = new MarkdownIt.Token(type, "", 0);
  part.content = content;
  return part;
}

const startsWord = /^[\p{L}\p{N}\p{M}_]/u;
const endsWord = /[\p{L}\p{N}\p{M}_]$/u;

function markText(token: Token, scan: Scan, left = "", right = "", caption = false) {
  const content = token.content.normalize("NFC");
  const reserved = new Uint8Array(content.length);
  for (const { start, end } of protectedRanges(content, caption)) reserved.fill(1, start, end);
  const hits: { id: string; start: number; end: number }[] = [];
  for (const { spellings, regex } of scan.patterns) {
    for (const match of content.matchAll(regex)) {
      const group = match.findIndex((value, i) => i > 0 && value !== undefined);
      const start = match.index;
      const end = start + match[group]!.length;
      if (
        (start === 0 && endsWord.test(left)) ||
        (end === content.length && startsWord.test(right))
      )
        continue;
      if (reserved.subarray(start, end).includes(1)) continue;
      reserved.fill(1, start, end);
      hits.push({ id: spellings[group - 1]!.id, start, end });
    }
  }
  const result: Token[] = [];
  let start = 0;
  for (const hit of hits.sort((a, b) => a.start - b.start)) {
    if (scan.seen.has(hit.id)) continue;
    scan.seen.add(hit.id);
    if (hit.start > start) result.push(textToken(content.slice(start, hit.start)));
    const term = textToken(content.slice(hit.start, hit.end), "lesson_term");
    term.attrSet("data-term-id", hit.id);
    result.push(term);
    start = hit.end;
  }
  if (!result.length) return [token];
  if (start < content.length) result.push(textToken(content.slice(start)));
  return result;
}

function visibleText(token: Token) {
  return token.nesting ? "" : token.type.endsWith("break") ? " " : token.content;
}

const prose = lessonMarkdownParser();

/** Rendered wording, including headings, link labels and code, without markup destinations. */
export function* lessonMarkdownText(source: string) {
  for (const token of prose.parse(source, {})) {
    if (token.type === "inline") yield token.children?.map(visibleText).join("") ?? "";
    else if (token.type === "fence" || token.type === "code_block") yield token.content;
  }
}

const parser = lessonMarkdownParser();
parser.core.ruler.push("lesson_terms", (state) => {
  const scan = state.env.termScan as Scan;
  for (const [index, token] of state.tokens.entries()) {
    if (
      token.type !== "inline" ||
      !token.children ||
      state.tokens[index - 1]?.type === "heading_open"
    )
      continue;
    const children = token.children;
    // Emphasis delimiters are invisible and cannot create a word boundary.
    const visible = children.map(visibleText);
    let left = "";
    let inLink = false;
    token.children = children.flatMap((child, i) => {
      if (child.type === "link_open") inLink = true;
      if (child.type === "link_close") inLink = false;
      let parts = [child];
      if (child.type === "text" && !inLink) {
        let next = i + 1;
        while (next < visible.length && !visible[next]) next++;
        parts = markText(child, scan, left, visible[next]);
      }
      if (visible[i]) left = visible[i]!;
      return parts;
    });
  }
});

const fields = new Map([
  ["theory", "markdown"],
  ["callout", "markdown"],
  ["code", "explanation"],
  ["comparison", "explanation"],
  ["link", "note"],
  ["video", "note"],
  ["diagram", "caption"],
]);

/** One pass in Lesson order. Only fields containing a first occurrence need special rendering. */
export function lessonTermOccurrences(blocks: readonly unknown[], terms: LessonTerms) {
  const byBlock = new Map<string, Token[]>();
  const seen = new Set<string>();
  if (terms.length) {
    const termScan = { patterns: termPatterns(terms), seen };
    for (const block of blocks) {
      if (!block || typeof block !== "object") continue;
      const row = block as Record<string, unknown>;
      const field = typeof row.type === "string" && fields.get(row.type);
      if (!field || typeof row.id !== "string") continue;
      const source = row[field];
      if (typeof source !== "string") continue;
      const before = seen.size;
      const tokens =
        field === "caption"
          ? markText(textToken(source), termScan, "", "", true)
          : parser.parse(source, { termScan });
      if (seen.size > before) byBlock.set(row.id, tokens);
      if (seen.size === terms.length) break;
    }
  }
  return { byBlock, seen };
}
