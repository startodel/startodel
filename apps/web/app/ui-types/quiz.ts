import type { QuizConfidence } from "@startodel/core";

/** Before submission a learner may write Reasoning before choosing how to answer. */
export interface QuizDraft {
  choice?: number;
  unknown?: true;
  confidence?: QuizConfidence;
  reasoning?: string;
}

export type QuizResult =
  | {
      perQuestion: (boolean | null)[];
      feedback?: { correctIndex: number; explanation?: string }[];
      questionResults?: { confidence?: QuizConfidence; reasoning?: string }[];
    }
  | {
      correct: number;
      total: number;
      perQuestion?: undefined;
      feedback?: undefined;
      questionResults?: undefined;
    };
