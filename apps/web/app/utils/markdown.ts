import { h, type VNodeArrayChildren } from "vue";
import { lessonMarkdownParser } from "@startodel/core";
import MarkdownIt, { type Token } from "markdown-it";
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

/** Lift the first fence out of the rendered prompt, keeping reference links and later examples intact. */
export function renderExercisePrompt(
  source: string,
  imageLabel: string,
  { starterCode, language }: { starterCode?: string; language?: string } = {},
) {
  const env = { imageLabel };
  const tokens = md.parse(source, env);
  const index = tokens.findIndex((token) => token.type === "fence");
  const fence = tokens[index];
  const liftFence = !!fence && starterCode === undefined;
  if (liftFence) tokens.splice(index, 1);
  // A nested fence belongs to a list or quote. Finish rendering that container before the editor.
  let split = liftFence ? index : tokens.length;
  while (split < tokens.length && (tokens[split]!.level > 0 || tokens[split]!.nesting === -1))
    split++;
  const code = starterCode ?? fence?.content.replace(/\n$/, "") ?? "";
  const info = (language ?? fence?.info)?.trim().split(/\s+/)[0]?.toLowerCase();
  return {
    before: md.renderer.render(tokens.slice(0, split), md.options, env),
    after: md.renderer.render(tokens.slice(split), md.options, env),
    code,
    language: exerciseLanguage(info, language === undefined ? code : ""),
  };
}

function exerciseLanguage(info: string | undefined, code: string) {
  const jsx = /<>|<\/[\w.:-]+>|<[\w.:-]+\b[^<>]*\/>/.test(code);
  switch (info) {
    case undefined:
    case "":
    case "node":
    case "nodejs":
    case "node.js":
    case "js":
    case "javascript":
      return jsx ? "jsx" : "javascript";
    case "ts":
    case "typescript":
      return jsx ? "tsx" : "typescript";
    case "py":
      return "python";
    case "mjs":
    case "cjs":
    case "mts":
    case "cts":
    case "jsx":
    case "tsx":
    case "html":
    case "css":
    case "python":
    case "sql":
    case "json":
      return info;
    default:
      return "text";
  }
}

// Route complete fences through the same text-token highlighter as Exercise files.
export function hintParts(source: string) {
  const lines = source.split(/\r?\n/);
  const parts: ({ markdown: string } | { code: string; language: string })[] = [];
  let start = 0;
  for (const token of md.parse(source, {})) {
    if (token.type !== "fence" || token.level || !token.map) continue;
    const [from, to] = token.map;
    if (start < from) parts.push({ markdown: lines.slice(start, from).join("\n") });
    parts.push({
      code: token.content.replace(/\n$/, ""),
      language: token.info.trim().split(/\s+/)[0] || "text",
    });
    start = to;
  }
  if (start < lines.length) parts.push({ markdown: lines.slice(start).join("\n") });
  return parts;
}
