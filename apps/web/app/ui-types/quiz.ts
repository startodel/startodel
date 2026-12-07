import { quizAttemptPassed, type QuestionVariant, type QuizConfidence } from "@startodel/core";

export interface QuizDraft {
  choice?: number;
  unknown?: true;
  confidence?: QuizConfidence;
}

export type QuizFeedback = { correctIndex: number; explanation?: string };

export type QuizCheck = QuizFeedback & {
  correct: boolean | null;
  variant?: (QuestionVariant & { index: number }) | null;
};

export type QuizResult =
  | {
      perQuestion: (boolean | null)[];
      feedback?: QuizFeedback[];
      questionResults?: { confidence?: QuizConfidence }[];
    }
  | {
      correct: number;
      total: number;
      perQuestion?: undefined;
      feedback?: undefined;
      questionResults?: undefined;
    };

export function quizScore(result: QuizResult) {
  if (result.perQuestion) {
    return { correct: result.perQuestion.filter(Boolean).length, total: result.perQuestion.length };
  }
  return { correct: result.correct, total: result.total };
}

export function lessonQuizPassed(result: QuizResult | undefined) {
  if (!result) return false;
  const { correct, total } = quizScore(result);
  return quizAttemptPassed(correct, total);
}
