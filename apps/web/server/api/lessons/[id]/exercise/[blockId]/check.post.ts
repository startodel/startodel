import {
  ExerciseAnswer,
  MAX_CODE_FILE_LENGTH,
  ExerciseSubmissionId,
  ExerciseSubmissionConflict,
} from "@startodel/core";
import { defineHandler, getRouterParam, createError, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../../lib/database";
import {
  explanationRubric,
  presentExerciseHistory,
  requestTrackRef,
  requestUiLocale,
} from "../../../../../lib/reading";
import { RunnerError, runnerFiles, runForSession } from "../../../../../lib/runner";
import { found, rowId } from "../../../../../utils/input";

const target = {
  stepId: z.string().min(1).max(64).optional(),
  submissionId: ExerciseSubmissionId.optional(),
};
const submission = z.union([
  z.strictObject({ ...target, files: runnerFiles }),
  z.strictObject({ ...target, prediction: z.string().max(MAX_CODE_FILE_LENGTH) }),
  z.strictObject({ ...target, rubric: z.literal(true) }),
  z.strictObject({ ...target, answer: ExerciseAnswer, assessment: z.enum(["got-it", "not-yet"]) }),
]);

export default defineHandler(async (event) => {
  const data = await userData(event);
  const lessonId = rowId(event);
  const blockId = getRouterParam(event, "blockId")!;
  const input = submission.safeParse(await readBody(event));
  if (!input.success)
    throw createError({
      status: 400,
      message: "Invalid Exercise Check submission.",
    });
  try {
    if ("rubric" in input.data)
      return {
        rubric: found(
          await explanationRubric(
            data,
            lessonId,
            blockId,
            requestTrackRef(event),
            requestUiLocale(event),
            input.data.stepId,
          ),
        ),
      };
    const attempt = found(
      await data.checkExercise(
        lessonId,
        blockId,
        { ...input.data, trackRef: requestTrackRef(event) },
        (request) => runForSession(event, request),
      ),
    );
    return found((await presentExerciseHistory(event, data, lessonId, blockId, [attempt]))[0]);
  } catch (error) {
    if (error instanceof RunnerError)
      throw createError({
        status: error.status,
        message: error.message,
        data: { code: error.code },
      });
    if (error instanceof RangeError)
      throw createError({
        status: error instanceof ExerciseSubmissionConflict ? 409 : 400,
        message: error.message,
      });
    throw error;
  }
});
