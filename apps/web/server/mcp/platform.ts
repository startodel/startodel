import { z } from "zod";
import type { platformStats } from "@startodel/db";
import { empty, type Register } from "./register";

export type PlatformStats = ReturnType<typeof platformStats>;

const days = z.int().min(1).max(3660);
const active =
  "Active users are distinct Users with a recorded Lesson read (first or latest per Lesson), Quiz or Exercise Attempt, Review result, GrillSession start, or MCP use (latest per credential).";

export function registerPlatformTools(register: Register, stats: PlatformStats) {
  register(
    "get_platform_overview",
    `Count registered Users, active Users over the past 7 and 30 rolling days, Users with an unrevoked Connection or MCP Token, content and learning activity across Startodel. ${active} Quiz answers include gaps and Re-asks. Enrollments include learners who left or lost access. Check traffic.collected before answering questions about visitors.`,
    empty,
    () => stats.overview(),
    { readOnlyHint: true },
  );
  register(
    "get_signup_funnel",
    "Measure conversion for all signups, or the cohort signed up since an inclusive UTC date or within the last N UTC calendar days including today. Each step requires all preceding milestones in any time order. Count signup, Onboarding Questionnaire completion, first Connection or MCP Token (including revoked), first Track authored or joined, first Lesson marked read and first Review result. Step conversion is a fraction of the preceding step. Overall conversion is a fraction of signups. A zero denominator gives null.",
    z
      .strictObject({ since: z.iso.date().optional(), days: days.optional() })
      .refine(
        ({ since, days }) => since === undefined || days === undefined,
        "Supply either since or days",
      ),
    (period) => stats.signupFunnel(period),
    { readOnlyHint: true },
  );
  register(
    "get_growth",
    `Compare signups, activations (each User's first retained Lesson read) and distinct active Users by UTC day or Monday-start week. days includes today and clips partial weeks. Empty buckets count zero. ${active} Overwritten timestamps can undercount past activity.`,
    z.strictObject({ days: days.default(30), interval: z.enum(["day", "week"]).default("day") }),
    ({ days, interval }) => stats.growth(days, interval),
    { readOnlyHint: true },
  );
  register(
    "get_content_health",
    "Report Tracks by visibility, each current Block's latest Block Audit level on the current Block Hash (unchecked if stale or absent), all Audit Runs, and issued and redeemed Invite Codes including revoked codes. Top ten Topics rank by distinct learners with a current Enrollment in any member Track. Only Topics in Public or Invite Tracks have titles.",
    empty,
    () => stats.contentHealth(),
    { readOnlyHint: true },
  );
}
