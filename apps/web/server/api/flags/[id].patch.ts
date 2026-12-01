import { FlagStatus, FlagAlreadyOpen } from "@startodel/core";
import { createError, defineHandler, readBody } from "nuxt/server";
import { z } from "zod";
import { userData } from "../../lib/database";
import { found, rowId } from "../../utils/input";

const patch = z.strictObject({ status: FlagStatus });
export default defineHandler(async (event) => {
  const own = await userData(event);
  const input = patch.safeParse(await readBody(event));
  if (!input.success) throw createError({ status: 400, message: "Invalid flag status." });
  try {
    return found(await own.setFlagStatus(rowId(event), input.data.status));
  } catch (error) {
    if (error instanceof FlagAlreadyOpen)
      throw createError({ status: 409, message: error.message });
    throw error;
  }
});
