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

type Scan = {
  patterns: ReturnType<typeof termPatterns>;
  seen: Set<string>;
  onFirstUse?: (id: string, spelling: string) => void;
};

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
  // Angle brackets in inline code are part of the example, including type arguments.
  if (token.type !== "code_inline") {
    for (const { start, end } of protectedRanges(content, caption)) reserved.fill(1, start, end);
  }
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
    scan.onFirstUse?.(hit.id, term.content);
    term.attrSet("data-term-id", hit.id);
    result.push(term);
    start = hit.end;
  }
  if (!result.length) return [token];
  if (start < content.length) result.push(textToken(content.slice(start)));
  if (token.type !== "code_inline") return result;
  if (content !== token.content) {
    // Match in NFC, but keep the author's code verbatim. Canonically equivalent
    // spellings have the same decomposed length, even when their source offsets differ.
    let end = 0;
    let remaining = 0;
    for (const part of result) {
      const begin = end;
      remaining += part.content.normalize("NFD").length;
      while (remaining > 0) {
        const char = String.fromCodePoint(token.content.codePointAt(end)!);
        end += char.length;
        remaining -= char.normalize("NFD").length;
      }
      part.content = token.content.slice(begin, end);
    }
  }
  return [
    new MarkdownIt.Token("code_open", "code", 1),
    ...result,
    new MarkdownIt.Token("code_close", "code", -1),
  ];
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
      if (!inLink && (child.type === "text" || child.type === "code_inline")) {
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
  ["board", "caption"],
]);

/** True when a Term name or alias occurs in text with the glossary word-boundary rules. */
export function lessonTermOccursIn(text: string, term: LessonTerms[number]) {
  const seen = new Set<string>();
  markText(textToken(text), { patterns: termPatterns([term]), seen });
  return seen.has(term.id);
}

/** One pass in Lesson order. Only fields containing a first occurrence need special rendering. */
export function lessonTermOccurrences(
  blocks: readonly unknown[],
  terms: LessonTerms,
  onFirstUse?: (index: number, id: string, spelling: string) => void,
) {
  const byBlock = new Map<string, Token[]>();
  const seen = new Set<string>();
  if (terms.length) {
    const termScan: Scan = { patterns: termPatterns(terms), seen };
    for (const [index, block] of blocks.entries()) {
      if (!block || typeof block !== "object") continue;
      const row = block as Record<string, unknown>;
      const field = typeof row.type === "string" && fields.get(row.type);
      if (!field || typeof row.id !== "string") continue;
      const source = row[field];
      if (typeof source !== "string") continue;
      if (onFirstUse) termScan.onFirstUse = (id, spelling) => onFirstUse(index, id, spelling);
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
