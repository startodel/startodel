import { learningOutcomes } from "./platform-outcomes.ts";
import { learnerStudy, topStudyTopics } from "./platform-study.ts";
import { trafficOverview, trafficReports } from "./traffic-reports.ts";
import {
  activity,
  includedUsers,
  periodStart,
  rate,
  type ReportPeriod,
} from "./platform-report-sql.ts";
import { blockHash, type Block, type BlockAudit } from "@startodel/core";
import { sql } from "drizzle-orm";
import type { Transaction } from "./owned.ts";
import type { Connection } from "./index.ts";

const tracksByVisibility = (
  included: ReturnType<typeof includedUsers>,
) => sql`(select json_build_object(
  'private', count(*) filter (where visibility = 'private'),
  'invite', count(*) filter (where visibility = 'invite'),
  'public', count(*) filter (where visibility = 'public')
) from tracks where ${included()})`;

const today = sql`(now() at time zone 'UTC')::date`;
const activations = sql`select user_id, min(created_at) as stamp from lesson_progress
  where read_at is not null group by user_id`;

async function blockAuditCounts(tx: Transaction, included: ReturnType<typeof includedUsers>) {
  const counts = { green: 0, yellow: 0, red: 0, unchecked: 0 };
  // Block Hash uses the canonical serializer in core. Stream current Blocks in bounded
  // batches and keep their text in PostgreSQL when they have never been audited.
  await tx.execute(sql`declare current_blocks no scroll cursor for
    select case when a.level is not null then block end as block, a.level, a.block_hash as hash
    from lessons l cross join lateral jsonb_array_elements(l.blocks) block
    left join lateral (
      select level, block_hash from block_audits
      where owner_id = l.user_id and lesson_id = l.id and block_id = block->>'id'
      order by created_at desc, id desc limit 1
    ) a on true where ${included(sql`l.user_id`)}`);
  for (;;) {
    const { rows } = await tx.execute<{
      block: Block | null;
      level: BlockAudit["level"] | null;
      hash: string | null;
    }>(sql`fetch forward 128 from current_blocks`);
    for (const { block, level, hash } of rows) {
      counts[level && block && blockHash(block) === hash ? level : "unchecked"]++;
    }
    if (rows.length < 128) return counts;
  }
}

