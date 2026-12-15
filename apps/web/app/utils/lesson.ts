import { lessonEffort, type CodeBlockMode, type PublicBlock } from "@startodel/core";
import type { LinkTarget } from "../ui-types/nav";
import { markdownOutlinePhrase } from "./markdown";

/** Estimated study time of a Lesson. The public Track API reports the same estimate. */
export function lessonMinutes(blocks: PublicBlock[]) {
  return lessonEffort(blocks).minutes;
}

function shortPhrase(text: string) {
  const chars = Array.from(text.trim());
  if (chars.length <= 52) return chars.join("");
  const start = chars.slice(0, 51).join("");
  return (start.replace(/\s+\S*$/u, "") || start) + "…";
}

export function effectiveCodeMode(block: { mode?: CodeBlockMode; prediction?: string }) {
  return block.mode ?? (block.prediction ? "predict-output" : "edit-code");
}

export function blockOutlineTitle(
  block: PublicBlock,
  t: (key: string, values?: Record<string, string | number>) => string,
) {
  if (block.type === "quiz") return t("lesson.quizOutline", { count: block.questions.length });
  let title = block.title?.trim();
  if (!title) {
    switch (block.type) {
      case "theory":
      case "callout":
        title = shortPhrase(markdownOutlinePhrase(block.markdown));
        break;
      case "exercise":
        title = shortPhrase(
          markdownOutlinePhrase("statement" in block ? block.statement.goal : block.prompt),
        );
        break;
      case "comparison":
        title = shortPhrase(markdownOutlinePhrase(block.explanation ?? ""));
        break;
      case "code":
        title = shortPhrase(
          (effectiveCodeMode(block) === "predict-output" && block.prediction) ||
            markdownOutlinePhrase(block.explanation ?? "") ||
            block.entry ||
            block.code?.trim().split("\n", 1)[0] ||
            "",
        );
        break;
    }
  }
  if (!title) return t(`block.${block.type}`);
  return block.type === "exercise" ? t("lesson.exerciseOutline", { title }) : title;
}

type LessonCrumb = { label: string; to: LinkTarget };

export function lessonCrumbs(topic: LessonCrumb, track?: LessonCrumb) {
  return track ? [track, topic] : [topic];
}
