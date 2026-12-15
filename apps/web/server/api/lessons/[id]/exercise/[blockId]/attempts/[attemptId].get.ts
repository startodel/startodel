import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../../../../lib/database";
import { presentExerciseHistory } from "../../../../../../lib/reading";
import { found, rowId } from "../../../../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const lessonId = rowId(event);
  const blockId = getRouterParam(event, "blockId")!;
  const attempts = await data.exerciseHistory(lessonId, blockId, {
    attemptId: rowId(event, "attemptId"),
  });
  return found((await presentExerciseHistory(event, data, lessonId, blockId, attempts))[0]);
});
