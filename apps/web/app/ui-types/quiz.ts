import type { QuizConfidence } from "@startodel/core";

export interface QuizDraft {
  choice?: number;
  unknown?: true;
  confidence?: QuizConfidence;
}

export type QuizResult =
  | {
      perQuestion: (boolean | null)[];
      feedback?: { correctIndex: number; explanation?: string }[];
      questionResults?: { confidence?: QuizConfidence }[];
    }
  | {
      correct: number;
      total: number;
      perQuestion?: undefined;
      feedback?: undefined;
      questionResults?: undefined;
    };
