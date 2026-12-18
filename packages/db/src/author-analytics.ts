import {
  isTopicComplete,
  studyOrder,
  type StoredExercise,
  type ExerciseAssessment,
  type ExerciseAssessmentMethod,
  type QuizConfidence,
} from "@startodel/core";
import { sql, type SQL } from "drizzle-orm";
import { exerciseVersion } from "./exercises.ts";
import type { Connection } from "./index.ts";
import { ownedCatalogRow, type CatalogKey } from "./owned.ts";
import { tracks } from "./schema.ts";

async function sourceTrack(db: Connection, author: string, key: CatalogKey) {
  const [source] = await db
    .select({ id: tracks.id })
    .from(tracks)
    .where(ownedCatalogRow(tracks, author, key));
  return source;
}

// The source is checked in the same read-only snapshot. Every cross-Owner read starts here.
function scope(author: string, sourceId: string, enrollmentId?: string) {
  return sql`cohort as (
    select e.id,e.user_id,e.track_id,e.created_at,e.left_at,e.revoked_at,u.handle,u.avatar_url
    from enrollments e join users u on u.id=e.user_id where e.track_id=${sourceId}
    ${enrollmentId ? sql`and e.id=${enrollmentId}` : sql``}
  ), source_topics as (
    select t.id,t.slug,t.title,tt.position from track_topics tt join topics t on t.id=tt.topic_id
    where tt.track_id=${sourceId} and tt.user_id=${author}
  ), members as (
    select e.id as enrollment_id,e.user_id,e.track_id,e.created_at,st.id as topic_id,t.id as anchor_id,st.title,st.position
    from cohort e cross join source_topics st left join topics t on t.slug=st.slug and t.user_id=e.user_id
  ), member_lessons as (
    select m.*,l.id as lesson_id,l.title as lesson_title,l.blocks from members m
    join lessons l on l.user_id=${author} and l.topic_id=m.topic_id
  ), member_sources as (
    select l.enrollment_id,l.user_id,l.topic_id,l.lesson_id,l.track_id,s.block_id,s.exercise_id
    from member_lessons l join track_exercise_sources s on s.lesson_id=l.lesson_id and s.track_id=l.track_id
  )`;
}

type TopicProgress = {
  enrollmentId: string;
  topicId: string;

  title: string;
  level: number;
  readCount: number;
  lessonCount: number;
  lastActiveAt: string | null;
  exercises: number;
  attempted: number;
};