export function platformStats(
  db: Connection,
  { ownerIds, siteHosts }: { ownerIds: string[]; siteHosts: string[] },
) {
  return {
    ...trafficReports(db, ownerIds, siteHosts),
    async mcpDiagnostics(daysAgo: number, kind: "outcomes" | "friction" = "outcomes") {
      if (!Number.isInteger(daysAgo) || daysAgo < 0 || daysAgo > 29)
        throw new RangeError("Invalid day");
      if (kind === "friction") {
        const { rows } = await db.execute<{
          tool: string;
          section: string | null;
          category: string;
          effect: string;
          reports: number;
        }>(sql`
          select tool, nullif(section, '') as section, category, effect, sum(reports)::float8 as reports
          from mcp_friction where day = ${today} - ${daysAgo}::int
          group by tool, section, category, effect
          order by reports desc, tool, section, category, effect limit 100`);
        return rows;
      }
      const { rows } = await db.execute<{
        tool: string;
        outcome: string;
        calls: number;
        durationMs: number;
      }>(sql`
        select tool, outcome, sum(calls)::float8 as calls, sum(duration_ms)::float8 as "durationMs"
        from mcp_outcomes where day = ${today} - ${daysAgo}::int
        group by tool, outcome order by tool, outcome`);
      return rows;
    },
    async overview(excludeOwners: boolean) {
      const included = includedUsers(ownerIds, excludeOwners);
      const { rows } = await db.execute(sql`
        select (select count(*)::int from users where ${included(sql`id`)}) as "totalUsers",
          count(distinct user_id) filter (where stamp >= now() - interval '168 hours')::int as "activeUsers7d",
          count(distinct user_id)::int as "activeUsers30d",
          (select count(*)::int from (
            select user_id from oauth_connections where revoked_at is null
            union select user_id from mcp_tokens where revoked_at is null
          ) connected where ${included()}) as "connectedUsers",
          ${tracksByVisibility(included)} as "tracksByVisibility",
          (select count(*)::int from topics where ${included()}) as topics,
          (select count(*)::int from lessons where ${included()}) as lessons,
          (select coalesce(sum(jsonb_array_length(blocks)), 0)::int from lessons where ${included()}) as blocks,
          ((select coalesce(sum(jsonb_array_length(answers)), 0) from quiz_attempts where ${included()})
            + (select count(*) from quiz_reasks where ${included()}))::int as "quizAnswers",
          (select count(*)::int from review_results where ${included()}) as "reviewsDone",
          (select count(*)::int from grill_sessions where ${included()}) as grills,
          (select count(*)::int from enrollments where ${included()}) as enrollments,
          ${trafficOverview} as traffic
        from (${activity}) events where ${included()} and stamp between now() - interval '720 hours' and now()`);
      return { ownersExcluded: excludeOwners, ...rows[0] };
    },
    async signupFunnel({ since, days, excludeOwners }: ReportPeriod & { excludeOwners: boolean }) {
      const included = includedUsers(ownerIds, excludeOwners);
      const start = since || days ? periodStart({ since, days }) : sql`'-infinity'::timestamptz`;
      const { rows } = await db.execute<{ step: string; users: number }>(sql`
        with cohort as (
          select id from users where created_at <= now() and
            created_at >= ${start} and ${included(sql`id`)}
        ), onboarded as (
          select c.id from cohort c join profiles p on p.user_id=c.id where p.onboarded_at is not null
        ), connected as (
          select id from onboarded c where exists (select 1 from mcp_tokens where user_id=c.id)
            or exists (select 1 from oauth_connections where user_id=c.id)
        ), has_track as (
          select id from connected c where exists (select 1 from tracks where user_id=c.id)
            or exists (select 1 from enrollments where user_id=c.id)
        ), activated as (
          select id from has_track c where exists (select 1 from lesson_progress where user_id=c.id and read_at is not null)
        )
        select step, users from (values
          (1, 'signedUp', (select count(*)::int from cohort)),
          (2, 'onboardingFinished', (select count(*)::int from onboarded)),
          (3, 'agentConnected', (select count(*)::int from connected)),
          (4, 'firstTrack', (select count(*)::int from has_track)),
          (5, 'activated', (select count(*)::int from activated)),
          (6, 'firstReviewDone', (select count(*)::int from activated c
            where exists (select 1 from review_results where user_id=c.id)))
        ) as milestones(position, step, users) order by position`);
      const steps = rows.map(({ step, users }, i) => {
        const previous = rows[i - 1]?.users;
        return { step, users, rateFromPrevious: rate(users, previous ?? 0) };
      });
      const signups = steps[0]!.users;
      return {
        ownersExcluded: excludeOwners,
        steps,
        overallRate: rate(steps.at(-1)!.users, signups),
      };
    },

    async growth(days: number, interval: "day" | "week", excludeOwners: boolean) {
      const included = includedUsers(ownerIds, excludeOwners);
      const { rows: series } = await db.execute(sql`
        with bounds as (
          select ${today} - (${days}::int - 1) as first_day, ${today} as last_day
        ), events(user_id, stamp, kind) as (
          select id, created_at, 'signup' from users
          union all select user_id, stamp, 'activation' from (${activations}) reads
          union all select user_id, stamp, 'active' from (${activity}) activity
        ), counts as (
          select date_trunc(${interval}, stamp at time zone 'UTC') as start,
            count(*) filter (where kind='signup')::int as signups,
            count(*) filter (where kind='activation')::int as activations,
            count(distinct user_id) filter (where kind='active')::int as active
          from events cross join bounds where ${included()} and stamp between (first_day::timestamp at time zone 'UTC') and now()
          group by 1
        )
        select to_char(bucket,'YYYY-MM-DD') as start, coalesce(signups,0) as signups,
          coalesce(activations,0) as activations, coalesce(active,0) as "activeUsers"
        from bounds cross join lateral generate_series(date_trunc(${interval}, first_day::timestamp),
          last_day::timestamp, ${interval === "week" ? "1 week" : "1 day"}::interval) bucket
        left join counts on counts.start=bucket order by bucket`);
      return { ownersExcluded: excludeOwners, days, interval, series };
    },

    learningOutcomes(days: number, excludeOwners: boolean) {
      return learningOutcomes(db, days, ownerIds, excludeOwners);
    },
    learnerStudy(days: number, limit: number, excludeOwners: boolean) {
      return learnerStudy(db, days, limit, ownerIds, excludeOwners);
    },
    contentHealth(excludeOwners: boolean) {
      const included = includedUsers(ownerIds, excludeOwners);
      return db.transaction(
        async (tx) => {
          const {
            rows: [totals],
          } = await tx.execute(sql`select ${tracksByVisibility(included)} as "tracksByVisibility",
          (select count(*)::int from audit_runs where ${included(sql`owner_id`)}) as "auditRuns",
          (select json_build_object('issued',count(*),'redeemed',count(redeemed_at)) from invite_codes where ${included(sql`owner_id`)}) as "inviteCodes"`);
          const topTopics = await topStudyTopics(tx, included);
          return {
            ownersExcluded: excludeOwners,
            ...totals,
            audits: await blockAuditCounts(tx, included),
            topTopics,
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
