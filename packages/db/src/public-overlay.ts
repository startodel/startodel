import { QUIZ_PASS_DENOMINATOR, QUIZ_PASS_NUMERATOR, type PublicOverlay } from "@startodel/core";
import { sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { utcString } from "./platform-report-sql.ts";

export async function publicOverlayActivity(db: Connection): Promise<PublicOverlay> {
  const day = sql`between now() - interval '24 hours' and now()`;
  const week = sql`between now() - interval '7 days' and now()`;
  const recent = sql`between now() - interval '30 minutes' and now()`;
  const {
    rows: [snapshot],
  } = await db.execute<PublicOverlay>(sql`
    with actions(user_id, at, completed) as (
      select user_id, read_at, true from lesson_progress where read_at ${day}
      union all select user_id, created_at, true from quiz_attempts where created_at ${day}
      -- Revealing a solution creates solved-with-help without a successful attempt.
      union all select user_id, updated_at, outcome = 'solved' from track_exercise_outcomes where updated_at ${day}
      union all select user_id, created_at, false from exercise_attempts where created_at ${recent}
      union all select user_id, answered_at, false from grill_questions where answered_at ${recent}
      union all select user_id, created_at, false from enrollments where created_at ${recent}
    ), public_topics as (
      -- A lesson receipt has no originating Track ID. Only all-public membership
      -- permits titles; mixed and unattached topics use the private projection.
      select tt.topic_id, (array_agg(t.title order by t.id))[1] as title
      from track_topics tt join tracks t on t.id = tt.track_id
      group by tt.topic_id having bool_and(t.visibility = 'public')
    ), events(kind, event_id, actor, track_title, item_title, detail, at, is_private) as (
      select 'lesson_read', r.id, r.user_id, t.title, case when t.topic_id is not null then l.title end,
        null::text, r.read_at, t.topic_id is null
      from lesson_progress r join lessons l on l.id = r.lesson_id
      left join public_topics t on t.topic_id = l.topic_id where r.read_at ${week}
      union all
      select 'quiz_passed', q.id, q.user_id, t.title, case when t.topic_id is not null then l.title end,
        concat(q.correct, '/', q.total), q.created_at, t.topic_id is null
      from quiz_attempts q join lessons l on l.id = q.lesson_id left join public_topics t on t.topic_id = l.topic_id
      where q.created_at ${week} and q.total > 0 and q.correct <= q.total
        and q.correct::bigint * ${QUIZ_PASS_DENOMINATOR} >= q.total::bigint * ${QUIZ_PASS_NUMERATOR}
      union all
      select 'exercise_solved', o.id, o.user_id, case when t.visibility = 'public' then t.title end,
        case when t.visibility = 'public' then coalesce(x.body->>'title', x.body#>>'{statement,goal}') end,
        null, o.updated_at, t.visibility <> 'public'
      from track_exercise_outcomes o join track_exercises x on x.id = o.exercise_id
      join tracks t on t.id = x.track_id where o.outcome = 'solved' and o.updated_at ${week}
      union all
      select 'track_joined', e.id, e.user_id, case when t.visibility = 'public' then t.title end,
        null, null, e.created_at, t.visibility <> 'public'
      from enrollments e join tracks t on t.id = e.track_id where e.created_at ${week}
      union all
      select 'new_learner', u.id, u.id, null, null, null, u.created_at, false from users u where u.created_at ${week}
    ), latest as (
      select * from events order by at desc, kind, event_id limit 8
    )
    select ${utcString(sql`now()`)} as "generatedAt",
      (select json_build_object(
        'onlineNow', count(distinct user_id) filter (where at ${recent}),
        'newcomers24h', (select count(*) from users where created_at ${day}),
        'completions24h', count(*) filter (where completed)
      ) from actions) as metrics,
      array(select json_build_object(
        'id', encode(sha256(convert_to(e.kind || ':' || e.event_id::text, 'UTF8')), 'hex'),
        'kind', e.kind, 'handle', case when p.public_profile_enabled and
          (not e.is_private or p.include_private_activity) and
          (e.kind = 'new_learner' or p.show_learning_progress or p.show_activity_heatmap) then u.handle end,
        'trackTitle', e.track_title, 'itemTitle', e.item_title, 'detail', e.detail, 'at', ${utcString(sql`e.at`)}
      ) from latest e join users u on u.id = e.actor left join profiles p on p.user_id = e.actor
        order by e.at desc, e.kind, e.event_id) as feed
  `);
  return snapshot!;
}