async function topicProgress(db: Connection, base: SQL) {
  return (
    await db.execute<TopicProgress>(sql`with ${base},
    lesson_counts as (
      select l.enrollment_id,l.topic_id,count(*)::int as total,count(p.read_at)::int as read,
        max(p.read_at) as stamp from member_lessons l left join lesson_progress p
        on p.user_id=l.user_id and p.lesson_id=l.lesson_id group by 1,2
    ), exercise_counts as (
      -- Current Exercises are attributed to prerequisite Topics, never optional reading.
      -- Collapse multiple prerequisites in one Topic, retries, and pre-migration attempts.
      select m.enrollment_id,m.topic_id,count(distinct x.exercise_id)::int as exercises,
        (count(distinct x.exercise_id) filter (where a.id is not null))::int as attempted,
        max(a.updated_at) as stamp
      from members m join track_exercise_lessons x
        on x.track_id=m.track_id and x.topic_id=m.topic_id and x.kind='unlockedBy'
      left join track_exercise_sources s on s.exercise_id=x.exercise_id and s.track_id=m.track_id
      left join exercise_attempts a on a.user_id=m.user_id and
        (a.exercise_id=x.exercise_id or (a.lesson_id=s.lesson_id and a.block_id=s.block_id
          and (a.track_id is null or a.track_id=m.track_id)))
      group by m.enrollment_id,m.topic_id
    ), events as (
      select l.enrollment_id,l.topic_id,a.created_at as stamp from member_lessons l join quiz_attempts a
        on a.user_id=l.user_id and a.lesson_id=l.lesson_id
      union all select m.enrollment_id,m.topic_id,r.created_at from members m join review_results r
        on r.user_id=m.user_id and r.topic_id=m.anchor_id
      union all select m.enrollment_id,m.topic_id,greatest(q.judged_at,q.answered_at) from members m
        join grill_questions q on q.user_id=m.user_id and q.topic_id=m.anchor_id
        join grill_sessions s on s.id=q.session_id and (s.track_id is null or s.track_id=m.track_id)
    ), activity as (select enrollment_id,topic_id,max(stamp) as stamp from events group by 1,2)
    select m.enrollment_id as "enrollmentId",m.topic_id as "topicId",m.title,
      coalesce(tm.level,0) as level,coalesce(l.read,0) as "readCount",coalesce(l.total,0) as "lessonCount",
      greatest(l.stamp,e.stamp,a.stamp,o.created_at,case when tm.level>0 then tm.updated_at end) as "lastActiveAt",
      coalesce(e.exercises,0) as exercises,coalesce(e.attempted,0) as attempted
    from members m left join lesson_counts l using(enrollment_id,topic_id)
    left join activity a using(enrollment_id,topic_id) left join exercise_counts e using(enrollment_id,topic_id)
    left join topic_mastery tm on tm.user_id=m.user_id and tm.topic_id=m.anchor_id
    left join topic_opens o on o.user_id=m.user_id and o.topic_id=m.anchor_id
    order by m.position,m.topic_id`)
  ).rows;
}

function median(levels: number[]) {
  // Mastery is ordinal: use the lower middle observed level for an even population.
  return levels.sort((a, b) => a - b)[Math.floor((levels.length - 1) / 2)] ?? 0;
}

async function learners(db: Connection, base: SQL, progress: TopicProgress[]) {
  const { rows } = await db.execute<{
    id: string;
    handle: string;
    avatarUrl: string | null;
    startedAt: string;
    leftAt: string | null;
    revokedAt: string | null;
  }>(sql`
    with ${base} select id,handle,avatar_url as "avatarUrl",created_at as "startedAt",left_at as "leftAt",revoked_at as "revokedAt" from cohort order by created_at,id`);
  const byEnrollment = Map.groupBy(progress, (p) => p.enrollmentId);
  return rows.map((f) => {
    const topics = byEnrollment.get(f.id) ?? [];
    const stamp = topics.reduce(
      (latest, t) => Math.max(latest, t.lastActiveAt ? Date.parse(t.lastActiveAt) : 0),
      0,
    );
    return {
      ...f,
      revokedAt: f.revokedAt && new Date(f.revokedAt).toISOString(),
      leftAt: f.leftAt && new Date(f.leftAt).toISOString(),
      startedAt: new Date(f.startedAt).toISOString(),
      read: topics.reduce((n, t) => n + t.readCount, 0),
      lessons: topics.reduce((n, t) => n + t.lessonCount, 0),
      topicsComplete: topics.filter(isTopicComplete).length,
      completed: topics.length > 0 && topics.every(isTopicComplete),
      mastery: median(topics.map((t) => t.level)),
      lastActiveAt: stamp > 0 ? new Date(stamp).toISOString() : null,
    };
  });
}

const questions = sql`source_questions as (
  select l.id as lesson_id,l.topic_id,b->>'id' as block_id,(i-1)::int as idx,q,quiz_question_hash(q) as hash
  from source_topics st join lessons l on l.topic_id=st.id
  cross join lateral jsonb_array_elements(l.blocks) b
  cross join lateral jsonb_array_elements(b->'questions') with ordinality as question(q,i)
  where b->>'type'='quiz'
), answers as (
  select l.enrollment_id,l.lesson_id,l.topic_id,l.lesson_title,a.id,a.created_at,a.block_id,
    r.correct as reask_correct,a.context,(i-1)::int as idx,answer::int as choice,
    case when a.question_results->(i::int-1)->>'chosen' is not null
      or (a.question_results->(i::int-1)->>'unknown')::boolean
      then a.question_results->(i::int-1) end as result
  from member_lessons l join quiz_attempts a on a.user_id=l.user_id and a.lesson_id=l.lesson_id
  cross join lateral jsonb_array_elements_text(a.answers) with ordinality as choice(answer,i)
  left join quiz_reasks r on r.user_id=a.user_id and r.attempt_id=a.id and r.question_index=i-1

)`;

