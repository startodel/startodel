import type { QuestionVariant, QuizConfidence } from "@startodel/core";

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
