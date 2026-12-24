import { BlockId, ProbeClaim, ProbeProposal, probeText } from "@startodel/core";
import { z } from "zod";
import { id, type Register, type UserData } from "./register";

const reading = ProbeProposal.pick({
  lessonId: true,
  blockId: true,
  side: true,
  language: true,
  earlierLessonIds: true,
  snapshot: true,
});
const citation = ProbeClaim.omit({ kind: true });
const step = z.strictObject({
  key: BlockId,
  needs: z.array(BlockId).max(16),
  at: citation.optional(),
  contrast: z.strictObject({ expected: probeText(300), shortcut: probeText(300) }).optional(),
});
export const teachingPlan = z.strictObject({
  trackId: id,
  priors: z.array(z.strictObject({ key: BlockId, audienceQuote: probeText(500) })).max(32),
  steps: z.array(step).min(1).max(64),
  reading: reading.optional(),
});
const finding = z.strictObject({
  code: z.enum([
    "prior_not_quoted",
    "missing_premise",
    "use_before_teaching",
    "unlocated",
    "prompt_as_teaching",
    "order_unclear",
    "same_prediction",
  ]),
  key: BlockId,
  needs: BlockId.optional(),
});
const report = z.strictObject({
  basis: z.enum(["plan", "reading"]),
  exposureIssues: z.array(z.string()),
  findings: z.array(finding),
  review: z.string(),
});

type Plan = z.infer<typeof teachingPlan>;
type Location = { index: number; at?: z.infer<typeof citation>; prompt?: boolean };
type View = NonNullable<Awaited<ReturnType<UserData["getLessonReviewView"]>>>;
type Exposure = {
  audience: string | null;
  lessons?: View["learner"]["lessons"];
  issues?: string[];
};

export function tracePlan(plan: Plan, { audience, lessons, issues }: Exposure) {
  const { priors, steps } = plan;
  if (new Set([...priors, ...steps].map((s) => s.key)).size !== priors.length + steps.length)
    throw new RangeError("Use a distinct key for each prior and step.");
  if (!lessons && steps.some((s) => s.at))
    throw new RangeError("Supply reading for saved citations.");

  const findings: z.infer<typeof finding>[] = [];
  const locations = new Map<string, Location>();
  for (const { key, audienceQuote } of priors) {
    if (audience?.includes(audienceQuote)) locations.set(key, { index: -1 });
    else findings.push({ code: "prior_not_quoted", key });
  }

  // Never infer order from object keys, nor let the plan override the saved sequence.
  const blocks = lessons?.flatMap((l) => l.blocks) ?? [];
  for (const [index, { key, at, contrast }] of steps.entries()) {
    if (contrast && contrast.expected === contrast.shortcut)
      findings.push({ code: "same_prediction", key });
    if (!lessons) {
      locations.set(key, { index });
      continue;
    }
    const position = blocks.findIndex((b) => b.ref === at?.ref);
    const block = blocks[position];
    const field =
      block && at && Object.hasOwn(block.fields, at.field) ? block.fields[at.field] : undefined;
    if (!at || !block || !field?.startsWith(at.text, at.start)) {
      findings.push({ code: "unlocated", key });
      continue;
    }
    locations.set(key, {
      index: position,
      at,
      prompt: block.type === "quiz" || at.field === "prediction",
    });
  }

  for (const { key, needs } of steps) {
    const use = locations.get(key);
    for (const need of new Set(needs)) {
      const source = locations.get(need);
      const edge = { key, needs: need };
      if (!source) findings.push({ code: "missing_premise", ...edge });
      else if (source.prompt) findings.push({ code: "prompt_as_teaching", ...edge });
      else if (use) {
        if (source.index > use.index || key === need)
          findings.push({ code: "use_before_teaching", ...edge });
        else if (source.index === use.index && source.at && use.at) {
          if (source.at.field !== use.at.field) findings.push({ code: "order_unclear", ...edge });
          else if (source.at.start >= use.at.start + use.at.text.length)
            findings.push({ code: "use_before_teaching", ...edge });
          else if (source.at.start + source.at.text.length > use.at.start)
            findings.push({ code: "order_unclear", ...edge });
        }
      }
    }
  }
  return {
    basis: lessons ? "reading" : "plan",
    exposureIssues: issues ?? (audience ? [] : ["missing_audience"]),
    findings,
    review:
      "Check each quoted premise in context, reconstruct omitted steps and verify what the example actually shows. Different predictions can mean the same thing. No finding establishes understanding.",
  };
}

export function registerTeachingPlan(register: Register, data: UserData) {
  register(
    "check_teaching_plan",
    "Owner only. Before drafting or repairing, read_guide teaching-plan. Give priors with exact Track Audience quotes, then steps in proposed order. Each needs list names earlier keys. Optional contrast compares the same observable under the rule and a plausible shortcut. After saving, copy the boundary and snapshot from get_lesson_review_view into reading, including the same ordered earlierLessonIds if selected. Cite each step’s at (Block ref, field, UTF-16 start, exact text). For an optional Board cite only its title or literal caption. A pin or link supplies no evidence from the destination. Checks declared dependencies in this packet. No storage, execution, semantic verdict or grade.",
    teachingPlan,
    async (plan) => {
      if (!plan.reading) {
        const track = await data.getTrack(plan.trackId);
        if (!track || track.enrolled) return;
        return tracePlan(plan, { audience: track.audience });
      }
      const { snapshot, ...selector } = plan.reading;
      const view = await data.getLessonReviewView({ trackId: plan.trackId, ...selector });
      if (!view) return;
      if (snapshot !== view.admin.snapshot)
        throw new RangeError(
          "Reading changed. Reopen get_lesson_review_view and check the plan again.",
        );
      return tracePlan(plan, { ...view.learner, issues: view.admin.issues });
    },
    { readOnlyHint: true },
    report,
  );
}
