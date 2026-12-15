import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../../../lib/database";
import { presentExerciseHistory } from "../../../../../lib/reading";
import { rowId } from "../../../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const lessonId = rowId(event);
  const blockId = getRouterParam(event, "blockId")!;
  const stepId = event.req.headers.get("x-startodel-step") ?? undefined;
  const attempts = await data.exerciseHistory(lessonId, blockId, { stepId });
  return presentExerciseHistory(event, data, lessonId, blockId, attempts);
});
