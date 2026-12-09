import { z } from "zod";
import type { platformStats } from "@startodel/db";
import { empty, limit, type Register } from "./register";

export type PlatformStats = ReturnType<typeof platformStats>;

const days = z.int().min(1).max(3660);
const period = z.strictObject({ since: z.iso.date().optional(), days: days.optional() });
const onePeriod = (input: z.infer<typeof period>) =>
  input.since === undefined || input.days === undefined;
const interval = z.enum(["day", "week"]).default("day");
const trafficPeriod =
  "Pass an inclusive UTC since date or days including today (default 30). collectedSince is the first Page Visit or null. Earlier visits were never collected. Visit history is retained for 13 months.";
const active =
  "Active users are distinct Users with a recorded Lesson read (first or latest per Lesson), Quiz or Exercise Attempt, Review result, GrillSession start, or MCP use (latest per credential).";

export function registerPlatformTools(register: Register, stats: PlatformStats) {
  register(
    "get_platform_overview",
    `Count registered Users, active Users over the past 7 and 30 rolling days, Users with an unrevoked Connection or MCP Token, content and learning activity across Startodel. ${active} Quiz answers include gaps and Re-asks. Enrollments include learners who left or lost access. Traffic includes Page Visits and daily-unique visitors (sum distinct visitors per UTC day) over rolling 7 and 30 days. traffic.collectedSince is the first collected visit, or null.`,
    empty,
    () => stats.overview(),
    { readOnlyHint: true },
  );
  register(
    "get_signup_funnel",
    "Measure conversion for all signups, or the cohort signed up since an inclusive UTC date or within the last N UTC calendar days including today. Each step requires all preceding milestones in any time order. Count signup, Onboarding Questionnaire completion, first Connection or MCP Token (including revoked), first Track authored or joined, first Lesson marked read and first Review result. Step conversion is a fraction of the preceding step. Overall conversion is a fraction of signups. A zero denominator gives null.",
    period.refine(onePeriod, "Supply either since or days"),
    (period) => stats.signupFunnel(period),
    { readOnlyHint: true },
  );
  register(
    "get_traffic",
    `Count server-rendered HTML landings and daily-unique visitors (sum of distinct visitors per UTC day). Group by utm:source, falling back to referrer:host or direct, landing path (limit defaults to 10), and device. A visitor can appear in multiple breakdown rows. Series includes UTC days or Monday-start weeks with visits in the period. ${trafficPeriod}`,
    period
      .extend({ interval, limit: limit.default(10) })
      .refine(onePeriod, "Supply either since or days"),
    ({ interval, limit, ...range }) => stats.traffic(range, interval, limit),
    { readOnlyHint: true },
  );
  register(
    "get_acquisition_funnel",
    `Compare daily-unique visitors with the signup cohort in the period, overall and by first-touch source. Each visitor-day counts under its earliest landing. Unmatched signups count as unattributed. Each following step requires the preceding account milestones in any order. Count the first Connection or MCP Token (including revoked), authored or joined Track, marked Lesson read. Step conversion divides by the preceding count (null for zero). Unmatched or shared browsers can yield more signups than visitors. ${trafficPeriod}`,
    period.refine(onePeriod, "Supply either since or days"),
    (range) => stats.acquisitionFunnel(range),
    { readOnlyHint: true },
  );
  register(
    "get_growth",
    `Compare signups, activations (each User's first retained Lesson read) and distinct active Users by UTC day or Monday-start week. days includes today and clips partial weeks. Empty buckets count zero. ${active} Overwritten timestamps can undercount past activity.`,
    z.strictObject({ days: days.default(30), interval }),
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
