import type { Token } from "markdown-it";
import { isCodeLanguage } from "./code-language.ts";
import { effectiveCodeMode } from "./code-mode.ts";
import { canonicalHash } from "./content-audit.ts";
import { displayedCode, LessonTerm, parseHttpUrl, ReadableBlock, type Block } from "./content.ts";
import type { Lesson } from "./index.ts";
import { lessonMarkdownParser } from "./lesson-terms.ts";
import {
  applyLessonTranslation,
  applyTermTranslation,
  lessonLanguageStatus,
  type LessonTextTranslation,
} from "./translation.ts";

// Like UiProse, resolve references and image labels, without copying link targets,
// hover titles, fence info strings or unused Markdown definitions into evidence.
const markdown = lessonMarkdownParser();
type Presentation = {
  structure: string[];
  imageLabel: string;
  unsupportedMarkdown: boolean;
};

// Render only visible runs. An image in UiProse is a labeled link. Its alt
// text is rendered as one plain string, even when it contains nested markup.
function inlineText(tokens: Token[], presentation: Presentation) {
  let result = "";
  let previous = "";
  let link = 0;
  let previousLabel = 0;
  for (const [index, token] of tokens.entries()) {
    let text = "";
    switch (token.type) {
      case "image": {
        const alt = markdown.renderer.renderInlineAsText(
          token.children ?? [],
          markdown.options,
          {},
        );
        text = (presentation.imageLabel + " " + alt).trimEnd();
        break;
      }
      case "code_inline":
      case "text":
        text = token.content;
        break;
      case "softbreak":
      case "hardbreak":
        text = "\n";
        break;
      case "link_open":
        link = index + 1;
        break;
      case "link_close":
        link = 0;
        break;
      case "em_open":
      case "em_close":
      case "strong_open":
      case "strong_close":
        break;
      case "s_open":
      case "s_close":
        text = "~~";
        break;
      default:
        return;
    }
    presentation.structure.push(token.type, String(text.length), text);
    if (!text) continue;
    // Delimit even empty image labels. At a link or code boundary, keep
    // neighboring words apart. Two touching labels also need a separator
    // when one is a symbol. Emphasis inside a word does not split it.
    if (token.type === "image") text = "[" + text + "]";
    const label = link || (token.type === "code_inline" ? index + 1 : 0);
    if (label !== previousLabel) {
      const touching =
        label && previousLabel
          ? /\S$/.test(previous) && /^\S/.test(text)
          : /[\p{L}\p{N}\p{M}_]$/u.test(previous) && /^[\p{L}\p{N}\p{M}_]/u.test(text);
      if (touching) result += " ";
    }
    result += text;
    previous = text;
    previousLabel = label;
  }
  return result;
}

function proseText(source: string, presentation: Presentation) {
  const lines: string[] = [];
  const lists: { next: number | null }[] = [];
  let marker = false;
  for (const token of markdown.parse(source, {})) {
    // Equal plain strings can come from different visible structures, e.g. a
    // heading and a paragraph. Keep tags and inline spans, never destinations.
    presentation.structure.push(token.type, token.tag);

    // Markdown emits one <ol start> per list. Subsequent source numbers
    // are ignored by the browser, including after a nested list closes.
    if (token.type === "ordered_list_open")
      lists.push({ next: Number(token.attrGet("start") ?? 1) });
    else if (token.type === "bullet_list_open") lists.push({ next: null });
    else if (token.type === "ordered_list_close" || token.type === "bullet_list_close") lists.pop();
    else if (token.type === "list_item_open") {
      const list = lists.at(-1)!;
      const label = list.next === null ? "•" : list.next++ + ".";
      lines.push("  ".repeat(lists.length - 1) + label);
      marker = true;
    } else if (token.type === "list_item_close") marker = false;
    else if (token.type === "inline" || token.type === "fence" || token.type === "code_block") {
      const text =
        token.type === "inline" ? inlineText(token.children ?? [], presentation) : token.content;
      if (text === undefined) return;
      if (marker) lines[lines.length - 1] += " " + text;
      else lines.push("  ".repeat(lists.length) + text);
      marker = false;
    }
  }
  return lines.join("\n");
}

// A small, positive grammar. Never send Mermaid source, even on a parse failure.
// Resolve node IDs *after* reading the drawing: a later label can replace an ID.
const reservedNode =
  /^(?:graph|flowchart|subgraph|end|style|linkStyle|class|classDef|interpolate|click|href|call)$/;
