import { defineHandler } from "nuxt/server";
import { userData } from "../../lib/database";
import { readTrackRef } from "../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  const read =
    event.req.headers.get("x-startodel-track-view") === "header"
      ? data.getTrackHeader
      : data.getTrack;
  return readTrackRef(event, read, (slug) => read({ slug }));
});
