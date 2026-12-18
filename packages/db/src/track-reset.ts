import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { workspaceTrack } from "./enrollment.ts";
import type { Connection } from "./index.ts";
import type { Transaction } from "./owned.ts";
import {
  exerciseAttempts,
  trackExerciseOutcomes,
  grillSessions,
  lessonProgress,
  quizAttempts,
  reviewItems,
  reviewResults,
  topicMastery,
  topicOpens,
} from "./schema.ts";

// An Enrollment remains in Author Analytics after the learner leaves. Use its
// memberships only for collision detection, never to expose the other Track.
function workspace(userId: string) {
  return sql`select id from tracks where user_id=${userId}
    union select track_id from enrollments where user_id=${userId}`;
}

// Acquire the parents before taking the final READ COMMITTED snapshot. New children
// need FK key-share locks. Existing learning writes lock the Topic, Session or Question.
// Do not wait behind an in-flight edit and then delete its result.
async function lockScope(tx: Transaction, userId: string, trackId: string) {
  await tx.execute(sql`select id from users where id=${userId} for update nowait`);
  await tx.execute(sql`select id from enrollments where user_id=${userId} for share nowait`);
  const scope = workspace(userId);
  await tx.execute(sql`select id from tracks where id in (${scope}) for update nowait`);
  await tx.execute(sql`select id from track_topics where track_id in (${scope}) for share nowait`);
  // Guard slug changes in the comparison set. Only the target Topics and their
  // personal anchors need exclusive locks against study and Lesson writes.
  await tx.execute(sql`select id from topics where user_id=${userId} or id in
    (select topic_id from track_topics where track_id in (${scope})) for share nowait`);
  const members = sql`select topic_id from track_topics where track_id=${trackId} and track_id in (${scope})`;
  await tx.execute(sql`select id from topics where id in (${members}) or
    (user_id=${userId} and slug in (select slug from topics where id in (${members}))) for update nowait`);
  await tx.execute(sql`select id from lessons where topic_id in (${members}) for share nowait`);
  const sessions = sql`select id from grill_sessions where user_id=${userId} and track_id=${trackId}`;
  await tx.execute(sql`${sessions} for update nowait`);
  await tx.execute(sql`select id from grill_questions where user_id=${userId}
    and session_id in (${sessions}) for update nowait`);
}

// NOWAIT could not take the reset locks. The approved snapshot was not checked
// and may still be valid, so a caller retries instead of treating it as stale.
export const trackResetBusy = { busy: true } as const;

export function isTrackResetBusy(result: unknown): result is typeof trackResetBusy {
  return !!result && typeof result === "object" && "busy" in result && result.busy === true;
}

function lockNotAvailable(error: unknown) {
  const cause = error instanceof Error ? error.cause : undefined;
  return [error, cause].some(
    (item) => !!item && typeof item === "object" && "code" in item && item.code === "55P03",
  );
}

const anchorTables = [
  ["mastery", topicMastery],
  ["unlocks", topicOpens],
  ["scheduledReviews", reviewItems],
  ["reviewResults", reviewResults],
] as const;

function emptyCounts() {
  return {
    reads: 0,
    lessonQuizzes: 0,
    practiceQuizzes: 0,
    reasks: 0,
    exercises: 0,
    mastery: 0,
    unlocks: 0,
    scheduledReviews: 0,
    reviewResults: 0,
    grills: 0,
    questions: 0,
  };
}
type Category = keyof ReturnType<typeof emptyCounts> | "outcome";
type Conflict =
  | "shared_topic"
  | "shared_slug"
  | "standalone"
  | "earlier_progress"
  | "exercise_context"
  | "grill_context";

