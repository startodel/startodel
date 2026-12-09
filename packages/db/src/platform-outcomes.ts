import { sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { activity, includedUsers, periodStart } from "./platform-report-sql.ts";

export async function learningOutcomes(
  db: Connection,
  days: number,
  ownerIds: string[],
  excludeOwners: boolean,
) {
  const included = includedUsers(ownerIds, excludeOwners);
  const window = sql`between ${periodStart({ days })} and now()`;
  const { rows } = await db.execute(sql`
    with attempts as (
      select date_trunc('week', q.created_at at time zone 'UTC') as week,
        jsonb_array_length(q.answers) + r.reasks as answers, q.correct, q.total, r.reasks, r.reasks_correct
      from quiz_attempts q cross join lateral (
        select count(*) as reasks, count(*) filter (where correct) as reasks_correct
        from quiz_reasks where user_id=q.user_id and attempt_id=q.id
      ) r where ${included(sql`q.user_id`)} and q.created_at ${window}
    ), quiz_counts as (
      select to_char(week,'YYYY-MM-DD') as start, count(*) as attempts, coalesce(sum(answers),0) as answers,
        coalesce(sum(correct),0) as correct, coalesce(sum(total),0) as total,
        sum(correct)::float8 / nullif(sum(total),0) as "accuracyRate",
        coalesce(sum(reasks),0) as reasks, coalesce(sum(reasks_correct),0) as "reasksCorrect"
      from attempts group by grouping sets ((),(week))
    ), cohort as (
      select id, (created_at at time zone 'UTC')::date as signup from users
      where ${included(sql`id`)} and created_at ${window}
    ), returns as (
      select c.id, (now() at time zone 'UTC')::date - c.signup as age,
        min((e.stamp at time zone 'UTC')::date - c.signup) as first_return_day
      from cohort c left join (${activity}) e on e.user_id=c.id
        and e.stamp >= ((c.signup+1)::timestamp at time zone 'UTC')
        and e.stamp < ((c.signup+31)::timestamp at time zone 'UTC') and e.stamp <= now()
      group by c.id, c.signup
    ), horizons as (
      select label, count(r.id) as eligible, count(r.id) filter (where first_return_day <= n) as returned
      from (values ('day1',1),('within7Days',7),('within30Days',30)) h(label,n)
      left join returns r on r.age >= n group by label
    )
    select json_build_object(
        'overall',(select to_jsonb(q)-'start' from quiz_counts q where start is null),
        'byWeek',array(select row_to_json(q) from quiz_counts q where start is not null order by start)
      ) as quiz,
      (select json_build_object('attempts',count(*), 'byAssessment', json_build_object(
        'got-it',count(*) filter (where assessment='got-it'), 'partly',count(*) filter (where assessment='partly'),
        'not-yet',count(*) filter (where assessment='not-yet'), 'unassessed',count(*) filter (where assessment is null)))
        from exercise_attempts where ${included()} and created_at ${window}) as exercises,
      (select json_build_object('learners',count(distinct user_id), 'byLevel', json_build_object(
        '0',count(*) filter (where level=0), '1',count(*) filter (where level=1), '2',count(*) filter (where level=2),
        '3',count(*) filter (where level=3), '4',count(*) filter (where level=4)))
        from topic_mastery where ${included()}) as mastery,
      (select json_build_object('items',count(*), 'due',count(*) filter (where due_at <= now()),
        'overdue',count(*) filter (where due_at < now() - interval '24 hours'),
        'done',(select json_build_object('strong',count(*) filter (where verdict='strong'),
          'partial',count(*) filter (where verdict='partial'), 'weak',count(*) filter (where verdict='weak'))
          from review_results where ${included()} and created_at ${window}))
        from review_items where ${included()}) as reviews,
      (select json_object_agg(label,json_build_object('eligible',eligible,'returned',returned,
        'returnRate',returned::float8/nullif(eligible,0))) from horizons) as "return"`);
  return { ownersExcluded: excludeOwners, days, ...rows[0] };
}
