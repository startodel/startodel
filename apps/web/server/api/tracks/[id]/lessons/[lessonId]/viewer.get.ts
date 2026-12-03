import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../../../lib/database";
import { found, rowId } from "../../../../../utils/input";

export default defineHandler(async (event) => {
  const own = await userData(event);
  return found(
    await own.publicLessonViewer(getRouterParam(event, "id")!, rowId(event, "lessonId")),
  );
});
