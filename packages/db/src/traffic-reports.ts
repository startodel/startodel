import { sql } from "drizzle-orm";
import {
  includedUsers,
  periodStart,
  rate,
  utcString,
  type ReportPeriod,
} from "./platform-report-sql.ts";
import type { Connection } from "./index.ts";

const collectedSince = utcString(sql`(select collected_since from traffic_state)`);
const day = sql`(created_at at time zone 'UTC')::date`;
const uniqueVisitor = sql`distinct (${day}, visitor_hash)`;
const counts = sql`count(*)::int as visits, count(${uniqueVisitor})::int as visitors`;

const lastWeek = sql`where created_at >= now() - interval '168 hours'`;
export const trafficOverview = sql`(select json_build_object(
    'collectedSince', ${collectedSince},
    'visits7d', count(*) filter (${lastWeek}),
    'visitors7d', count(${uniqueVisitor}) filter (${lastWeek}),
    'visits30d', count(*), 'visitors30d', count(${uniqueVisitor})
  ) from page_visits where created_at between now() - interval '720 hours' and now())`;

const milestones = ["visitors", "signedUp", "agentConnected", "firstTrack", "activated"] as const;
type Counts = Record<(typeof milestones)[number], number>;

function steps(counts: Counts) {
  return milestones.map((step, i) => {
    const previous = i ? counts[milestones[i - 1]!] : 0;
    return {
      step,
      count: counts[step],
      rateFromPrevious: rate(counts[step], previous),
    };
  });
}

export function trafficReports(db: Connection, ownerIds: string[], siteHosts: string[]) {
  const source = sql`coalesce('utm:' || utm_source,
    case when referrer_host <> all(${sql.param(siteHosts)}::text[]) then 'referrer:' || referrer_host end, 'direct')`;
  return {
    async traffic(period: ReportPeriod, interval: "day" | "week", limit: number) {
      const { rows } = await db.execute(sql`
        with visits as (
          select created_at, visitor_hash, path, device, ${source} as source,
            to_char(date_trunc(${interval}, created_at at time zone 'UTC'), 'YYYY-MM-DD') as start
          from page_visits where created_at between ${periodStart(period)} and now()
        )
        select ${collectedSince} as "collectedSince", ${counts},
          array(select row_to_json(s) from (
            select source, ${counts} from visits group by source order by visits desc, source
          ) s) as "bySource",
          array(select row_to_json(p) from (
            select path, ${counts} from visits group by path order by visits desc, path limit ${limit}
          ) p) as "byLanding",
          array(select row_to_json(d) from (
            select device, ${counts} from visits group by device order by visits desc, device
          ) d) as "byDevice",
          array(select row_to_json(b) from (
            select start, ${counts} from visits group by start order by start
          ) b) as series
        from visits`);
      return {
        ownersExcluded: false,
        ...rows[0],
        note: "Visits before collectedSince were not collected. Individual visits are retained for 13 months.",
      };
    },

    async acquisitionFunnel({
      excludeOwners,
      ...period
    }: ReportPeriod & { excludeOwners: boolean }) {
      const included = includedUsers(ownerIds, excludeOwners);
      const start = sql`(select greatest(collected_since, ${periodStart(period)}) from traffic_state)`;
      const { rows } = await db.execute<
        Counts & {
          source: string | null;
          collectedSince: string | null;
          periodStart: string | null;
        }
      >(sql`
        with first_touches as (
          select distinct on (${day}, visitor_hash) ${source} as source
          from page_visits where created_at between ${start} and now()
          order by ${day}, visitor_hash, created_at, id
        ), cohort as (
          select case when s.user_id is null then 'unattributed' else ${source} end as source,
            (exists (select 1 from mcp_tokens where user_id=u.id)
              or exists (select 1 from oauth_connections where user_id=u.id)) as connected,
            (exists (select 1 from tracks where user_id=u.id)
              or exists (select 1 from enrollments where user_id=u.id)) as has_track,
            exists (select 1 from lesson_progress where user_id=u.id and read_at is not null) as activated
          from users u left join signup_sources s on s.user_id=u.id
          where ${included(sql`u.id`)} and u.created_at between ${start} and now()
        ), sources as (
          select source, count(*) as visitors, 0 as signups, 0 as connected, 0 as tracks, 0 as reads
          from first_touches group by source
          union all
          select source, 0, count(*), count(*) filter (where connected),
            count(*) filter (where connected and has_track), count(*) filter (where connected and has_track and activated)
          from cohort group by source
        )
        select source, ${utcString(start)} as "periodStart", ${collectedSince} as "collectedSince", coalesce(sum(visitors),0)::int as visitors,
          coalesce(sum(signups),0)::int as "signedUp", coalesce(sum(connected),0)::int as "agentConnected",
          coalesce(sum(tracks),0)::int as "firstTrack", coalesce(sum(reads),0)::int as "activated"
        from sources group by grouping sets ((),(source)) order by source nulls first`);
      const [total, ...groups] = rows;
      return {
        ownersExcluded: excludeOwners,
        collectedSince: total!.collectedSince,
        periodStart: total!.periodStart,
        overallRate: rate(total!.activated, total!.visitors),
        steps: steps(total!),
        bySource: groups.map((row) => ({
          source: row.source,
          overallRate: rate(row.activated, row.visitors),
          steps: steps(row),
        })),
      };
    },
  };
}
