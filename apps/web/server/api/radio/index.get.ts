import { defineHandler } from "nuxt/server";
import { listRadioTracks } from "../../lib/radio-catalog";
import { radioDirectory } from "../../utils/radio-access";

export default defineHandler(async (event) => {
  const directory = await radioDirectory(event);
  return { tracks: await listRadioTracks(directory) };
});