type QuizCounts = {
  reasks: number;
  recovered: number;
  firstAttempts: number;
  correct: number;
  unknown: number;
  confidentWrong: number;
};
function rates(counts: QuizCounts) {
  const chosenAttempts = counts.firstAttempts - counts.unknown;
  return {
    chosenAttempts,
    recoveredRate: counts.reasks ? counts.recovered / counts.reasks : null,
    accuracy: chosenAttempts ? counts.correct / chosenAttempts : null,
    dontKnowRate: counts.firstAttempts ? counts.unknown / counts.firstAttempts : null,
    confidentWrongRate: chosenAttempts ? counts.confidentWrong / chosenAttempts : null,
  };
}
function quizTotals(questions: QuizCounts[]) {
  const counts = {
    reasks: 0,
    recovered: 0,
    firstAttempts: 0,
    correct: 0,
    unknown: 0,
    confidentWrong: 0,
  };
  for (const q of questions) {
    counts.firstAttempts += q.firstAttempts;
    counts.correct += q.correct;
    counts.reasks += q.reasks;
    counts.recovered += q.recovered;
    counts.unknown += q.unknown;
    counts.confidentWrong += q.confidentWrong;
  }
  return { ...counts, ...rates(counts) };
}
type QuestionStat = QuizCounts & {
  lessonId: string;
  topicId: string;
  blockId: string;
  index: number;
  prompt: string;
  wrongOption: string | null;
  outdated: number;
};
async function questionStats(db: Connection, base: SQL) {
  const { rows } = await db.execute<QuestionStat>(sql`with ${base},${questions},
    ranked as (select a.*, row_number() over(partition by enrollment_id,lesson_id,block_id,idx order by created_at,id) as attempt
      from answers a where lesson_id is not null),
    versions as (select r.*,q.hash, (result->>'correct')::boolean as correct,
      attempt=1 and result->>'hash'=q.hash as first_match
      from ranked r left join source_questions q using(lesson_id,block_id,idx)),
    stats as (select lesson_id,block_id,idx,
      count(reask_correct) filter(where result->>'hash'=hash)::int as reasks,
      count(*) filter(where result->>'hash'=hash and reask_correct)::int as recovered,
      count(*) filter(where first_match)::int as total,
      count(*) filter(where first_match and correct)::int as correct,
      count(*) filter(where first_match and (result->>'unknown')::boolean)::int as unknown,
      count(*) filter(where first_match and not correct and result->>'confidence'='sure')::int as confident_wrong,
      mode() within group(order by choice) filter(where first_match and not correct) as wrong,
      count(*) filter(where result->>'hash' is distinct from hash or hash is null)::int as outdated
      from versions group by 1,2,3)
    select lesson_id as "lessonId",q.topic_id as "topicId",block_id as "blockId",idx as index,q.q->>'prompt' as prompt,
      coalesce(s.reasks,0) as reasks, coalesce(s.recovered,0) as recovered,
      coalesce(s.total,0) as "firstAttempts",coalesce(s.correct,0) as correct,
      coalesce(s.unknown,0) as unknown,coalesce(s.confident_wrong,0) as "confidentWrong",
      q.q->'options'->s.wrong->>'text' as "wrongOption",coalesce(s.outdated,0) as outdated
    from source_questions q full join stats s using(lesson_id,block_id,idx)
    order by lesson_id,block_id,idx`);
  return rows;
}

