import { z } from "zod";
import type { platformStats } from "@startodel/db";
import { limit, type Register } from "./register";

export type PlatformStats = ReturnType<typeof platformStats>;

const days = z.int().min(1).max(3660);
const excludeOwners = z.boolean().default(true);
const filtered = z.strictObject({ excludeOwners });
const ownerRule =
  "excludeOwners defaults to true. It removes Platform Owner accounts, credentials and activity, plus their content and authoring totals in overview and content health. Other learners count on every Track.";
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
    "get_mcp_diagnostics",
    "Read best-effort counts and total durationMs of authenticated learning Tool calls by registered name and outcome for one UTC day. daysAgo defaults to today (0), up to 29. Includes Platform Owners. Excludes administrative calls, unknown Tools and transport failures. Each duration is capped at five minutes. Pass kind friction for up to 100 most reported obstacle groups instead. Counts are voluntary, and a group can describe one account.",
    z.strictObject({
      daysAgo: z.int().min(0).max(29).default(0),
      kind: z.enum(["outcomes", "friction"]).default("outcomes"),
    }),
    ({ daysAgo, kind }) => stats.mcpDiagnostics(daysAgo, kind),
    { readOnlyHint: true },
  );
  register(
    "get_platform_overview",
    `Count registered Users, active Users over the past 7 and 30 rolling days, Users with an unrevoked Connection or MCP Token, content and learning activity across Startodel. ${active} Quiz answers include gaps and Re-asks. Enrollments include learners who left or lost access. Traffic includes Page Visits and daily-unique visitors (sum distinct visitors per UTC day) over rolling 7 and 30 days. traffic.collectedSince is the first collected visit, or null. Page Visits carry no User, so traffic includes owner visits. ${ownerRule}`,
    filtered,
    ({ excludeOwners }) => stats.overview(excludeOwners),
    { readOnlyHint: true },
  );
  register(
    "get_signup_funnel",
    `Follow all signups, or pass an inclusive UTC since date or days including today. Count signup, onboarding completion, first Connection or MCP Token (including revoked), first Track authored or joined, activation (first retained Lesson read), and first Review result. Each step requires the preceding milestones in any order, so activated can be lower than get_growth activations. rateFromPrevious and overallRate are fractions (0..1) of the preceding step and signups respectively, null for zero denominators. ${ownerRule}`,
    period.extend({ excludeOwners }).refine(onePeriod, "Supply either since or days"),
    (period) => stats.signupFunnel(period),
    { readOnlyHint: true },
  );
  register(
    "get_traffic",
    `Count server-rendered HTML landings and daily-unique visitors (sum of distinct visitors per UTC day). Group by utm:source, falling back to referrer:host or direct (including the public origin’s own www/apex hosts), landing path (limit defaults to 10), and device. A visitor can appear in multiple breakdown rows. Series includes UTC days or Monday-start weeks with visits in the period. Page Visits carry no User and include owner visits. ${trafficPeriod}`,
    period
      .extend({ interval, limit: limit.default(10) })
      .refine(onePeriod, "Supply either since or days"),
    ({ interval, limit, ...range }) => stats.traffic(range, interval, limit),
    { readOnlyHint: true },
  );
  register(
    "get_acquisition_funnel",
    `Compare visitor-days with signups, connected agents, first Track authored or joined and activation (first retained Lesson read). Account steps require prior account milestones in any order. Attribute visitor-days to their earliest landing (UTM first, own hosts direct) and unmatched signups to unattributed. periodStart clips both populations to collectedSince, or is null with zero counts before collection begins. Visitors include owner visits. Only the signup cohort is filtered. rateFromPrevious and overallRate (activated/visitors) are fractions 0..1, null for zero denominators or more accounts than visitor-days. ${trafficPeriod} ${ownerRule}`,
    period.extend({ excludeOwners }).refine(onePeriod, "Supply either since or days"),
    (range) => stats.acquisitionFunnel(range),
    { readOnlyHint: true },
  );
  register(
    "get_growth",
    `Compare signups, activations (each User's first retained Lesson read) and distinct active Users by UTC day or Monday-start week. days includes today and clips partial weeks. Empty buckets count zero. ${active} Overwritten timestamps can undercount past activity. ${ownerRule}`,
    filtered.extend({ days: days.default(30), interval }),
    ({ days, interval, excludeOwners }) => stats.growth(days, interval, excludeOwners),
    { readOnlyHint: true },
  );
  register(
    "get_content_health",
    `Count Tracks by visibility, each current Block's latest Block Audit on the current Block Hash (unchecked if stale or absent), Audit Runs and issued/redeemed Invite Codes including revoked codes. Over all retained history, rank the top ten Topics by distinct learners with a Lesson read or Quiz/Exercise Attempt. Include read and attempt counts. Public and Invite Tracks expose Topic titles. ${ownerRule}`,
    filtered,
    ({ excludeOwners }) => stats.contentHealth(excludeOwners),
    { readOnlyHint: true },
  );
  register(
    "get_learning_outcomes",
    `Measure observed learning over the last N UTC calendar days including today (default 30). Quiz totals and Monday-start weeks count attempts, first responses and Re-asks. accuracyRate scores first responses only. Exercises include unassessed attempts. Mastery levels and ReviewItems are current snapshots. Reviews done by Verdict cover the window, due means due now, overdue means due over 24 hours ago. For signups in the window, returnRate is the fraction active on day 1 or any day 1..7 or 1..30 after signup, among Users old enough to observe that horizon today UTC. Rates are fractions 0..1, null for zero denominators. ${active} Retained first/latest reads and latest MCP use can undercount past return days. ${ownerRule}`,
    filtered.extend({ days: days.default(30) }),
    ({ days, excludeOwners }) => stats.learningOutcomes(days, excludeOwners),
    { readOnlyHint: true },
  );
  register(
    "get_learner_study",
    `Show authored and enrolled Tracks, including left and revoked Enrollments. Count distinct Lessons read, Quiz Attempts and first-response scores, Exercise Attempts and latest study over the last N UTC calendar days including today (default 30). Topics appear only with study in the window. Show titles only on Public or Invite Tracks. Return up to limit learner/Track rows (default 20, max 100), latest study first, inactive last. Number displayed learners in signup order. Summary counts cover all learners before the limit. ${ownerRule}`,
    filtered.extend({ days: days.default(30), limit: limit.default(20) }),
    ({ days, limit, excludeOwners }) => stats.learnerStudy(days, limit, excludeOwners),
    { readOnlyHint: true },
  );
}
