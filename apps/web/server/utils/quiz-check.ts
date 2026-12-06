import { QuizResponse } from "@startodel/core";
import { z } from "zod";

export const quizCheckInput = z.strictObject({
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  lessonId: z.guid(),
  blockId: z.string().min(1).max(64),
  questionIndex: z.int().nonnegative(),
  response: QuizResponse,
});
