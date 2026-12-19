import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { presentGraph, requestUiLocale } from "../../../lib/reading";
import { readTrackRef } from "../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const locale = requestUiLocale(event);
  const options = { includeExerciseGoal: true };
  const graph = await readTrackRef(
    event,
    (id) => data.getTrackGraph(id, locale, options),
    (slug) => data.getTrackGraph({ slug }, locale, options),
  );
  return {
    ...(await presentGraph(data, graph, locale)),
    termsAcceptance: await data.termsAcceptance(),
  };
});
