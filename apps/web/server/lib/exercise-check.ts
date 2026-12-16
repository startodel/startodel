import {
  ExerciseOrder,
  ExerciseAnswer,
  MAX_CODE_FILE_LENGTH,
  ExerciseSubmissionId,
} from "@startodel/core";
import { z } from "zod";
import { runnerFiles } from "./runner";

const target = {
  stepId: z.string().min(1).max(64).optional(),
  submissionId: ExerciseSubmissionId.optional(),
};
export const trackExerciseCheck = z.union([
  z.strictObject({ ...target, order: ExerciseOrder }),
  z.strictObject({ ...target, files: runnerFiles }),
  z.strictObject({ ...target, prediction: z.string().max(MAX_CODE_FILE_LENGTH) }),
  z.strictObject({ ...target, rubric: z.literal(true) }),
  z.strictObject({ ...target, answer: ExerciseAnswer, assessment: z.enum(["got-it", "not-yet"]) }),
  // Reference-based Exercises save first and assess the saved attempt separately.
  z.strictObject({ ...target, answer: ExerciseAnswer }),
  z.strictObject({ attemptId: z.guid(), assessment: z.enum(["got-it", "not-yet"]) }),
]);