async function inspect(tx: Transaction, userId: string, trackId: string) {
  const [target] = await workspaceTrack(tx, userId, trackId);
  if (!target) return;
  const track = {
    id: target.id,
    title: target.title,
    slug: target.slug,
    enrolled: target.enrolled,
  };
  const [learner] = (
    await tx.execute<{ id: string; handle: string; version: string }>(sql`
    select u.id,u.handle, t.xmin::text || coalesce('/' || e.id || '/' || e.xmin::text,'') as version
    from users u join tracks t on t.id=${track.id}
    left join enrollments e on e.track_id=t.id and e.user_id=u.id
    where u.id=${userId} and (t.user_id=u.id or (e.id is not null and e.left_at is null))
  `)
  ).rows;
  if (!learner) return;

  const scope = sql`members as (
    select t.id,t.slug,a.id anchor,greatest(m.created_at,e.created_at) since,
      m.id || '/' || m.xmin::text || '/' || t.xmin::text || '/' || coalesce(a.id || '/' || a.xmin::text,'') version,
      a.created_at < greatest(m.created_at,e.created_at) and t.user_id<>${userId} preexisting
    from track_topics m join topics t on t.user_id=m.user_id and t.id=m.topic_id
    left join topics a on a.user_id=${userId} and a.slug=t.slug
    left join enrollments e on e.user_id=${userId} and e.track_id=m.track_id
    where m.track_id=${track.id} and (m.user_id=${userId} or (e.id is not null and e.left_at is null))
  ), material as (
    select l.id,m.slug,m.since,l.xmin::text version from members m join lessons l on l.topic_id=m.id
  )`;
  const { rows: conflicts } = await tx.execute<{ reason: Conflict; slug: string | null }>(sql`
    with ${scope}
    select case when t.id=m.id then 'shared_topic' else 'shared_slug' end reason,m.slug
    from members m join topics t using(slug) join track_topics tt on tt.topic_id=t.id
    where tt.track_id<>${track.id} and tt.track_id in (${workspace(userId)})
    union select 'standalone',m.slug from members m where m.preexisting or exists (
      select 1 from topics t join lessons l on l.topic_id=t.id
      where t.slug=m.slug and t.id<>m.id and (t.user_id=${userId}
        or exists(select 1 from lesson_progress p where p.user_id=${userId} and p.lesson_id=l.id)
        or exists(select 1 from quiz_attempts q where q.user_id=${userId} and q.lesson_id=l.id)
        or exists(select 1 from exercise_attempts x where x.user_id=${userId} and x.lesson_id=l.id)))
    union select 'exercise_context',l.slug from exercise_attempts x left join material l on l.id=x.lesson_id
      where x.user_id=${userId} and x.exercise_id is null and ((x.track_id=${track.id} and l.id is null)
        or (l.id is not null and x.track_id is distinct from ${track.id}::uuid))
    union select 'grill_context',m.slug from grill_sessions s
      join grill_questions q on q.user_id=s.user_id and q.session_id=s.id
      left join members m on m.anchor=q.topic_id
      where s.user_id=${userId} and ((s.track_id=${track.id} and m.id is null)
        or (m.id is not null and s.track_id is distinct from ${track.id}::uuid))
    order by 1,2
  `);

  // No answers, grades or free text enter a preview. A row's xmin changes even
  // when an edit leaves all counts unchanged. Include membership and content too.
  const { rows } = await tx.execute<{
    kind: Category | "topic" | "lesson";
    id: string;
    version: string;
    earlier: string | null;
  }>(sql`with ${scope}, quizzes as (
    select q.id,q.xmin::text version,q.context,l.slug,l.since,q.created_at
    from quiz_attempts q join material l on l.id=q.lesson_id where q.user_id=${userId}
  )
  select 'topic' kind,id::text,version,null::text earlier from members
  union all select 'lesson',id::text,version,null from material
  union all select 'reads',p.id::text,p.xmin::text,case when p.created_at<l.since then l.slug end
    from lesson_progress p join material l on l.id=p.lesson_id where p.user_id=${userId}
  union all select case when context='practice' then 'practiceQuizzes' else 'lessonQuizzes' end,
    id::text,version,case when created_at<since then slug end from quizzes
  union all select 'reasks',q.id || '/' || r.question_index,r.xmin::text,null
    from quiz_reasks r join quizzes q on q.id=r.attempt_id where r.user_id=${userId}
  union all select 'exercises',x.id::text,x.xmin::text,case when x.created_at<l.since then l.slug end
    from exercise_attempts x join material l on l.id=x.lesson_id where x.user_id=${userId}
  union all select 'exercises',x.id::text,x.xmin::text,null from exercise_attempts x
    where x.user_id=${userId} and x.exercise_id is not null and x.track_id=${track.id}
  union all select 'outcome',o.id::text,o.xmin::text,null from track_exercise_outcomes o
    join track_exercises x on x.id=o.exercise_id where o.user_id=${userId} and x.track_id=${track.id}
  ${sql.join(
    anchorTables.map(([kind, table]) => {
      return sql`union all select ${kind},r.id::text,r.xmin::text,
      case when r.created_at<m.since then m.slug end
      from ${table} r join members m on m.anchor=r.topic_id where r.user_id=${userId}`;
    }),
    sql` `,
  )}
  union all select 'grills',s.id::text,s.xmin::text,null from grill_sessions s
    where s.user_id=${userId} and s.track_id=${track.id}
  union all select 'questions',q.id::text,q.xmin::text,case when q.created_at<m.since then m.slug end
    from grill_questions q join grill_sessions s on s.id=q.session_id and s.user_id=q.user_id
    left join members m on m.anchor=q.topic_id where q.user_id=${userId} and s.track_id=${track.id}
  order by 1,2`);

  const counts = emptyCounts();
  const earlier = new Set<string>();
  for (const { kind, earlier: slug } of rows) {
    if (kind !== "topic" && kind !== "lesson" && kind !== "outcome") counts[kind]++;
    if (slug) earlier.add(slug);
  }
  for (const slug of earlier) conflicts.push({ reason: "earlier_progress", slug });
  const status = conflicts.length
    ? "blocked"
    : Object.values(counts).some(Boolean)
      ? "ready"
      : "empty";
  const impact = { learner: learner.handle, track, counts, conflicts, status } as const;
  const snapshot = createHash("sha256")
    .update(JSON.stringify([learner.id, learner.version, impact, rows]))
    .digest("base64url");
  return { impact, snapshot, rows };
}

