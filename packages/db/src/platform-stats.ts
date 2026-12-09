import { blockHash, type Block, type BlockAudit } from "@startodel/core";
import { sql } from "drizzle-orm";
import type { Transaction } from "./owned.ts";
import type { Connection } from "./index.ts";

// Read receipts keep their first and latest timestamps. Credentials keep the latest MCP use.
const activity = sql`select user_id, created_at as stamp from lesson_progress where read_at is not null
  union all select user_id, read_at from lesson_progress
  union all select user_id, created_at from quiz_attempts
  union all select user_id, created_at from exercise_attempts
  union all select user_id, created_at from review_results
  union all select user_id, created_at from grill_sessions
  union all select user_id, last_used_at from mcp_tokens
  union all select user_id, last_active_at from oauth_connections`;

const tracksByVisibility = sql`(select json_build_object(
  'private', count(*) filter (where visibility = 'private'),
  'invite', count(*) filter (where visibility = 'invite'),
  'public', count(*) filter (where visibility = 'public')
) from tracks)`;

const today = sql`(now() at time zone 'UTC')::date`;
const firstRead = sql`select user_id, min(created_at) as stamp from lesson_progress
  where read_at is not null group by user_id`;

async function blockAuditCounts(tx: Transaction) {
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
    ) a on true`);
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

export function platformStats(db: Connection) {
  return {
    async overview() {
      const { rows } = await db.execute(sql`
        select (select count(*)::int from users) as "totalUsers",
          count(distinct user_id) filter (where stamp >= now() - interval '168 hours')::int as "activeUsers7d",
          count(distinct user_id)::int as "activeUsers30d",
          (select count(*)::int from (
            select user_id from oauth_connections where revoked_at is null
            union select user_id from mcp_tokens where revoked_at is null
          ) connected) as "connectedUsers",
          ${tracksByVisibility} as "tracksByVisibility",
          (select count(*)::int from topics) as topics,
          (select count(*)::int from lessons) as lessons,
          (select coalesce(sum(jsonb_array_length(blocks)), 0)::int from lessons) as blocks,
          ((select coalesce(sum(jsonb_array_length(answers)), 0) from quiz_attempts)
            + (select count(*) from quiz_reasks))::int as "quizAnswers",
          (select count(*)::int from review_results) as "reviewsDone",
          (select count(*)::int from grill_sessions) as grills,
          (select count(*)::int from enrollments) as enrollments
        from (${activity}) events where stamp between now() - interval '720 hours' and now()`);
      return {
        ...rows[0],
        traffic: {
          collected: false,
          note: "Startodel does not collect page visits or unique visitor counts.",
        },
      };
    },
    async signupFunnel({ since, days }: { since?: string; days?: number }) {
      const start =
        days === undefined ? sql`${since ?? null}::date` : sql`${today} - (${days}::int - 1)`;
      const { rows } = await db.execute<{ step: string; users: number }>(sql`
        with cohort as (
          select id from users where created_at <= now() and
            created_at >= coalesce((${start})::timestamp at time zone 'UTC', '-infinity'::timestamptz)
        ), onboarded as (
          select c.id from cohort c join profiles p on p.user_id=c.id where p.onboarded_at is not null
        ), connected as (
          select id from onboarded c where exists (select 1 from mcp_tokens where user_id=c.id)
            or exists (select 1 from oauth_connections where user_id=c.id)
        ), has_track as (
          select id from connected c where exists (select 1 from tracks where user_id=c.id)
            or exists (select 1 from enrollments where user_id=c.id)
        ), has_read as (
          select id from has_track c where exists (select 1 from lesson_progress where user_id=c.id and read_at is not null)
        )
        select step, users from (values
          (1, 'signedUp', (select count(*)::int from cohort)),
          (2, 'onboardingFinished', (select count(*)::int from onboarded)),
          (3, 'agentConnected', (select count(*)::int from connected)),
          (4, 'firstTrack', (select count(*)::int from has_track)),
          (5, 'firstLessonRead', (select count(*)::int from has_read)),
          (6, 'firstReviewDone', (select count(*)::int from has_read c
            where exists (select 1 from review_results where user_id=c.id)))
        ) as milestones(position, step, users) order by position`);
      const steps = rows.map(({ step, users }, i) => {
        const previous = rows[i - 1]?.users;
        return { step, users, conversionFromPrevious: previous ? users / previous : null };
      });
      const signups = steps[0]!.users;
      return { steps, overallConversion: signups ? steps.at(-1)!.users / signups : null };
    },

    async growth(days: number, interval: "day" | "week") {
      const { rows: series } = await db.execute(sql`
        with bounds as (
          select ${today} - (${days}::int - 1) as first_day, ${today} as last_day
        ), events(user_id, stamp, kind) as (
          select id, created_at, 'signup' from users
          union all select user_id, stamp, 'activation' from (${firstRead}) reads
          union all select user_id, stamp, 'active' from (${activity}) activity
        ), counts as (
          select date_trunc(${interval}, stamp at time zone 'UTC') as start,
            count(*) filter (where kind='signup')::int as signups,
            count(*) filter (where kind='activation')::int as activations,
            count(distinct user_id) filter (where kind='active')::int as active
          from events cross join bounds where stamp between (first_day::timestamp at time zone 'UTC') and now()
          group by 1
        )
        select to_char(bucket,'YYYY-MM-DD') as start, coalesce(signups,0) as signups,
          coalesce(activations,0) as activations, coalesce(active,0) as "activeUsers"
        from bounds cross join lateral generate_series(date_trunc(${interval}, first_day::timestamp),
          last_day::timestamp, ${interval === "week" ? "1 week" : "1 day"}::interval) bucket
        left join counts on counts.start=bucket order by bucket`);
      return { days, interval, series };
    },

    contentHealth() {
      return db.transaction(
        async (tx) => {
          const {
            rows: [totals],
          } = await tx.execute(sql`select ${tracksByVisibility} as "tracksByVisibility",
          (select count(*)::int from audit_runs) as "auditRuns",
          (select json_build_object('issued',count(*),'redeemed',count(redeemed_at)) from invite_codes) as "inviteCodes"`);
          const { rows: topTopics } = await tx.execute(sql`
          select case when bool_or(t.visibility in ('public','invite')) then p.title end as title,
            count(distinct e.user_id)::int as learners
          from topics p join track_topics tt on tt.topic_id=p.id
          join tracks t on t.id=tt.track_id
          left join enrollments e on e.track_id=t.id and e.left_at is null and e.revoked_at is null
          group by p.id having count(e.user_id)>0
          order by learners desc, title asc nulls last, p.id limit 10`);
          return { ...totals, audits: await blockAuditCounts(tx), topTopics };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
