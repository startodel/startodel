import { defineHandler } from "nuxt/server";
import { userData } from "../../../lib/database";
import { presentGraph, requestUiLocale } from "../../../lib/reading";
import { readTrackRef } from "../../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const graph = await readTrackRef(
    event,
    (id) => data.getTrackGraph(id),
    (slug) => data.getTrackGraph({ slug }),
  );
  return {
    ...(await presentGraph(data, graph, requestUiLocale(event))),
    termsAcceptance: await data.termsAcceptance(),
  };
});
