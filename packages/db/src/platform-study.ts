import { sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { includedUsers, periodStart, utcString } from "./platform-report-sql.ts";

// A Lesson read is one retained receipt. Quiz Attempts follow the Lesson across Tracks.
// Exercise Attempts can also name the specific Track where the learner submitted them.
// A current attempt spans all prerequisite Topics, but only its first distinct Topic carries
// its Track-level count. All of those Topics belong to the named Track by foreign key.
const study = sql`select r.user_id, l.topic_id, null::uuid as track_id, r.read_at as stamp,
    1 as reads, 0 as quizzes, 0 as exercises, 0 as track_exercises, 0 as correct, 0 as total
  from lesson_progress r join lessons l on l.id=r.lesson_id where r.read_at is not null
  union all
  select q.user_id, l.topic_id, null, q.created_at, 0, 1, 0, 0, q.correct, q.total
  from quiz_attempts q join lessons l on l.id=q.lesson_id
  union all
  select a.user_id, l.topic_id, a.track_id, a.created_at, 0, 0, 1, 1, 0, 0
  from exercise_attempts a join lessons l on l.id=a.lesson_id where a.exercise_id is null
  union all
  select a.user_id, x.topic_id, a.track_id, a.created_at, 0, 0, 1, x.track_count, 0, 0
  from exercise_attempts a cross join lateral (
    select topic_id, (row_number() over (order by topic_id)=1)::int as track_count
    from track_exercise_lessons where exercise_id=a.exercise_id and kind='unlockedBy'
    group by topic_id
  ) x where a.exercise_id is not null`;

export async function topStudyTopics(db: Connection, included: ReturnType<typeof includedUsers>) {
  const { rows } = await db.execute(sql`
    select case when exists (
        select 1 from track_topics tt join tracks t on t.id=tt.track_id
        where tt.topic_id=p.id and t.visibility in ('public','invite')
      ) then p.title end as title,
      count(distinct e.user_id)::int as learners, sum(e.reads)::int as "lessonReads",
      sum(e.quizzes+e.exercises)::int as attempts
    from (${study}) e join topics p on p.id=e.topic_id
    where ${included(sql`e.user_id`)}
    group by p.id order by learners desc, "lessonReads" desc, attempts desc, p.id limit 10`);
  return rows;
}

export async function learnerStudy(
  db: Connection,
  days: number,
  limit: number,
  ownerIds: string[],
  excludeOwners: boolean,
) {
  const included = includedUsers(ownerIds, excludeOwners);
  const { rows } = await db.execute(sql`
    with relations as (
      select user_id, id as track_id, 'authored' as relation, false as left_track, false as revoked from tracks
      where ${included()}
      union all
      select user_id, track_id, 'enrolled', left_at is not null, revoked_at is not null from enrollments
      where ${included()}
    ), studied as (
      select e.user_id, e.topic_id, e.track_id, sum(reads) as reads, sum(quizzes) as quizzes,
        sum(track_exercises) as exercises, sum(correct) as correct, sum(total) as total, max(stamp) as latest
      from (${study}) e
      where ${included(sql`e.user_id`)} and stamp between ${periodStart({ days })} and now()
      group by e.user_id, e.topic_id, e.track_id
    ), topic_counts as (
      select r.user_id, r.track_id, tt.topic_id, sum(s.reads) as reads, sum(s.quizzes) as quizzes,
        sum(s.exercises) as exercises, sum(s.correct) as correct, sum(s.total) as total, max(s.latest) as latest
      from relations r join track_topics tt on tt.track_id=r.track_id
      join studied s on s.user_id=r.user_id and s.topic_id=tt.topic_id and (s.track_id is null or s.track_id=r.track_id)
      group by r.user_id, r.track_id, tt.topic_id
    ), ranked as (
      select r.*, u.created_at as signup, max(c.latest) as latest,
        coalesce(sum(c.reads),0) as reads, coalesce(sum(c.quizzes),0) as quizzes,
        coalesce(sum(c.exercises),0) as exercises, coalesce(sum(c.correct),0) as correct, coalesce(sum(c.total),0) as total
      from relations r join users u on u.id=r.user_id left join topic_counts c using(user_id,track_id)
      group by r.user_id, r.track_id, r.relation, r.left_track, r.revoked, u.created_at
      order by latest desc nulls last, signup, r.user_id, r.track_id limit ${limit}
    )
    select json_build_object(
        'withActivity', (select count(distinct user_id) from studied),
        'enrolledWithoutActivity', (select count(distinct r.user_id) from relations r where relation='enrolled'
          and not exists (select 1 from studied s where s.user_id=r.user_id))
      ) as learners,
      array(select row_to_json(study_row) from (
        select dense_rank() over (order by r.signup, r.user_id) as learner, r.relation,
          r.left_track as "left", r.revoked, t.visibility,
          case when t.visibility in ('public','invite') then t.title end as title,
          (select count(*) from track_topics where track_id=t.id) as "topicCount",
          (select count(*) from track_topics tt join lessons l on l.topic_id=tt.topic_id where tt.track_id=t.id) as "lessonCount",
          r.reads as "lessonsRead", r.quizzes as "quizAttempts", r.correct, r.total, r.exercises as "exerciseAttempts",
          ${utcString(sql`r.latest`)} as "lastActivityAt",
          array(select json_build_object('title',case when t.visibility in ('public','invite') then p.title end,
              'lessonsRead',c.reads,'quizAttempts',c.quizzes,'lastActivityAt',${utcString(sql`c.latest`)})
            from topic_counts c join topics p on p.id=c.topic_id where c.user_id=r.user_id and c.track_id=t.id
            order by c.latest desc, c.topic_id) as topics
        from ranked r join tracks t on t.id=r.track_id order by r.latest desc nulls last, r.signup, r.user_id, r.track_id
      ) study_row) as tracks`);
  return { ownersExcluded: excludeOwners, days, ...rows[0] };
}