async function lessonBreakdown(
  db: Connection,
  base: SQL,
  topics: { id: string }[],
  eligibleLearners: number,
  stats: QuestionStat[],
) {
  const { rows } = await db.execute<{
    lessonId: string;
    topicId: string;
    topicSlug: string;
    title: string;
    position: number;
    readLearners: number;
    exercises: {
      submittedLearners: number;
      assessedLearners: number;
      passedLearners: number;
      partlyLearners: number;
      notYetLearners: number;
    };
    flags: { unclear: number; tooHard: number; error: number; outdated: number; openTotal: number };
  }>(sql`with ${base},
    source_lessons as (
      select l.id as lesson_id,l.topic_id,st.slug,l.title,l.position,l.blocks
      from source_topics st join lessons l on l.topic_id=st.id
    ), reads as (
      select p.lesson_id,count(*)::int as readers
      from source_lessons l join lesson_progress p using(lesson_id) join cohort c on c.user_id=p.user_id
      where p.read_at is not null group by p.lesson_id
    ), latest as (
      select distinct on (e.user_id,e.lesson_id,e.block_id) e.user_id,e.lesson_id,a.assessment
      from member_sources e join exercise_attempts a on a.user_id=e.user_id and
        (a.exercise_id=e.exercise_id or (a.lesson_id=e.lesson_id and a.block_id=e.block_id
         and (a.track_id is null or a.track_id=e.track_id)))
      order by e.user_id,e.lesson_id,e.block_id,a.created_at desc,a.id desc
    ), assessments as (
      select lesson_id,user_id,
        case when bool_or(assessment is null) then null
          when bool_or(assessment='not-yet') then 'not-yet'
          when bool_or(assessment='partly') then 'partly'
          else 'got-it' end as verdict
      from latest group by lesson_id,user_id
    ), exercise_counts as (
      select lesson_id,json_build_object(
        'submittedLearners',count(a.user_id),
        'assessedLearners',count(a.verdict),
        'passedLearners',count(*) filter(where a.verdict='got-it'),
        'partlyLearners',count(*) filter(where a.verdict='partly'),
        'notYetLearners',count(*) filter(where a.verdict='not-yet')
      ) as exercises
      from source_lessons l left join assessments a using(lesson_id) group by lesson_id
    ), open_flags as (
      select f.lesson_id,f.kind from lesson_flags f join cohort c on c.user_id=f.user_id and c.track_id=f.track_id
      where f.resolved_at is null
    ), flag_counts as (
      select lesson_id,json_build_object(
        'unclear',count(*) filter(where f.kind='unclear'),
        'tooHard',count(*) filter(where f.kind='too-hard'),
        'error',count(*) filter(where f.kind='error'),
        'outdated',count(*) filter(where f.kind='outdated'),
        'openTotal',count(f.kind)
      ) as flags
      from source_lessons l left join open_flags f using(lesson_id) group by lesson_id
    )
    select lesson_id as "lessonId",l.topic_id as "topicId",l.slug as "topicSlug",l.title,l.position,
      coalesce(r.readers,0) as "readLearners",e.exercises,f.flags
    from source_lessons l left join reads r using(lesson_id)
    join exercise_counts e using(lesson_id) join flag_counts f using(lesson_id)
    order by l.position,lesson_id`);
  const byTopic = Map.groupBy(rows, (row) => row.topicId);
  // Keep removed questions here so their outdated responses still count toward the Lesson.
  const byLesson = Map.groupBy(stats, (q) => q.lessonId);
  return topics
    .flatMap((topic) => byTopic.get(topic.id) ?? [])
    .map((lesson) => {
      const questions = byLesson.get(lesson.lessonId) ?? [];
      const totals = quizTotals(questions);
      return {
        ...lesson,
        eligibleLearners,
        quiz: {
          firstResponses: totals.firstAttempts,
          correct: totals.correct,
          accuracy: totals.accuracy,
          dontKnow: totals.unknown,
          confidentWrong: totals.confidentWrong,
          reAskRecovery: totals.recoveredRate,
          outdatedResponses: questions.reduce((n, q) => n + q.outdated, 0),
        },
      };
    });
}

const snapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const;
export function analyticsForAuthor(db: Connection, author: string) {
  return {
    getTrackAnalytics(key: CatalogKey, breakdown?: "lesson") {
      return db.transaction(async (tx) => {
        const track = await sourceTrack(tx, author, key);
        if (!track) return;
        const base = scope(author, track.id);
        const progress = await topicProgress(tx, base);
        const rows = await learners(tx, base, progress);
        const stats = rows.length ? await questionStats(tx, base) : [];
        const questions = stats.filter((r) => r.prompt != null).map((q) => ({ ...q, ...rates(q) }));
        const outdated = stats.reduce((n, r) => n + r.outdated, 0);
        const { rows: topics } = await tx.execute<{ id: string; title: string }>(
          sql`with ${base} select id,title from source_topics order by position,slug`,
        );
        const { rows: edges } = await tx.execute<{ from: string; to: string }>(sql`
          with ${base} select e.from_topic_id as "from", e.to_topic_id as "to"
          from topic_edges e where e.user_id=${author}
            and e.from_topic_id in (select id from source_topics)
            and e.to_topic_id in (select id from source_topics)`);
        const byTopic = Map.groupBy(progress, (r) => r.topicId);
        const byQuestionTopic = Map.groupBy(questions, (q) => q.topicId);
        const since = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
        const active = (after: string) =>
          rows.filter((r) => r.lastActiveAt && r.lastActiveAt >= after).length;
        const overview = {
          counts: {
            learners: rows.length,
            started: rows.filter((r) => r.lastActiveAt).length,
            active7: active(since(7)),
            active30: active(since(30)),
            completed: rows.filter((r) => r.completed).length,
          },
          quizTotals: quizTotals(questions),
          learners: rows,
          questions,
          outdated,
          topics: studyOrder(topics, edges).map((topic) => {
            const all = byTopic.get(topic.id) ?? [];
            const counts = [0, 0, 0, 0, 0];
            for (const t of all) counts[t.level] = counts[t.level]! + 1;
            const qs = byQuestionTopic.get(topic.id) ?? [];
            const exercises = all.reduce((n, t) => n + t.exercises, 0);
            return {
              ...topic,
              learners: all.filter((t) => t.lastActiveAt).length,
              counts,
              median: median(all.map((t) => t.level)),
              quizAccuracy: quizTotals(qs).accuracy,
              exerciseCompletion: exercises
                ? all.reduce((n, t) => n + t.attempted, 0) / exercises
                : null,
            };
          }),
        };
        return {
          ...overview,
          ...(breakdown === "lesson" && {
            lessons: await lessonBreakdown(tx, base, overview.topics, rows.length, stats),
          }),
        };
      }, snapshot);
    },
    getLearnerAnalytics(key: CatalogKey, enrollmentId: string) {
      return db.transaction(async (tx) => {
        const track = await sourceTrack(tx, author, key);
        if (!track) return;
        const base = scope(author, track.id, enrollmentId);
        const progress = await topicProgress(tx, base);
        const [learner] = await learners(tx, base, progress);
        if (!learner) return;
        const details = await learnerResults(tx, base);
        return {
          learner,
          topics: progress.map((t) => ({
            title: t.title,
            id: t.topicId,
            read: t.readCount,
            lessons: t.lessonCount,
            mastery: t.level,
          })),
          ...details,
        };
      }, snapshot);
    },
  };
}