function flowchart(source: string, structure: string[]) {
  const [header, ...lines] = source
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("%%"));
  if (!header || !/^(?:graph|flowchart) (?:TD|TB|LR|RL|BT)$/.test(header) || !lines.length) return;
  const labels = new Map<string, string>();
  const nodes = new Map<string, number>();
  const edges: [string, string, string | undefined][] = [];
  for (const line of lines) {
    // Mermaid consumes the entire line as a direction statement, even
    // when it finds that phrase inside a quoted label.
    if (/direction\s+(?:LR|RL|TB|BT|TD)/.test(line)) return;
    const parts = line.split(/\s*-->\s*/);
    // mermaid-frame.html limits edges, including every link in a chain.
    // x--> and o--> are arrow syntax in Mermaid, not bare node names.
    if (
      parts.length < 2 ||
      edges.length + parts.length - 1 > 100 ||
      /(?:^|[>\s|])[xo]-->/.test(line)
    )
      return;
    let previous: string | undefined;
    for (const part of parts) {
      const match =
        /^(?:\|([\p{L}\p{N} .,!?_-]+)\|\s*)?([A-Za-z][A-Za-z0-9_]*)(?:\[("[^"]+"|[^"\]]+)\])?$/u.exec(
          part,
        );
      if (!match) return;
      const [, arrow, id, label] = match;
      if (!id || reservedNode.test(id) || (arrow && (!previous || !arrow.trim()))) return;
      if (!nodes.has(id)) nodes.set(id, nodes.size);
      if (label) {
        // Unquoted parentheses and slashes can change the node shape or fail parsing.
        if (!label.startsWith('"') && /[()/]/.test(label)) return;
        const text = label.replace(/^"|"$/g, "");
        if (
          !/^[\p{L}\p{N}\p{M} .,!?_:()/-]+$/u.test(text) ||
          !text.trim() ||
          (labels.has(id) && labels.get(id) !== text)
        )
          return;
        labels.set(id, text);
      }
      if (previous) edges.push([previous, id, arrow]);
      previous = id;
    }
  }
  // Different nodes can have the same label. Preserve topology and direction
  // for freshness without including hidden node IDs in the packet.
  structure.push(header.slice(-2));
  for (const [from, to] of edges) structure.push(nodes.get(from) + ">" + nodes.get(to));
  return edges
    .map(([from, to, label]) =>
      [labels.get(from) ?? from, label, labels.get(to) ?? to].filter(Boolean).join(" → "),
    )
    .join("\n");
}

function visibleFields(block: Block, presentation: Presentation) {
  const fields: Record<string, string> = {};
  function prose(key: string, source: string) {
    const text = proseText(source, presentation);
    if (text === undefined) presentation.unsupportedMarkdown = true;
    else fields[key] = text;
  }
  switch (block.type) {
    case "theory":
    case "callout":
      if (block.type === "callout") fields.variant = block.variant;
      prose("markdown", block.markdown);
      break;
    case "code": {
      if (block.title) fields.title = block.title;
      if (effectiveCodeMode(block) === "predict-output" && block.prediction)
        fields.prediction = block.prediction;
      else if (block.explanation) prose("explanation", block.explanation);
      fields.language = block.language;
      if (block.entry) fields.entry = block.entry;
      const code = block.files?.find((file) => file.path === block.entry)?.code ?? block.code;
      if (code === undefined) throw new RangeError("Missing Code Block preview.");
      fields.code = displayedCode(code);
      break;
    }
    case "comparison": {
      const code = isCodeLanguage(block.language);
      fields.labels = block.labels ?? (code ? "before-after" : "paired");
      if (code) fields.language = block.language;
      if (block.beforeTitle) fields.beforeTitle = block.beforeTitle;
      fields.before = code || block.labels ? displayedCode(block.before) : block.before;
      if (block.afterTitle) fields.afterTitle = block.afterTitle;
      fields.after = code || block.labels ? displayedCode(block.after) : block.after;
      if (block.explanation) prose("explanation", block.explanation);
      break;
    }
    case "diagram": {
      fields.title = block.title;
      const drawing = flowchart(block.source, presentation.structure);
      if (drawing) fields.source = drawing;
      fields.caption = block.caption;
      break;
    }
    case "link":
    case "video":
      fields.title = block.title;
      if (block.type === "link")
        fields.host = parseHttpUrl(block.url)!.hostname.replace(/^www\./, "");
      if (block.note) prose("note", block.note);
      break;
    case "board":
      // Only authored text is visible in the feed. Keep the link out of learner citations.
      fields.title = block.title;
      fields.caption = block.caption;
      presentation.structure.push(block.versionId);
      break;
    case "quiz": {
      const first = block.questions[0]!;
      fields["questions[0].prompt"] = first.prompt;
      if (first.code) {
        fields["questions[0].code.language"] = first.code.language;
        fields["questions[0].code.source"] = displayedCode(first.code.source);
      }
      break;
    }
    default:
      throw new RangeError("Unsupported Lesson Block.");
  }
  return fields;
}

