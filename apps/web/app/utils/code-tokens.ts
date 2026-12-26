import { createCssVariablesTheme, createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

// Token colours are CSS variables, so highlighted code follows the active theme without a rerun.
const theme = createCssVariablesTheme({ name: "startodel", fontStyle: true });
theme.tokenColors!.push(
  {
    scope: ["keyword.operator", "storage.type.function.arrow"],
    settings: { foreground: "var(--shiki-token-constant)" },
  },
  {
    scope: ["variable.other.object", "variable.language", "support.class", "support.variable"],
    settings: { foreground: "var(--shiki-token-keyword)" },
  },
);
const grammars = {
  javascript: () => import("shiki/langs/javascript.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  vue: () => import("shiki/langs/vue.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  bash: () => import("shiki/langs/bash.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
} as const;
const aliases: Record<string, keyof typeof grammars> = {
  js: "javascript",
  mjs: "javascript",
  ts: "typescript",
  py: "python",
  golang: "go",
  rs: "rust",
  yml: "yaml",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
};
let highlighter: ReturnType<typeof createHighlighterCore> | undefined;

export function codeLanguage(language: string) {
  const name = language.trim().toLowerCase();
  if (Object.hasOwn(grammars, name)) return name as keyof typeof grammars;
  return Object.hasOwn(aliases, name) ? aliases[name] : undefined;
}

export interface CodeToken {
  content: string;
  color?: string;
  italic: boolean;
}

/** Split code into lines of coloured text tokens. Unknown languages come back as plain text. */
export async function codeTokens(code: string, language: string): Promise<CodeToken[][]> {
  highlighter ??= createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    themes: [theme],
    langs: [],
  });
  const engine = await highlighter;
  const lang = codeLanguage(language);
  if (lang && !engine.getLoadedLanguages().includes(lang))
    await engine.loadLanguage(grammars[lang]());
  return engine
    .codeToTokens(code, { lang: lang ?? "text", theme: "startodel" })
    .tokens.map((line) =>
      line.map((t) => ({ content: t.content, color: t.color, italic: t.fontStyle === 1 })),
    );
}

/** Inline spans for a wrapping pre. Keep the literal source if tokenization changed any text. */
export async function inlineCodeTokens(
  code: string,
  language: string,
  range?: { source: string; offset: number },
) {
  if (!codeLanguage(language)) return;
  const source = range?.source ?? code;
  const lines = await codeTokens(source, language);
  const tokens = lines.flatMap((line, i) =>
    i ? [{ content: "\n", italic: false }, ...line] : line,
  );
  if (tokens.map((token) => token.content).join("") !== source) return;
  if (!range) return tokens;

  const end = range.offset + code.length;
  if (source.slice(range.offset, end) !== code) return;
  let cursor = 0;
  return tokens.flatMap((token) => {
    const start = cursor;
    cursor += token.content.length;
    if (cursor <= range.offset || start >= end) return [];
    return {
      ...token,
      content: token.content.slice(Math.max(0, range.offset - start), end - start),
    };
  });
}
