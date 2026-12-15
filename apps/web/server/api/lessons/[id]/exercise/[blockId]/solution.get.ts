import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../../../lib/database";
import { requestTrackRef, requestUiLocale, translatedSolution } from "../../../../../lib/reading";
import { found, rowId } from "../../../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const lessonId = rowId(event);
  const blockId = getRouterParam(event, "blockId")!;
  return found(
    await translatedSolution(
      data,
      lessonId,
      blockId,
      requestTrackRef(event),
      requestUiLocale(event),
      event.req.headers.get("x-startodel-step"),
      event.req.headers.get("x-startodel-hint"),
    ),
  );
});
