import { requestUiLocale } from "../../../lib/reading";
import { ExerciseClosed, ExerciseSubmissionConflict } from "@startodel/core";
import { createError, defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { trackExerciseCheck } from "../../../lib/exercise-check";
import { runForSession } from "../../../lib/runner";
import { found, readTrackInput, rowId } from "../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const id = rowId(event);
  const input = await readTrackInput(event, trackExerciseCheck);
  if ("rubric" in input)
    return found(await data.trackExerciseRubric(id, input.stepId, requestUiLocale(event)));
  try {
    if ("attemptId" in input)
      return found(
        await data.assessTrackExercise(id, input.attemptId, input.assessment, {
          assessmentMethod: "self",
        }),
      ).attempt;
    return found(
      await data.checkTrackExercise(
        id,
        input,
        (request) => runForSession(event, request),
        requestUiLocale(event),
      ),
    );
  } catch (error) {
    if (error instanceof RangeError)
      throw createError({
        status:
          error instanceof ExerciseClosed || error instanceof ExerciseSubmissionConflict
            ? 409
            : 400,
        message: error.message,
      });
    throw error;
  }
});
