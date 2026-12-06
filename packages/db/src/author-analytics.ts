import { isTopicComplete, studyOrder, type QuizConfidence } from "@startodel/core";
import { and, isNull, sql, type SQL } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedCatalogRow, type CatalogKey } from "./owned.ts";
import { tracks } from "./schema.ts";

async function sourceTrack(db: Connection, author: string, key: CatalogKey) {
  const [source] = await db
    .select({ id: tracks.id })
    .from(tracks)
    .where(
      and(
        ownedCatalogRow(tracks, author, key),
        isNull(tracks.forkedFromTrackId),
        isNull(tracks.forkedFromLogin),
      ),
    );
  return source;
}

// The source is checked in the same read-only snapshot. Every cross-Owner read starts here.
function scope(author: string, sourceId: string, forkId?: string) {
  return sql`forks as (
    select f.id, f.user_id, f.created_at, u.handle, u.avatar_url,
      exists(select 1 from fork_lesson_sources m where m.track_id=f.id and m.user_id=f.user_id) as mapped
    from tracks f join users u on u.id=f.user_id
    where f.forked_from_track_id=${sourceId} and f.user_id<>${author}
      ${forkId ? sql`and f.id=${forkId}` : sql``}
  ), source_topics as (
    select t.id,t.slug,t.title,tt.position from track_topics tt join topics t on t.id=tt.topic_id
    where tt.track_id=${sourceId} and tt.user_id=${author}
  ), members as (
    select f.id as fork_id,f.user_id,greatest(f.created_at,tt.created_at) as created_at,f.mapped,t.id as topic_id,t.title,st.id as source_topic_id,tt.position
    from forks f join track_topics tt on tt.track_id=f.id and tt.user_id=f.user_id
    join topics t on t.id=tt.topic_id left join source_topics st on st.slug=t.slug
  ), copy_lessons as (
    select m.*,l.id as lesson_id,l.title as lesson_title,l.blocks,p.source_lesson_id,
      (p.lesson_id is null and l.created_at>m.created_at and not exists (
        select 1 from fork_lesson_sources other where other.user_id=l.user_id and other.lesson_id=l.id
      )) as added
    from members m join lessons l on l.user_id=m.user_id and l.topic_id=m.topic_id
    left join fork_lesson_sources p on p.track_id=m.fork_id and p.lesson_id=l.id and p.user_id=m.user_id
  )`;
}

