import {
  publicQuizQuestion,
  type PublicQuizQuestion,
  type QuizResponse,
  type QuizConfidence,
} from "@startodel/core";
import type { QuizDraft } from "../ui-types/quiz";
type PracticeQuestion = PublicQuizQuestion & {
  lessonId: string;
  blockId: string;
  index: number;
  optionOrder: number[];
};
type QuizFeedback = { correctIndex: number; explanation?: string };
type BlockResult = {
  lessonId: string;
  blockId: string;
  perQuestion: (boolean | null)[];
  questionResults: { confidence?: QuizConfidence }[];
  feedback?: QuizFeedback[];
};

/** Restore each Quiz's original order before it is graded. */
export function practiceSubmissions(questions: PracticeQuestion[], answers: QuizDraft[]) {
  const blocks = new Map<string, { lessonId: string; blockId: string; answers: QuizResponse[] }>();
  for (const [i, q] of questions.entries()) {
    const key = q.lessonId + "/" + q.blockId;
    const block = blocks.get(key) ?? { lessonId: q.lessonId, blockId: q.blockId, answers: [] };
    const answer = answers[i];
    if (answer?.unknown) block.answers[q.index] = { unknown: true };
    else if (answer?.choice !== undefined)
      block.answers[q.index] = { ...answer, choice: q.optionOrder[answer.choice]! };
    else throw new RangeError("Expected an answer to every Practice Quiz question");
    blocks.set(key, block);
  }
  return [...blocks.values()];
}

/** Keep transport metadata out of UiQuiz. Only a successful submission supplies outcomes. */
export function practiceQuizProps(questions: PracticeQuestion[], results?: BlockResult[]) {
  const visible = questions.map((q) =>
    publicQuizQuestion({ ...q, options: q.optionOrder.map((index) => q.options[index]!) }),
  );
  if (!results) return { questions: visible, result: undefined };
  const blocks = new Map(results.map((block) => [block.lessonId + "/" + block.blockId, block]));
  const ordered = questions.map((q) => ({
    block: blocks.get(q.lessonId + "/" + q.blockId)!,
    index: q.index,
    optionOrder: q.optionOrder,
  }));
  const perQuestion = ordered.map(({ block, index }) => {
    const outcome = block.perQuestion[index];
    if (outcome === undefined) throw new RangeError("Missing Practice Quiz result");
    return outcome;
  });
  const questionResults = ordered.map(({ block, index }) => block.questionResults[index]!);
  const feedback = ordered.map(({ block, index, optionOrder }) => {
    const item = block.feedback?.[index];
    return item && { ...item, correctIndex: optionOrder.indexOf(item.correctIndex) };
  });
  const complete = feedback.filter((item): item is QuizFeedback => item !== undefined);
  return {
    questions: visible,
    result: {
      perQuestion,
      questionResults,
      ...(complete.length === questions.length ? { feedback: complete } : {}),
    },
  };
}
