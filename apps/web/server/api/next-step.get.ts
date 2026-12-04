import { defineHandler } from "nuxt/server";
import { userData } from "../lib/database";
import { nextStep } from "../lib/next-step";
export default defineHandler(async (event) => {
  const data = await userData(event);
  return nextStep(await data.getNextStepState());
});