// The caller limits the original and Translation to the same prefix before
// presentation. Only complete earlier Lessons supply Terms. IDs name locations,
// never content: a citation is ref + field path + offsets in the projected text.
export function projectReviewLesson(
  lesson: Omit<Lesson, "userId" | "summary">,
  language: string,
  overlay?: LessonTextTranslation,
) {
  if (lesson.language === language) overlay = undefined;
  const coverage = lessonLanguageStatus({ ...lesson, summary: null }, language, overlay);
  const shown = applyLessonTranslation(
    lesson.blocks,
    overlay?.blocks,
    coverage.status === "up_to_date",
  );
  const terms = applyTermTranslation(lesson.terms, overlay?.terms ?? {});
  const lessonId = lesson.id;
  const ref = canonicalHash({ lessonId }).slice(0, 24);
  const blockIds: Record<string, string> = {};
  const termIds: Record<string, string> = {};
  const unsupportedDiagrams: string[] = [];
  const presentation: Presentation = {
    structure: [],
    // The cold profile uses the Russian interface for Russian text and English otherwise.
    imageLabel: language === "ru" ? "Изображение:" : "Image:",
    unsupportedMarkdown: false,
  };
  const fallbacks: string[] = [];
  if (language !== lesson.language && !overlay?.title) fallbacks.push(ref + ".title");
  const reading = {
    ref,
    title: overlay?.title ?? lesson.title,
    blocks: shown.map((block, i) => {
      // ReadableBlock accepts legacy Quiz wording. Never return validation
      // errors containing saved data, or default to spreading unknown Blocks.
      if (
        !ReadableBlock.safeParse(lesson.blocks[i]).success ||
        !ReadableBlock.safeParse(block).success
      )
        throw new RangeError("Unsupported Lesson Block.");
      const ref = canonicalHash({ lessonId, blockId: block.id }).slice(0, 24);
      if (blockIds[ref]) throw new RangeError("Duplicate Lesson Block.");
      blockIds[ref] = block.id;
      presentation.structure.push(ref);
      const fields = visibleFields(block, presentation);
      if (block.type === "diagram" && !fields.source) unsupportedDiagrams.push(ref);
      for (const field of coverage.missingFields ?? [])
        if (field.blockId === block.id && Object.hasOwn(fields, field.patchPath))
          fallbacks.push(ref + "." + field.patchPath);
      return { ref, type: block.type, fields };
    }),
    terms: terms.map((item) => {
      const term = LessonTerm.safeParse(item);
      if (!term.success) throw new RangeError("Unsupported Lesson Term.");
      const { id, term: name, definition } = term.data;
      const ref = canonicalHash({ lessonId, termId: id }).slice(0, 24);
      if (termIds[ref]) throw new RangeError("Duplicate Lesson Term.");
      termIds[ref] = id;
      if (coverage.untranslatedTermIds?.includes(id)) fallbacks.push(ref);
      return { ref, term: name, definition };
    }),
  };
  return {
    reading,
    structure: canonicalHash(presentation.structure),
    unsupportedMarkdown: presentation.unsupportedMarkdown,
    source: {
      ref,
      lessonId,
      topicId: lesson.topicId,
      position: lesson.position,
      revision: lesson.revision,
      originalLanguage: lesson.language,
      translation: coverage.status,
      translationSourceRevision: overlay?.sourceRevision,
      fallbacks,
      unsupportedDiagrams,
      blockIds,
      termIds,
    },
  };
}
