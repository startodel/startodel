import { FlagInput, FlagRateLimit } from "@startodel/core";
import { createError, defineHandler, readBody } from "nuxt/server";
import { userData } from "../../../../lib/database";
import { found } from "../../../../utils/input";
import { readFlagTarget } from "../../../../utils/flag-target";

export default defineHandler(async (event) => {
  const own = await userData(event);
  const target = readFlagTarget(event);
  const input = FlagInput.safeParse(await readBody(event));
  if (!input.success)
    throw createError({
      status: 400,
      message: "Invalid flag kind, Block ID or comment (maximum 500 characters).",
    });
  try {
    return found(await own.submitFlag(target, input.data));
  } catch (error) {
    if (error instanceof FlagRateLimit) throw createError({ status: 429, message: error.message });
    throw error;
  }
});
