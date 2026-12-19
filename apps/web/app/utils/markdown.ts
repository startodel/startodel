import { h, type VNodeArrayChildren } from "vue";
import { lessonMarkdownParser } from "@startodel/core";
import MarkdownIt, { type Env, type Token } from "markdown-it";
import { httpUrl } from "./links";
// Parse emphasis and backticks only. Author text is always a Vue text child.
const inline = new MarkdownIt("zero").enable(["backticks", "emphasis"]);
export function inlineTextNodes(source: string) {
  const root: VNodeArrayChildren = [];
  const groups = [root];
  for (const token of inline.parseInline(source, {})[0]?.children ?? []) {
    const children = groups.at(-1)!;
    if (token.type === "code_inline") {
      const { markup, content } = token;
      children.push(markup === "`" ? h("code", content) : markup + content + markup);
    } else if (token.markup === "__") children.push(token.markup);
    else if (token.nesting === 1) groups.push([]);
    else if (token.nesting === -1) {
      groups.pop();
      groups.at(-1)!.push(h(token.type === "strong_close" ? "strong" : "em", children));
    } else children.push(token.content);
  }
  return root;
}

const md = lessonMarkdownParser();
md.renderer.rules.link_open = (tokens, i, options, _env, renderer) => {
  tokens[i]!.attrSet("rel", "noopener noreferrer");
  tokens[i]!.attrSet("target", "_blank");
  return renderer.renderToken(tokens, i, options);
};
export const renderMarkdown = (source: string, imageLabel: string) =>
  md.render(source, { imageLabel });
export interface TermProse {
  tokens: Token[];
  prefix: string;
}

export function renderTermProse(
  tokens: Token[],
  imageLabel: string,
  prefix: string,
  termLabel: (word: string) => string,
) {
  return md.renderer.render(tokens, md.options, { imageLabel, prefix, termLabel });
}
md.renderer.rules.lesson_term = (tokens, i, _options, env) => {
  const token = tokens[i]!;
  const escape = md.utils.escapeHtml;
  const id = String(token.attrGet("data-term-id"));
  const { prefix, termLabel } = env as { prefix: string; termLabel: (word: string) => string };
  return `<a href="#${escape(prefix + id)}" data-term-id="${escape(id)}" role="button" aria-haspopup="dialog" aria-expanded="false" aria-label="${escape(termLabel(token.content))}">${escape(token.content)}</a>`;
};
md.renderer.rules.image = (tokens, i, options, env, renderer) => {
  const token = tokens[i]!;
  const label =
    md.utils.escapeHtml(typeof env?.imageLabel === "string" ? env.imageLabel : "") +
    " " +
    md.utils.escapeHtml(renderer.renderInlineAsText(token.children ?? [], options, env));
  const href = httpUrl(String(token.attrGet("src") ?? ""));
  return href
    ? `<a href="${md.utils.escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`
    : label;
};

/** Use visible inline text so links, emphasis and fenced examples do not become outline headings. */
export function markdownOutlinePhrase(source: string) {
  const tokens = md.parse(source, {});
  let opening = "";
  for (const [index, token] of tokens.entries()) {
    if (token.type !== "inline") continue;
    const text = md.renderer.renderInlineAsText(token.children ?? [], md.options, {}).trim();
    if (text && tokens[index - 1]?.type === "heading_open") return text;
    if (!opening) opening = text.split(/\n|(?<=[.!?])\s/u, 1)[0] ?? "";
  }
  return opening;
}

// Only top-level fences leave Markdown; lists and blockquotes retain their structure.
export function fencedParts(source: string) {
  const lines = source.split(/\r\n?|\n/);
  const parts: ({ markdown: string } | { code: string; language: string })[] = [];
  const tokens: Token[] = [];
  const env: Env = {};
  md.block.parse(lines.join("\n"), md, env, tokens);
  const fences = tokens.filter((token) => token.type === "fence" && !token.level && token.map);
  if (!fences.length) return source.trim() ? [{ markdown: source }] : parts;
  // UiProse parses each chunk on its own. Forward Markdown-it’s resolved definitions,
  // not their source lines: they may have been nested in a list or blockquote.
  const literal = (value: string) =>
    md.utils.escapeHtml(value).replaceAll("\\", "&#92;").replaceAll("\n", "&#10;");
  const definitions = Object.entries(env.references ?? {})
    .map(([label, ref]) => `[${label}]: <${literal(ref.href)}> "${literal(ref.title)}"`)
    .join("\n");
  const prose = (from: number, to: number) => {
    const markdown = lines.slice(from, to).join("\n");
    if (!markdown.trim()) return;
    if (definitions && !tokens.some((t) => !t.hidden && t.map && t.map[0] >= from && t.map[0] < to))
      return;
    parts.push({ markdown: definitions ? definitions + "\n\n" + markdown : markdown });
  };
  let start = 0;
  for (const token of fences) {
    const [from, to] = token.map!;
    prose(start, from);
    parts.push({
      code: token.content.replace(/\n$/, ""),
      language: token.info.trim().split(/\s+/)[0] || "text",
    });
    start = to;
  }
  prose(start, lines.length);
  return parts;
}
