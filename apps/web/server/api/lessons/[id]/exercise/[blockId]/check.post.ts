import { ExerciseSubmissionConflict } from "@startodel/core";
import { exerciseCheck } from "../../../../../lib/exercise-check";
import { defineHandler, getRouterParam, createError, readBody } from "nuxt/server";
import { userData } from "../../../../../lib/database";
import {
  explanationRubric,
  presentExerciseHistory,
  requestTrackRef,
  requestUiLocale,
} from "../../../../../lib/reading";
import { runForSession } from "../../../../../lib/runner";
import { found, rowId } from "../../../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const lessonId = rowId(event);
  const blockId = getRouterParam(event, "blockId")!;
  const input = exerciseCheck.safeParse(await readBody(event));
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
    if (error instanceof RangeError)
      throw createError({
        status: error instanceof ExerciseSubmissionConflict ? 409 : 400,
        message: error.message,
      });
    throw error;
  }
});
