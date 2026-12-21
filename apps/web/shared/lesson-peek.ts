import type { PublicBlock } from "@startodel/core";

const paragraphs = 2;
const enough = 30;
const words = (text: string) => text.split(/\s+/u).filter(Boolean).length;

/**
 * A short excerpt that shows how a Lesson works: how it opens and one question of its Quiz.
 * A Lesson without a Quiz shows its first code example. The excerpt holds no more than the
 * public Lesson already does.
 */
export function lessonPeek(blocks: readonly PublicBlock[]): PublicBlock[] {
  const peek: PublicBlock[] = [];
  const theory = blocks.find((block) => block.type === "theory");
  if (theory?.type === "theory") {
    // One paragraph is enough when it already says something. A short one takes the next too.
    const opening: string[] = [];
    for (const paragraph of theory.markdown
      .trim()
      .split(/\n{2,}/)
      .slice(0, paragraphs)) {
      opening.push(paragraph);
      if (words(opening.join(" ")) >= enough) break;
    }
    peek.push({ ...theory, markdown: opening.join("\n\n") });
  }
  const quiz = blocks.find((block) => block.type === "quiz" && block.questions.length);
  if (quiz?.type === "quiz") peek.push({ ...quiz, questions: quiz.questions.slice(0, 1) });
  else {
    const code = blocks.find((block) => block.type === "code");
    if (code) peek.push(code);
  }
  return peek;
}
