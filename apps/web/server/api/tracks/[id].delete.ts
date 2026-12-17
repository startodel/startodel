import { createError, defineHandler, setResponseStatus } from "nuxt/server";
import { userData } from "../../lib/database";
import { found, rowId } from "../../utils/input";

export default defineHandler(async (event) => {
  const data = await userData(event);
  try {
    found(await data.deleteTrack(rowId(event)));
  } catch (error) {
    if (error instanceof RangeError) throw createError({ status: 409, message: error.message });
    throw error;
  }
  setResponseStatus(event, 204);
});
