import { frictionCategories, frictionEffects } from "@startodel/db";
import { z } from "zod";
import { toolGroups, type ToolProfile } from "./capabilities";
import type { Register, UserData } from "./register";

export function registerFriction(
  register: Register,
  profile: ToolProfile,
  sections: readonly { id: string }[],
  report: NonNullable<UserData["reportFriction"]>,
) {
  const tools = Object.keys(toolGroups).filter(
    (name) => profile.allows(name) && toolGroups[name] !== "platform" && name !== "report_friction",
  );
  const names = sections
    .filter(({ id }) => id !== "operator")
    .map(({ id }) => id.replace(/^references\//, ""));

  register(
    "report_friction",
    "Optional. Use once only when a listed Tool caused a meaningful obstacle. Choose the affected Tool, closest category and actual effect. For retries, choose a range. Optionally include the short name from read_guide. Skip if no choices fit. Never send text, IDs, content or reasoning. This adds a local daily count for your account. Continue the task even on error and do not retry this report.",
    z.strictObject({
      tool: z.enum(tools),
      category: z.enum(frictionCategories),
      effect: z.enum(frictionEffects),
      section: z.enum(names).optional(),
    }),
    async (input) => {
      const result = await report(input);
      if (result === "limited")
        throw new RangeError("Hourly feedback limit reached. Continue without retrying.");
      if (result !== "saved")
        throw new RangeError("Could not confirm feedback was saved. Continue without retrying.");
      return { saved: true };
    },
    { readOnlyHint: false, destructiveHint: false },
    z.strictObject({ saved: z.literal(true) }),
  );
}