type TopicProgress = {
  forkId: string;
  topicId: string;
  sourceTopicId: string | null;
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
      select l.fork_id,l.topic_id,count(*)::int as total,count(p.read_at)::int as read,
        max(p.read_at) as stamp from copy_lessons l left join lesson_progress p
        on p.user_id=l.user_id and p.lesson_id=l.lesson_id group by 1,2
    ), exercise_counts as (
      select l.fork_id,l.topic_id,count(*)::int as total,count(a.stamp)::int as attempted
      from copy_lessons l cross join lateral jsonb_array_elements(l.blocks) b
      left join lateral (select max(a.created_at) as stamp from exercise_attempts a
        where a.user_id=l.user_id and a.lesson_id=l.lesson_id and a.block_id=b->>'id'
          and (a.track_id is null or a.track_id=l.fork_id)) a on true
      where l.mapped and l.source_lesson_id is not null and b->>'type'='exercise' group by 1,2
    ), events as (
      select l.fork_id,l.topic_id,a.created_at as stamp from copy_lessons l join quiz_attempts a
        on a.user_id=l.user_id and a.lesson_id=l.lesson_id
      union all select l.fork_id,l.topic_id,a.updated_at from copy_lessons l join exercise_attempts a
        on a.user_id=l.user_id and a.lesson_id=l.lesson_id and (a.track_id is null or a.track_id=l.fork_id)
      union all select m.fork_id,m.topic_id,r.created_at from members m join review_results r
        on r.user_id=m.user_id and r.topic_id=m.topic_id
      union all select m.fork_id,m.topic_id,greatest(q.judged_at,q.answered_at) from members m
        join grill_questions q on q.user_id=m.user_id and q.topic_id=m.topic_id
        join grill_sessions s on s.id=q.session_id and (s.track_id is null or s.track_id=m.fork_id)
    ), activity as (select fork_id,topic_id,max(stamp) as stamp from events group by 1,2)
    select m.fork_id as "forkId",m.topic_id as "topicId",m.title,m.source_topic_id as "sourceTopicId",
      coalesce(tm.level,0) as level,coalesce(l.read,0) as "readCount",coalesce(l.total,0) as "lessonCount",
      greatest(l.stamp,a.stamp,o.created_at,case when tm.level>0 then tm.updated_at end) as "lastActiveAt",
      coalesce(e.total,0) as exercises,coalesce(e.attempted,0) as attempted
    from members m left join lesson_counts l using(fork_id,topic_id)
    left join activity a using(fork_id,topic_id) left join exercise_counts e using(fork_id,topic_id)
    left join topic_mastery tm on tm.user_id=m.user_id and tm.topic_id=m.topic_id
    left join topic_opens o on o.user_id=m.user_id and o.topic_id=m.topic_id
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
    forkedAt: string;
    mapped: boolean;
  }>(sql`
    with ${base} select id,handle,avatar_url as "avatarUrl",created_at as "forkedAt",mapped from forks order by created_at,id`);
  const byFork = Map.groupBy(progress, (p) => p.forkId);
  return rows.map((f) => {
    const topics = byFork.get(f.id) ?? [];
    const stamp = topics.reduce(
      (latest, t) => Math.max(latest, t.lastActiveAt ? Date.parse(t.lastActiveAt) : 0),
      0,
    );
    return {
      ...f,
      forkedAt: new Date(f.forkedAt).toISOString(),
      read: topics.reduce((n, t) => n + t.readCount, 0),
      lessons: topics.reduce((n, t) => n + t.lessonCount, 0),
      topicsComplete: topics.filter(isTopicComplete).length,
      completed: topics.length > 0 && topics.every(isTopicComplete),
      mastery: f.mapped ? median(topics.map((t) => t.level)) : null,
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
  select l.fork_id,l.source_lesson_id as lesson_id,l.topic_id,l.lesson_title,a.id,a.created_at,a.block_id,
    r.correct as reask_correct,a.context,(i-1)::int as idx,answer::int as choice,
    case when a.question_results->(i::int-1)->>'chosen' is not null
      or (a.question_results->(i::int-1)->>'unknown')::boolean
      then a.question_results->(i::int-1) end as result
  from copy_lessons l join quiz_attempts a on a.user_id=l.user_id and a.lesson_id=l.lesson_id
  cross join lateral jsonb_array_elements_text(a.answers) with ordinality as choice(answer,i)
  left join quiz_reasks r on r.user_id=a.user_id and r.attempt_id=a.id and r.question_index=i-1
  where l.mapped and (l.source_lesson_id is not null or l.added) and a.created_at>=l.created_at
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
    ranked as (select a.*, row_number() over(partition by fork_id,lesson_id,block_id,idx order by created_at,id) as attempt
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
      q.q->'options'->>s.wrong as "wrongOption",coalesce(s.outdated,0) as outdated
    from source_questions q full join stats s using(lesson_id,block_id,idx)
    order by lesson_id,block_id,idx`);
  return {
    questions: rows.filter((r) => r.prompt != null).map((q) => ({ ...q, ...rates(q) })),
    outdated: rows.reduce((n, r) => n + r.outdated, 0),
  };
}

const snapshot = { isolationLevel: "repeatable read", accessMode: "read only" } as const;
export function analyticsForAuthor(db: Connection, author: string) {
  return {
    getTrackAnalytics(key: CatalogKey) {
      return db.transaction(async (tx) => {
        const track = await sourceTrack(tx, author, key);
        if (!track) return;
        const base = scope(author, track.id);
        const progress = await topicProgress(tx, base);
        const rows = await learners(tx, base, progress);
        const mapped = new Set(rows.filter((r) => r.mapped).map((r) => r.id));
        const { questions, outdated } = mapped.size
          ? await questionStats(tx, base)
          : { questions: [], outdated: 0 };
        const { rows: topics } = await tx.execute<{ id: string; title: string }>(
          sql`with ${base} select id,title from source_topics order by position,slug`,
        );
        const { rows: edges } = await tx.execute<{ from: string; to: string }>(sql`
          with ${base} select e.from_topic_id as "from", e.to_topic_id as "to"
          from topic_edges e where e.user_id=${author}
            and e.from_topic_id in (select id from source_topics)
            and e.to_topic_id in (select id from source_topics)`);
        const byTopic = Map.groupBy(progress, (r) => r.sourceTopicId);
        const byQuestionTopic = Map.groupBy(questions, (q) => q.topicId);
        const since = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
        const active = (after: string) =>
          rows.filter((r) => r.lastActiveAt && r.lastActiveAt >= after).length;
        return {
          counts: {
            forks: rows.length,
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
            const measured = all.filter((t) => mapped.has(t.forkId));
            const counts = [0, 0, 0, 0, 0];
            for (const t of measured) counts[t.level] = counts[t.level]! + 1;
            const qs = byQuestionTopic.get(topic.id) ?? [];
            const exercises = measured.reduce((n, t) => n + t.exercises, 0);
            return {
              ...topic,
              learners: all.filter((t) => t.lastActiveAt).length,
              counts,
              median: median(measured.map((t) => t.level)),
              quizAccuracy: quizTotals(qs).accuracy,
              exerciseCompletion: exercises
                ? measured.reduce((n, t) => n + t.attempted, 0) / exercises
                : null,
            };
          }),
        };
      }, snapshot);
    },
    getLearnerAnalytics(key: CatalogKey, forkId: string) {
      return db.transaction(async (tx) => {
        const track = await sourceTrack(tx, author, key);
        if (!track) return;
        const base = scope(author, track.id, forkId);
        const progress = await topicProgress(tx, base);
        const [learner] = await learners(tx, base, progress);
        if (!learner) return;
        const details = learner.mapped
          ? await learnerResults(tx, base)
          : { answers: [], exercises: [], grills: [], reviews: [], changes: [] };
        return {
          learner,
          topics: (learner.mapped ? progress : []).map((t) => ({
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
    assessment: string | null;
    at: string;
  }>(sql`
    with ${base} select a.id,l.lesson_title as lesson,a.block_id as "blockId",a.answer,a.assessment,a.created_at as at
    from copy_lessons l join exercise_attempts a on a.lesson_id=l.lesson_id and a.user_id=l.user_id
    where (a.track_id=l.fork_id or (a.track_id is null and (l.source_lesson_id is not null or l.added)))
    and a.created_at>=l.created_at order by a.created_at,a.id`);
  const { rows: grills } = await db.execute<{
    id: string;
    topic: string;
    prompt: string;
    verdict: string | null;
    at: string;
  }>(sql`
    with ${base} select q.id,m.title as topic,q.prompt,q.verdict,coalesce(q.judged_at,q.answered_at) as at
    from members m join grill_questions q on q.user_id=m.user_id and q.topic_id=m.topic_id
    join grill_sessions s on s.id=q.session_id and (s.track_id=m.fork_id or s.track_id is null)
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
    join review_results r on r.user_id=m.user_id and r.topic_id=m.topic_id where r.created_at>=m.created_at order by at,r.id`);
  const content = (alias: "s" | "l") => {
    const l = sql.identifier(alias);
    return sql`jsonb_build_object('title',${l}.title,'summary',${l}.summary,'terms',${l}.terms,'blocks',${l}.blocks)`;
  };
  const { rows: changes } = await db.execute<{
    id: string;
    title: string;
    added: boolean;
    before: string;
    after: string;
  }>(sql`
    with ${base}, versions as (
      select l.id,l.title,c.position,l.position as lesson_position,
        case when s.id is not null then ${content("s")} end as original,${content("l")} as copy
      from copy_lessons c join lessons l on l.id=c.lesson_id
      left join lessons s on s.id=c.source_lesson_id and s.topic_id in(select id from source_topics)
      where s.id is not null or c.added
    ) select id,title,original is null as added,coalesce(jsonb_pretty(original),'') as before,jsonb_pretty(copy) as after
    from versions where original is distinct from copy order by position,lesson_position,id`);
  return { answers, exercises, grills, reviews, changes };
}