async function learnerResults(db: Connection, base: SQL) {
  const { rows: answers } = await db.execute<{
    id: string;
    lesson: string;
    index: number;
    prompt: string | null;
    chosen: string | null;
    choice: number | null;
    unknown: boolean | null;
    confidence: QuizConfidence | null;
    correct: boolean | null;
    reaskCorrect: boolean | null;
    context: "lesson" | "practice";
    outdated: boolean;
    at: string;
  }>(sql`
    with ${base},${questions} select a.id,a.lesson_title as lesson,a.idx as index,a.choice,a.reask_correct as "reaskCorrect",a.context,a.created_at as at,
      (result->>'unknown')::boolean as unknown,result->>'confidence' as confidence,
      result->>'prompt' as prompt,result->>'chosen' as chosen,(result->>'correct')::boolean as correct,
      (q.hash is null or result->>'hash' is distinct from q.hash) as outdated
    from answers a left join source_questions q using(lesson_id,block_id,idx) order by a.created_at,a.id,a.idx`);
  const { rows: exercises } = await db.execute<{
    id: string;
    lesson: string;
    blockId: string;
    answer: string;
    assessment: ExerciseAssessment | null;
    feedback: string | null;
    assessmentMethod: ExerciseAssessmentMethod | null;
    serverVerified: boolean;
    evidence: string | null;
    assessedAt: string | null;
    exerciseHash: string | null;
    block: StoredExercise | null;
    at: string;
  }>(sql`
    with ${base}
    select a.id,coalesce(origin.title,ml.lesson_title,(
        select l.title from track_exercise_lessons link join lessons l on l.id=link.lesson_id
        where link.exercise_id=e.id and link.kind='unlockedBy' order by link.position limit 1
      )) as lesson,coalesce(s.block_id,a.block_id,e.body->>'title',e.body#>>'{statement,goal}') as "blockId",
      a.answer,a.assessment,a.created_at as at,
      a.feedback,a.assessment_method as "assessmentMethod",a.server_verified as "serverVerified",a.evidence,a.assessed_at as "assessedAt",
      a.exercise_hash as "exerciseHash",e.body as block
    from cohort c join exercise_attempts a on a.user_id=c.user_id and (a.track_id=c.track_id or a.track_id is null)
    left join track_exercise_sources s on s.track_id=c.track_id and
      (s.exercise_id=a.exercise_id or (s.lesson_id=a.lesson_id and s.block_id=a.block_id))
    left join track_exercises e on e.track_id=c.track_id and e.id=coalesce(a.exercise_id,s.exercise_id)
    left join lessons origin on origin.id=s.lesson_id
    -- Keep legacy answers even when the Exercise no longer has a source mapping.
    left join member_lessons ml on ml.enrollment_id=c.id and ml.lesson_id=a.lesson_id
    where e.id is not null or ml.lesson_id is not null
    order by a.created_at,a.id`);
  const { rows: grills } = await db.execute<{
    id: string;
    topic: string;
    prompt: string;
    verdict: string | null;
    at: string;
  }>(sql`
    with ${base} select q.id,m.title as topic,q.prompt,q.verdict,coalesce(q.judged_at,q.answered_at) as at
    from members m join grill_questions q on q.user_id=m.user_id and q.topic_id=m.anchor_id
    join grill_sessions s on s.id=q.session_id and (s.track_id=m.track_id or s.track_id is null)
    where coalesce(q.judged_at,q.answered_at)>=m.created_at order by at,q.id`);
  const { rows: reviews } = await db.execute<{
    id: string;
    topic: string;
    verdict: string;
    practiceCorrect: number | null;
    practiceTotal: number | null;
    at: string;
  }>(sql`
    with ${base} select r.id,m.title as topic,r.verdict,r.practice_correct as "practiceCorrect",r.practice_total as "practiceTotal",r.created_at as at from members m
    join review_results r on r.user_id=m.user_id and r.topic_id=m.anchor_id where r.created_at>=m.created_at order by at,r.id`);
  return {
    answers,
    exercises: exercises.map(({ block, exerciseHash, assessedAt, ...attempt }) => {
      const versionStatus = exerciseVersion(exerciseHash, block);
      return {
        ...attempt,
        assessedAt: assessedAt && new Date(assessedAt).toISOString(),
        versionStatus,
        outdated: versionStatus === "outdated",
      };
    }),
    grills,
    reviews,
  };
}
