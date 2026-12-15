import { exerciseMarkdown, fenced } from "../../shared/exercise";
import {
  type Block,
  type CodeNote,
  type LessonTerm,
  hasCodeNotes,
  publicExercise,
  withoutExpectedOutput,
} from "@startodel/core";

export const fieldGroups = ["solutions", "starterCode", "code", "links"] as const;
type FieldGroup = (typeof fieldGroups)[number];

function projectBlock(block: Block, exclude: readonly FieldGroup[], owner: boolean) {
  switch (block.type) {
    case "code":
      return exclude.includes("code")
        ? {
            ...block,
            code: undefined,
            files: hasCodeNotes(block)
              ? block.files?.map(({ path, notes }) => ({ path, notes, code: undefined }))
              : undefined,
          }
        : block;
    case "comparison":
      return exclude.includes("code") && block.language !== "text"
        ? { ...block, before: undefined, after: undefined }
        : block;
    case "diagram":
      return exclude.includes("code") ? { ...block, source: undefined } : block;
    case "link":
    case "video":
      return exclude.includes("links") ? { ...block, url: undefined } : block;
    case "exercise":
      if ("statement" in block) {
        if (
          owner &&
          !exclude.includes("solutions") &&
          !exclude.includes("code") &&
          !exclude.includes("starterCode")
        )
          return block;
        return publicExercise(block, exclude);
      }
      return {
        ...block,
        kind: block.kind ?? "write",
        solution: exclude.includes("solutions") ? undefined : block.solution,
        starterCode: exclude.includes("starterCode") ? undefined : block.starterCode,
      };
    case "quiz":
      return {
        ...block,
        questions: block.questions.map((question) => ({
          ...question,
          ...(exclude.includes("code") && {
            code: undefined,
            variants: question.variants?.map((v) => ({ ...v, code: undefined })),
          }),
          ...(exclude.includes("solutions") && {
            correctIndex: undefined,
            explanation: undefined,
            options: question.options.map(({ text }) => ({ text, feedback: undefined })),
          }),
        })),
      };
    default:
      return block;
  }
}

function noteMarkdown(notes: CodeNote[] = []) {
  return notes.map((note) => {
    const anchor = "line" in note ? `Line ${note.line}` : `Lines ${note.from} to ${note.to}`;
    return `**${anchor}** ${note.text}`;
  });
}

