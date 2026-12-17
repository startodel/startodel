import { and, eq, sql } from "drizzle-orm";
import { checkRevision } from "./content-write.ts";
import type { Transaction } from "./owned.ts";
import { lessons } from "./schema.ts";

export type DeleteProgressOptions = {
  expectedRevision?: number;
  confirmDeleteProgress?: boolean;
};

// The caller has locked the owned target and ruled out Track Exercise links.
export async function assertProgressDeletion(
  tx: Transaction,
  userId: string,
  entity: "Lesson" | "Topic",
  target: { id: string; revision: number },
  { expectedRevision, confirmDeleteProgress = false }: DeleteProgressOptions = {},
) {
  checkRevision(entity, target, expectedRevision);
  if (confirmDeleteProgress === true && expectedRevision !== undefined) return;

  const { id } = target;
  if (entity === "Topic") {
    // Enrolled learners lock their own Topic for Mastery. Wait for writes on the
    // author's Lessons too, then count in a new statement to see their commits.
    await tx
      .select({ id: lessons.id })
      .from(lessons)
      .where(and(eq(lessons.userId, userId), eq(lessons.topicId, id)))
      .orderBy(lessons.id)
      .for("update");
  }

  // Follow the cascading foreign keys, including the Owner's own records.
  // A learner's separate Topic with the same slug survives this deletion.
  const topic = sql`user_id = ${userId} and topic_id = ${id}`;
  const topicRows =
    entity === "Topic"
      ? sql`
    union all select 'Topic Mastery', user_id from topic_mastery where ${topic}
    union all select 'ReviewItems', user_id from review_items where ${topic}
    union all select 'Review Results', user_id from review_results where ${topic}
    union all select 'soft-lock opens', user_id from topic_opens where ${topic}
    union all select 'Grill Questions', user_id from grill_questions where ${topic}`
      : sql``;
  const {
    rows: [total, ...kinds],
  } = await tx.execute<{
    kind: string | null;
    count: number;
    learners: number;
  }>(sql`
    with targets as (
      select user_id as lesson_owner_id, id as lesson_id from lessons
      where user_id = ${userId} and ${entity === "Lesson" ? sql`id` : sql`topic_id`} = ${id}
    ), attempts as (
      select user_id, id as attempt_id from quiz_attempts join targets using (lesson_owner_id, lesson_id)
    ), history as (
      select 'Lesson Progress' as kind, user_id from lesson_progress join targets using (lesson_owner_id, lesson_id)
      union all select 'Quiz Attempts', user_id from attempts
      union all select 'Quiz Re-asks', user_id from quiz_reasks join attempts using (user_id, attempt_id)
      union all select 'Exercise Attempts', user_id from exercise_attempts join targets using (lesson_owner_id, lesson_id)
      union all select 'Flags', f.user_id from lesson_flags f join targets t
        on f.track_owner_id = t.lesson_owner_id and f.lesson_id = t.lesson_id
      ${topicRows}
    )
    select kind, count(*)::int as count, count(distinct user_id)::int as learners
    from history group by grouping sets ((), (kind)) order by kind nulls first`);
  if (!total!.learners) return;

  const counts = kinds.map(({ kind, count }) => `${kind}: ${count}`).join(", ");
  const tool = entity === "Lesson" ? "delete_lesson" : "delete_topic";
  const source = entity === "Lesson" ? "get_track_content" : "get_topic or get_track_content";
  throw new RangeError(
    `${entity} ${id} has data for ${total!.learners} learner${total!.learners === 1 ? "" : "s"} (${counts}). ` +
      "To keep history, edit the Lesson or use move_lesson. " +
      `Only after the author confirms losing this data, repeat ${tool} with confirmDeleteProgress: true and the current expectedRevision from ${source}.`,
  );
}

export type DeleteTrackOptions = {
  expectedRevision?: number;
  confirmDeleteTrack?: boolean;
};

// The caller holds FOR UPDATE on the owned Track. Count before detaching anything.
export async function assertTrackDeletion(
  tx: Transaction,
  ownerId: string,
  track: { id: string; revision: number },
  { expectedRevision, confirmDeleteTrack = false }: DeleteTrackOptions = {},
) {
  checkRevision("Track", track, expectedRevision);
  if (confirmDeleteTrack === true && expectedRevision !== undefined) return;

  const id = track.id;
  const {
    rows: [counts],
  } = await tx.execute<{
    learners: number;
    enrollments: number;
    exercises: number;
    attempts: number;
    attempters: number;
    outcomes: number;
    flags: number;
  }>(sql`
    with exercises as (
      select id from track_exercises where user_id = ${ownerId} and track_id = ${id}
    ), history(kind, learner) as (
      select 'enrollment', user_id from enrollments where track_id = ${id}
      union all select 'attempt', user_id from exercise_attempts
        where track_owner_id = ${ownerId} and track_id = ${id} and exercise_id is not null
      union all select 'outcome', user_id from track_exercise_outcomes
        where exercise_owner_id = ${ownerId} and exercise_id in (select id from exercises)
      union all select 'flag', user_id from lesson_flags
        where track_owner_id = ${ownerId} and track_id = ${id}
    )
    select count(distinct learner)::int as learners,
      count(*) filter (where kind = 'enrollment')::int as enrollments,
      (select count(*)::int from exercises) as exercises,
      count(*) filter (where kind = 'attempt')::int as attempts,
      count(distinct learner) filter (where kind = 'attempt')::int as attempters,
      count(*) filter (where kind = 'outcome')::int as outcomes,
      count(*) filter (where kind = 'flag')::int as flags from history`);
  const { learners, enrollments, exercises, attempts, attempters, outcomes, flags } = counts!;
  if (!enrollments && !attempts && !flags) return;
  const learnerCount = (n: number) => `${n} learner${n === 1 ? "" : "s"}`;
  const kinds = [
    enrollments && `Enrollments: ${enrollments}`,
    exercises && `Track Exercises: ${exercises}`,
    attempts && `Exercise Attempts: ${attempts} from ${learnerCount(attempters)}`,
    outcomes && `Exercise outcomes: ${outcomes}`,
    flags && `Flags: ${flags}`,
  ]
    .filter(Boolean)
    .join(", ");
  throw new RangeError(
    `Track ${id} has data for ${learnerCount(learners)} (${kinds}). ` +
      "Deleting it removes its Enrollments, Exercises, Attempts, outcomes and Flags. " +
      "Only after the author confirms losing this data, repeat delete_track with confirmDeleteTrack: true " +
      "and the current expectedRevision from get_track or get_track_content.",
  );
}
