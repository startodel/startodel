import { defineHandler, readBody, createError } from "nuxt/server";
import { z } from "zod";
import { ProfileQuestionnaire } from "@startodel/core";
import { trackReturnTo } from "../../../shared/return-to";
import legal from "../../../app/utils/legal.generated.json";
import { userData } from "../../lib/database";
import { found } from "../../utils/input";
const choices = z.array(z.string().trim().min(1));
const questionnaire = z.strictObject({
  yearsOfExperience: ProfileQuestionnaire.shape.yearsOfExperience.optional(),
  notes: ProfileQuestionnaire.shape.notes.optional(),
  acceptTerms: z.boolean().optional(),
  acceptPrivacy: z.boolean().optional(),
  returnTo: z.string().optional(),
  stack: choices,
  goals: choices,
  experience: ProfileQuestionnaire.shape.experience.or(z.literal("")).optional(),
});
export default defineHandler(async (event) => {
  const data = await userData(event);
  const input = questionnaire.safeParse(await readBody(event));
  if (!input.success)
    throw createError({ status: 400, message: "Choose a stack, a goal and a grade." });
  const { acceptTerms, acceptPrivacy, returnTo, experience, ...answers } = input.data;
  if (!trackReturnTo(returnTo) && (!answers.stack.length || !answers.goals.length || !experience))
    throw createError({ status: 400, message: "Choose a stack, a goal and a grade." });
  const acceptance =
    acceptTerms && acceptPrivacy ? { privacyVersion: legal.privacy.ru.version } : undefined;
  try {
    return found(
      await data.saveQuestionnaire({ ...answers, experience: experience || null }, acceptance),
    );
  } catch (error) {
    if (error instanceof RangeError) throw createError({ status: 400, message: error.message });
    throw error;
  }
});
