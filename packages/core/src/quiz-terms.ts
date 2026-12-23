import { highlightTree, tagHighlighter, tags } from "@lezer/highlight";
import { parser } from "@lezer/javascript";
import { javascriptDialect } from "./code-language.ts";
import { normalizedTerm, type LessonTerms } from "./content.ts";
import { visitBlockFields } from "./lesson-limits.ts";
import { lessonMarkdownText, lessonTermOccurrences } from "./lesson-terms.ts";
import { quizInlineTokens, quizTextFields } from "./quiz-text.ts";

const MAX_REPORTED_TERMS = 5;
const vocabularyToken = /[\p{L}\p{M}\p{N}_]+(?:\.[\p{L}\p{M}\p{N}_]+)*/gu;
const routePath = /(?<![\p{L}\p{N}_])\/[\p{L}\p{M}\p{N}_~.%:/?&=+#-]+/gu;
const fileName =
  /^(?:[\p{L}\p{M}\p{N}_-]+\.)+(?:js|mjs|cjs|jsx|ts|mts|cts|tsx|json|html|css|md|txt)$/iu;
const identifierShape = /[._\p{N}]|\p{Ll}\p{Lu}|\p{Lu}{2}\p{Ll}|^\p{Lu}{2,}$/u;

function termKey(word: string) {
  const lower = normalizedTerm(word);
  return /^\p{Script=Latin}+s$/u.test(lower) ? lower.slice(0, -1) : lower;
}

function addWords(words: Set<string>, text: string) {
  for (const [word] of text.normalize("NFC").matchAll(vocabularyToken)) {
    words.add(termKey(word));
    if (word.includes(".")) for (const part of word.split(".")) words.add(termKey(part));
  }
}

function* distinctiveWordsIn(text: string, inlineCode: boolean) {
  const content = text.normalize("NFC");
  for (const match of content.matchAll(vocabularyToken)) {
    const word = match[0];
    const next = content[match.index + word.length];
    if (!inlineCode && next === "." && /^(?:\p{Ll}\.)+\p{Ll}$/u.test(word)) continue;
    if (/\p{L}/u.test(word) && (inlineCode || identifierShape.test(word) || next === "("))
      yield word;
  }
}

const codeRoles = tagHighlighter([
  { tag: [tags.definition(tags.variableName), tags.definition(tags.className)], class: "binding" },
  { tag: tags.definition(tags.propertyName), class: "field" },
  { tag: tags.propertyName, class: "member" },
  { tag: [tags.variableName, tags.className], class: "reference" },
  { tag: tags.keyword, class: "keyword" },
  { tag: [tags.string, tags.escape], class: "literal" },
]);

type CodeSpan = { from: number; to: number; role: string };

const parsers = new Map([
  ["", parser],
  ["ts", parser.configure({ dialect: "ts" })],
  ["jsx", parser.configure({ dialect: "jsx" })],
  ["ts jsx", parser.configure({ dialect: "ts jsx" })],
]);

export function exampleParser(language: unknown) {
  const dialect = javascriptDialect(language);
  return dialect === undefined ? undefined : parsers.get(dialect);
}

// Backticks alone are not a language signal. Inline declarations and arrow
// functions can introduce their own bindings even without a separate snippet.
// Require a code cue beyond an ambiguous phrase ("let go") or relation ("A => B").
const inlineScript =
  /^(?:(?:export|async)\s+)*(?:(?:const|let|var)\s+(?:[\w$]+\s*[:=;]|[[{])|function\s*\*?\s*[\w$]*\s*\(|class\s+[\w$]+\s*\{|(?:[\w$]+|\([^)]*\))\s*=>\s*(?:\{|[\w$.]+\s*\())/;
const shellCommand = /^(?:node|python3?)\s+\S+\.(?:[cm]?[jt]s|py)(?:\s|$)/;

function parseQuizCode(source: string, languageParser: typeof parser) {
  const tree = languageParser.parse(source);
  const cursor = tree.cursor();
  do {
    if (cursor.type.isError) return;
  } while (cursor.next());
  return tree;
}

// An inline call with a quoted argument can introduce data without a separate
// snippet. Keep checking the call itself, including its dotted API spelling.
const literalCall = /^[\w$]+(?:\.[\w$]+)*\(\s*["']/;
const quotedValue = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')$/;

function parseWording(
  tokens: ReturnType<typeof quizInlineTokens>,
  context?: typeof parser,
  quiz?: { promptBindings?: ReadonlySet<string> },
) {
  const bindings = new Set(quiz?.promptBindings);
  const parts: { text: string; code?: CodeSpan[] }[] = [];
  let prose = "";
  for (const token of tokens) {
    if (token.type === "text") prose += token.content;
    else if (token.type.endsWith("break")) prose += " ";
    else if (token.type === "code_inline") {
      parts.push({ text: prose });
      prose = "";
      const source = token.content.trim();
      if (source.startsWith("/") && !source.replace(routePath, "")) continue;
      if (fileName.test(source) || shellCommand.test(source)) continue;
      const inline =
        inlineScript.test(source) || (quiz && (bindings.size > 0 || literalCall.test(source)));
      const languageParser = context ?? (inline ? exampleParser("ts") : undefined);
      const tree = languageParser && parseQuizCode(source, languageParser);
      if (!tree) {
        // A displayed program can offer output as an option. Else a failed
        // parse must not erase a phrase, quoted label or mathematical notation.
        if (!context) parts.push({ text: source, code: [] });
        continue;
      }
      const code: CodeSpan[] = [];
      highlightTree(tree, codeRoles, (from, to, role) => {
        if (role === "keyword" && from === 0 && to === source.length) return;
        if (role === "binding") bindings.add(source.slice(from, to));
        if (role === "member") {
          if (!quiz || !bindings.size) return;
          const member = tree.resolveInner(from, 1).parent;
          if (member?.name !== "MemberExpression" || !bindings.has(source.slice(member.from, to)))
            return;
        }
        if (role === "field") {
          // Only a field declared on this local object, never the same name on another API.
          const field = tree.resolveInner(from, 1);
          const object = field.parent?.parent;
          const name = object?.prevSibling?.prevSibling;
          if (
            !quiz ||
            field.nextSibling?.name !== ":" ||
            object?.name !== "ObjectExpression" ||
            name?.name !== "VariableDefinition"
          )
            return;
          bindings.add(source.slice(name.from, name.to) + "." + source.slice(from, to));
        }
        code.push({ from, to, role });
      });
      parts.push({ text: source, code });
    }
  }
  parts.push({ text: prose });
  return { bindings, parts };
}

function* distinctiveWords({ parts, bindings }: ReturnType<typeof parseWording>) {
  for (const { text, code } of parts) {
    if (!code?.length) {
      const prose = code ? text : text.replace(routePath, " ");
      for (const word of distinctiveWordsIn(prose, !!code)) if (!bindings.has(word)) yield word;
      continue;
    }
    // Preserve punctuation between external names so dotted APIs keep their spelling.
    let visible = "";
    let end = 0;
    for (const { from, to, role } of code) {
      if (role === "reference" && !bindings.has(text.slice(from, to))) continue;
      visible += text.slice(end, from) + " ";
      end = to;
    }
    yield* distinctiveWordsIn(visible + text.slice(end), true);
  }
}

/** First distinctive spelling of each new word, using the same rules as Quiz wording. */
export function newTeachingTerms(
  paragraphs: ReturnType<typeof quizInlineTokens>[],
  taught: ReadonlySet<string>,
  declarations: ReadonlySet<string>,
  language?: unknown,
) {
  const words = new Map<string, string>();
  for (const paragraph of paragraphs)
    for (const word of distinctiveWords(parseWording(paragraph, exampleParser(language)))) {
      const key = termKey(word);
      if (
        !fileName.test(word) &&
        !declarations.has(word.split(".")[0]!) &&
        !taught.has(key) &&
        !words.has(key)
      )
        words.set(key, word);
    }
  return [...words.values()];
}

function snippetWords(code: unknown) {
  const words = new Set<string>();
  const snippet = code && typeof code === "object" ? code : {};
  if (!("source" in snippet) || typeof snippet.source !== "string" || !snippet.source.trim())
    return { words, parser: undefined };
  addWords(words, snippet.source);
  return { words, parser: "language" in snippet ? exampleParser(snippet.language) : undefined };
}

function questionSnippets(question: Record<string, unknown>) {
  const original = snippetWords(question.code);
  const variants = (Array.isArray(question.variants) ? question.variants : []).map((variant) => ({
    inheritsPrompt: typeof variant?.prompt !== "string",
    snippet: variant?.code ? snippetWords(variant.code) : original,
  }));
  return { original, variants };
}

type Question = Record<string, unknown>;
export type UntaughtQuizTerm = { term: string; optionIndex?: number; variantIndex?: number };

/** Teaching words carry over to other Lessons. Question snippets stay within this Lesson. */
export function collectLessonVocabulary(blocks: readonly unknown[], terms: LessonTerms) {
  const quizVocabulary = new Set<string>();
  const byBlock = blocks.map(() => new Set<string>());
  const termsById = new Map(terms.map((term) => [term.id, term]));
  const { seen } = lessonTermOccurrences(blocks, terms, (index, id) => {
    const { term, aliases } = termsById.get(id)!;
    for (const spelling of [term, ...(aliases ?? [])]) addWords(byBlock[index]!, spelling);
  });
  const snippets = new Map<Question, ReturnType<typeof questionSnippets>>();
  // null marks words shared by snippets on different questions.
  const snippetQuestion = new Map<string, Question | null>();
  for (const [index, block] of blocks.entries()) {
    const taught = byBlock[index]!;
    if (!block || typeof block !== "object" || !("type" in block)) continue;
    if (block.type === "quiz") {
      if ("title" in block && typeof block.title === "string") addWords(taught, block.title);
      if (!("questions" in block) || !Array.isArray(block.questions)) continue;
      for (const question of block.questions) {
        if (!question || typeof question !== "object") continue;
        const entry = questionSnippets(question);
        snippets.set(question, entry);
        for (const { words } of new Set([entry.original, ...entry.variants.map((v) => v.snippet)]))
          for (const word of words)
            snippetQuestion.set(
              word,
              snippetQuestion.has(word) && snippetQuestion.get(word) !== question ? null : question,
            );
      }
    } else {
      visitBlockFields(block, (path, value) => {
        if (
          ["markdown", "explanation", "note", "prompt", "solution"].includes(path) ||
          path.includes("notes[") ||
          path.startsWith("hints[")
        )
          for (const text of lessonMarkdownText(value))
            addWords(path === "solution" ? quizVocabulary : taught, text);
        else if (path === "source" && block.type === "diagram") {
          // Diagram labels can be bare node names. Skip comments and the diagram header.
          addWords(
            taught,
            value
              .replace(/^\s*%%[^\n]*$/gm, "")
              .trimStart()
              .replace(/^[^;\n]*[;\n]?/, ""),
          );
        } else addWords(taught, value);
      });
    }
  }
  for (const words of byBlock) for (const word of words) quizVocabulary.add(word);
  for (const { term, aliases, definition } of terms)
    for (const text of [term, ...(aliases ?? []), definition]) addWords(quizVocabulary, text);

  return {
    taught: quizVocabulary,
    snippets,
    snippetQuestion,
    byBlock,
    seenTerms: seen,
  };
}

export function quizTermWarning(
  { taught, snippets, snippetQuestion }: ReturnType<typeof collectLessonVocabulary>,
  question: Question,
  questionIndex: number,
) {
  const entry = snippets.get(question);
  if (!entry) return;
  const missing = new Map<string, UntaughtQuizTerm>();
  let sharedPromptBindings: Set<string> | undefined;
  let firstField: { patchPath: string; optionIndex?: number } | undefined;
  for (const { text, patchPath, optionIndex, variantIndex } of quizTextFields(
    question,
    questionIndex,
    "wording",
  )) {
    const shown =
      variantIndex !== undefined
        ? [entry.variants[variantIndex]!.snippet]
        : [
            entry.original,
            ...entry.variants
              .filter((v) => optionIndex !== undefined || v.inheritsPrompt)
              .map((v) => v.snippet),
          ];
    // Options and inherited prompts are shared. Do not let one JS Variant
    // erase vocabulary in another presentation of the same words.
    const context = shown.every((s) => s.parser === shown[0]!.parser)
      ? shown[0]!.parser
      : undefined;
    // A whole quoted output option beside a JS program is a literal. Do not
    // discard quoted terminology in ordinary prose or a mixed-language Quiz.
    const promptBindings = optionIndex === undefined ? undefined : sharedPromptBindings;
    const tokens = quizInlineTokens(text);
    if (
      optionIndex !== undefined &&
      (context || promptBindings?.size) &&
      tokens.length === 1 &&
      tokens[0]?.type === "text" &&
      quotedValue.test(text.trim())
    )
      continue;
    const wording = parseWording(tokens, context, { promptBindings });
    if (optionIndex === undefined) {
      sharedPromptBindings =
        sharedPromptBindings?.intersection(wording.bindings) ?? wording.bindings;
    }
    for (const term of distinctiveWords(wording)) {
      const key = termKey(term);
      if (
        missing.has(key) ||
        taught.has(key) ||
        (snippetQuestion.has(key) && snippetQuestion.get(key) !== question) ||
        shown.every(({ words }) => words.has(key))
      )
        continue;
      firstField ??= { patchPath, ...(optionIndex !== undefined && { optionIndex }) };
      missing.set(key, {
        term,
        ...(optionIndex !== undefined && { optionIndex }),
        ...(variantIndex !== undefined && { variantIndex }),
      });
      if (missing.size === MAX_REPORTED_TERMS) break;
    }
    if (missing.size === MAX_REPORTED_TERMS) break;
  }
  if (firstField) return { ...firstField, untaughtTerms: [...missing.values()] };
}
