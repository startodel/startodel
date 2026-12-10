import { quizAttemptPassed, type QuestionVariant, type QuizConfidence } from "@startodel/core";

export interface QuizDraft {
  choice?: number;
  unknown?: true;
  confidence?: QuizConfidence;
}

export type QuizFeedback = { correctIndex: number; explanation?: string; optionFeedback?: string };

export type QuizCheck = QuizFeedback & {
  correct: boolean | null;
  variant?: (QuestionVariant & { index: number; promptLang?: string }) | null;
};

export type QuizResult = {
  feedback?: QuizFeedback[];
  questionResults?: { confidence?: QuizConfidence }[];
} & (
  | { correct: number; total: number; perQuestion?: (boolean | null)[] }
  | { correct?: undefined; total?: undefined; perQuestion: (boolean | null)[] }
);

export function quizScore(result: QuizResult) {
  if (result.correct !== undefined) return { correct: result.correct, total: result.total };
  return { correct: result.perQuestion.filter(Boolean).length, total: result.perQuestion.length };
}

export function lessonQuizPassed(result: QuizResult | undefined) {
  if (!result) return false;
  const { correct, total } = quizScore(result);
  return quizAttemptPassed(correct, total);
}
