import { ExerciseSubmissionId, ExerciseSubmissionConflict } from "@startodel/core";
import { defineHandler, getRouterParam, createError, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../../../../lib/database";
import { presentExerciseHistory, requestTrackRef } from "../../../../../lib/reading";
import { RunnerError, runnerFiles, runForSession } from "../../../../../lib/runner";
import { found, rowId } from "../../../../../utils/input";

const submission = z.strictObject({
  files: runnerFiles,
  stepId: z.string().min(1).max(64).optional(),
  submissionId: ExerciseSubmissionId.optional(),
});

export default defineHandler(async (event) => {
  const data = await userData(event);
  const lessonId = rowId(event);
  const blockId = getRouterParam(event, "blockId")!;
  const input = submission.safeParse(await readBody(event));
  if (!input.success)
    throw createError({
      status: 400,
      message: "Expected starter files and optional stepId and submissionId.",
    });
  try {
    const attempt = found(
      await data.checkExercise(
        lessonId,
        blockId,
        { ...input.data, trackRef: requestTrackRef(event) },
        (request) => runForSession(event, request),
      ),
    );
    return (await presentExerciseHistory(event, data, lessonId, blockId, [attempt]))[0];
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
