import { defineHandler, getRouterParam } from "nuxt/server";
import { userData } from "../../../../../lib/database";
import { requestTrackRef, requestUiLocale, translatedSolution } from "../../../../../lib/reading";
import { found, rowId } from "../../../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  return {
    solution: found(
      await translatedSolution(
        data,
        rowId(event),
        getRouterParam(event, "blockId")!,
        requestTrackRef(event),
        requestUiLocale(event),
      ),
    ),
  };
});
