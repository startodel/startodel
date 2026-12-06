import {
  publicQuizQuestion,
  type PublicQuizQuestion,
  type QuizResponse,
  type QuizReasks,
  type QuestionVariant,
  type QuizConfidence,
} from "@startodel/core";
import type { QuizDraft } from "../ui-types/quiz";
export type PracticeQuestion = PublicQuizQuestion & {
  lessonId: string;
  blockId: string;
  index: number;
  optionOrder: number[];
};
type QuizFeedback = { correctIndex: number; explanation?: string };
export type BlockResult = {
  lessonId: string;
  blockId: string;
  perQuestion: (boolean | null)[];
  questionResults: { confidence?: QuizConfidence }[];
  feedback?: QuizFeedback[];
  reasks?: { questionIndex: number; correct: boolean }[];
};

export type PracticeCheck = QuizFeedback & {
  correct: boolean | null;
  variant: (QuestionVariant & { index: number }) | null;
};
export type PracticeRepeat = { index: number; variant: number | null; response: QuizResponse };

export function practiceResponse(q: PracticeQuestion, answer: QuizDraft | undefined): QuizResponse {
  if (answer?.unknown) return { unknown: true };
  if (answer?.choice !== undefined && q.optionOrder[answer.choice] !== undefined)
    return {
      choice: q.optionOrder[answer.choice]!,
      ...(answer.confidence && { confidence: answer.confidence }),
    };
  throw new RangeError("Expected an answer to every Practice Quiz question");
}

/** Restore each Quiz's original order before it is graded. Re-asks retain encounter order. */
export function practiceSubmissions(
  questions: PracticeQuestion[],
  answers: QuizDraft[],
  repeats: PracticeRepeat[] = [],
) {
  const blocks = new Map<
    string,
    { lessonId: string; blockId: string; answers: QuizResponse[]; reasks?: QuizReasks }
  >();
  for (const [i, q] of questions.entries()) {
    const key = q.lessonId + "/" + q.blockId;
    const block = blocks.get(key) ?? { lessonId: q.lessonId, blockId: q.blockId, answers: [] };
    block.answers[q.index] = practiceResponse(q, answers[i]);
    blocks.set(key, block);
  }
  for (const { index, variant, response } of repeats) {
    const q = questions[index]!;
    const block = blocks.get(q.lessonId + "/" + q.blockId)!;
    (block.reasks ??= []).push({ questionIndex: q.index, variant, response });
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