function blockMarkdown(block: Block | ReturnType<typeof projectBlock>) {
  const name = block.type[0]!.toUpperCase() + block.type.slice(1);
  const title = block.title?.replace(/\s+/g, " ").trim();
  const parts: (string | undefined)[] = [`## ${name}${title ? " — " + title : ""} {#${block.id}}`];
  switch (block.type) {
    case "callout":
      parts.push(`**${block.variant}**`, block.markdown);
      break;
    case "theory":
      parts.push(block.markdown);
      break;
    case "code": {
      if (block.prediction) parts.push(`**Prediction** ${block.prediction}`);
      const annotated = hasCodeNotes(block);
      if (annotated) parts.push(block.explanation);
      for (const file of block.files ?? [])
        parts.push(
          file.path + (file.path === block.entry ? " (entry)" : ""),
          fenced(file.code, block.language),
          ...noteMarkdown(file.notes),
        );
      parts.push(fenced(block.code, block.language), ...noteMarkdown(block.notes));
      if (!annotated) parts.push(block.explanation);
      break;
    }
    case "diagram":
      parts.push(fenced(block.source, "mermaid"), block.caption);
      break;
    case "comparison": {
      const [left, right] = block.labels === "bad-good" ? ["Bad", "Good"] : ["Before", "After"];
      for (const [label, value] of [
        [left, block.before],
        [right, block.after],
      ] as const) {
        if (value !== undefined)
          parts.push(
            `**${label}**`,
            block.language === "text" ? value : fenced(value, block.language),
          );
      }
      parts.push(block.explanation);
      break;
    }
    case "link":
    case "video":
      parts.push(block.url, block.note);
      break;
    case "quiz":
      for (const [i, question] of block.questions.entries()) {
        const indent = " ".repeat(String(i + 1).length + 2);
        const lines = [`${i + 1}. ${question.prompt.replaceAll("\n", "\n" + indent)}`];
        if (question.code) {
          const snippet = fenced(question.code.source, question.code.language);
          lines.push("", indent + snippet.replaceAll("\n", "\n" + indent), "");
        }
        for (const [j, option] of question.options.entries()) {
          const answer =
            question.correctIndex === undefined
              ? ""
              : j === question.correctIndex
                ? "[x] "
                : "[ ] ";
          lines.push(`${indent}- ${answer}${option.text.replaceAll("\n", "\n" + indent + "  ")}`);
          if (option.feedback) lines.push(indent + "  " + option.feedback);
        }
        if (question.explanation)
          lines.push("", indent + question.explanation.replaceAll("\n", "\n" + indent));
        for (const [j, v] of (question.variants ?? []).entries()) {
          lines.push("", indent + `Variant ${j + 1}` + (v.prompt ? " — " + v.prompt : ""));
          if (v.code)
            lines.push(
              "",
              indent + fenced(v.code.source, v.code.language).replaceAll("\n", "\n" + indent),
            );
        }
        parts.push(lines.join("\n"));
      }
      break;
    case "exercise":
      if ("statement" in block) {
        parts.push(exerciseMarkdown(block));
        break;
      }
      parts.push(`**Kind**: ${block.kind}`);
      if (block.requiredForPracticeCompletion) parts.push("**Required for practice completion**");
      parts.push(block.prompt);
      if (block.starterCode !== undefined)
        parts.push("**Starter code**", fenced(block.starterCode, block.language));
      if (block.hints?.length) parts.push("**Hints**", ...block.hints);
      if (block.solution) parts.push("**Solution**", block.solution);
      break;
  }
  return parts.filter(Boolean).join("\n\n");
}

type AuditStamp = { hash: string; audit: string };

export function projectLessonContent(
  lesson: {
    title: string;
    summary: string | null;
    terms: (LessonTerm & Partial<AuditStamp>)[];
  },
  blocks: Block[],
  options: { format?: "json" | "markdown"; exclude?: FieldGroup[]; owner?: boolean },
  audits?: Map<string, AuditStamp>,
  summaryAudit?: AuditStamp,
  flowAudit?: AuditStamp,
) {
  const { exclude = [] } = options;
  const projected = blocks.map((block) =>
    projectBlock(
      exclude.includes("solutions") ? withoutExpectedOutput(block) : block,
      exclude,
      !!options.owner,
    ),
  );
  if (options.format === "markdown") {
    const heading = "# " + lesson.title.replace(/\s+/g, " ").trim();
    return {
      markdown: [
        heading,
        lesson.summary,
        summaryAudit && `Lesson summary hash: ${summaryAudit.hash} · ${summaryAudit.audit}`,
        flowAudit && `Lesson flow hash: ${flowAudit.hash} · ${flowAudit.audit}`,
        ...projected.map((block) => {
          const content = blockMarkdown(block);
          const audit = audits?.get(block.id);
          return audit ? content + "\n\nBlock Hash: " + audit.hash + " · " + audit.audit : content;
        }),
        ...(lesson.terms.length
          ? [
              "## Terms",
              ...lesson.terms.map(
                ({ id, term, aliases, definition, hash, audit }) =>
                  `- ${term}${aliases?.length ? " (" + aliases.join(", ") + ")" : ""} — ${definition}` +
                  (hash ? ` (Term ${id}, Subject Hash: ${hash} · ${audit})` : ""),
              ),
            ]
          : []),
      ]
        .filter(Boolean)
        .join("\n\n"),
    };
  }
  return {
    blocks: projected.map((block) => ({ ...block, ...audits?.get(block.id) })),
    terms: lesson.terms,
  };
}