export function resetsForUser(db: Connection, userId: string) {
  return {
    previewTrackReset(trackId: string) {
      return db.transaction(
        async (tx) => {
          const plan = await inspect(tx, userId, trackId);
          return plan && { impact: plan.impact, snapshot: plan.snapshot };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    async resetTrackProgress(trackId: string, snapshot: string, expiresAt: number) {
      try {
        return await db.transaction(async (tx) => {
          await lockScope(tx, userId, trackId);
          const plan = await inspect(tx, userId, trackId);
          if (
            plan?.impact.status !== "ready" ||
            plan.snapshot !== snapshot ||
            !(Date.now() < expiresAt)
          )
            return;
          // Only ever delete the reviewed IDs. Quiz Reasks and Grill Questions
          // cascade through their composite learner keys, including pending judgments.
          const ids = (...kinds: Category[]) =>
            plan.rows.filter((r) => kinds.some((k) => k === r.kind)).map((r) => r.id);
          for (const [table, selected] of [
            [grillSessions, ids("grills")],
            ...anchorTables.map(([kind, table]) => [table, ids(kind)] as const),
            [exerciseAttempts, ids("exercises")],
            [trackExerciseOutcomes, ids("outcome")],
            [quizAttempts, ids("lessonQuizzes", "practiceQuizzes")],
            [lessonProgress, ids("reads")],
          ] as const) {
            if (!selected.length) continue;
            const result = await tx
              .delete(table)
              .where(
                and(eq(table.userId, userId), sql`${table.id}=any(${sql.param(selected)}::uuid[])`),
              );
            if (result.rowCount !== selected.length) throw new Error("Reset scope changed");
          }
          return plan.impact.track;
        });
      } catch (error) {
        // Expiry, a snapshot mismatch and a plan that is no longer ready return
        // undefined above. A lock miss is a different, retryable outcome.
        if (lockNotAvailable(error)) return trackResetBusy;
        throw error;
      }
    },
  };
}
