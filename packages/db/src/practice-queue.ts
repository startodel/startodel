import {
  blockHash,
  calendarDay,
  exerciseTaskForStep,
  schedulePractice,
  startOfNextLocalDay,
  type Block,
  type ExerciseV2,
  type PracticeEvent,
  type PracticeLevel,
} from "@startodel/core";
import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { lessonOwner, readableTopic } from "./enrollment.ts";
import type { Connection } from "./index.ts";
import type { Transaction } from "./owned.ts";
import { lessons, practiceQueue as queue } from "./schema.ts";

type Step = { lessonId: string; blockId: string; stepId?: string | null; exerciseHash: string };

// The caller holds the learner's Topic lock and has checked the original Block Hash.
export async function scheduleStep(
  tx: Transaction,
  userId: string,
  step: Step,
  event: PracticeEvent,
  now: Date,
) {
  const { lessonId, blockId, stepId, exerciseHash } = step;
  const [stored] = await tx
    .select({ box: queue.box, dueAt: queue.dueAt, exerciseHash: queue.exerciseHash })
    .from(queue)
    .where(
      and(
        eq(queue.userId, userId),
        eq(queue.lessonId, lessonId),
        eq(queue.blockId, blockId),
        stepId == null ? isNull(queue.stepId) : eq(queue.stepId, stepId),
      ),
    );
  const previous = stored?.exerciseHash === exerciseHash ? stored : null;
  const schedule = schedulePractice(previous, event, now);
  if (schedule === previous) return;
  const lessonOwnerId = lessonOwner(tx, userId, lessonId);
  await tx
    .insert(queue)
    .values({ userId, lessonOwnerId, lessonId, blockId, stepId, exerciseHash, ...schedule })
    .onConflictDoUpdate({
      target: [queue.userId, queue.lessonId, queue.blockId, queue.stepId],
      set: { ...schedule, exerciseHash, updatedAt: now },
      setWhere: eq(queue.userId, userId),
    });
}

// A later pending answer or Runner error never displaces an assessment.
function stepAssessment(userId: string, step = sql`${queue}`) {
  return sql`(select coalesce(a.assessment,'pending') from exercise_attempts a
      where a.user_id=${userId} and a.lesson_id=${step}.lesson_id and a.block_id=${step}.block_id
        and a.step_id is not distinct from ${step}.step_id and a.exercise_hash=${step}.exercise_hash
      order by (a.assessment is not null) desc,a.created_at desc,a.id desc limit 1)`;
}

type Exercise = Extract<Block, { type: "exercise" }>;

/** Match Steps by original Block Hash, including assessments whose queue entry was replaced. */
export async function exerciseStepStates(
  db: Connection,
  userId: string,
  exercises: { lessonId: string; block: Exercise }[],
) {
  const steps = exercises.flatMap(({ lessonId, block }, ordinal) => {
    const hash = blockHash(block);
    const ids = "steps" in block ? block.steps.map((step) => step.id) : [null];
    return ids.map((id, position) => ({
      ordinal,
      position,
      lesson_id: lessonId,
      block_id: block.id,
      step_id: id,
      exercise_hash: hash,
    }));
  });
  const { rows } = await db.execute<{
    ordinal: number;
    stepId: string | null;
    box: PracticeLevel | null;
    dueAt: string | null;
    hash: string;
    assessment: string | null;
  }>(sql`
    select s.ordinal, s.step_id as "stepId", q.box, q.due_at as "dueAt",
      s.exercise_hash as hash, ${stepAssessment(userId, sql`s`)} as assessment
    from jsonb_to_recordset(${JSON.stringify(steps)}::jsonb)
      as s(ordinal int, position int, lesson_id uuid, block_id text, step_id text, exercise_hash text)
    left join practice_queue q on q.user_id=${userId} and q.lesson_id=s.lesson_id
      and q.block_id=s.block_id and q.step_id is not distinct from s.step_id and q.exercise_hash=s.exercise_hash
    order by s.ordinal, s.position`);
  return Map.groupBy(rows, (row) => row.ordinal);
}

/** Use the readable Lesson's original Blocks, before applying the Reading Language. */
export async function lessonExercisePractice(
  db: Connection,
  userId: string,
  lesson: { id: string; blocks: Block[] },
) {
  const blocks = lesson.blocks.filter(
    (block): block is ExerciseV2 => block.type === "exercise" && "statement" in block,
  );
  if (!blocks.length) return [];
  const states = await exerciseStepStates(
    db,
    userId,
    blocks.map((block) => ({ lessonId: lesson.id, block })),
  );
  return blocks.map((block, ordinal) => {
    const tasks = "steps" in block ? block.steps : [block];
    const group = states.get(ordinal)!;
    const steps = group.map(({ stepId, box, assessment }, i) => ({
      stepId,
      queued: box !== null,
      solved: assessment === "got-it",
      hintTiers: tasks[i]!.hints.map((h) => h.tier),
    }));
    const { stepId, queued } = steps.find((step) => !step.solved) ?? steps[0]!;
    return { blockId: block.id, hash: group[0]!.hash, stepId, queued, steps };
  });
}

export function exerciseTitle(block: Exercise) {
  return block.title ?? ("statement" in block ? block.statement.goal : block.prompt);
}

// Hash only the queued Block in its Original Language. Never return the Block itself.
async function currentSteps(
  db: Connection,
  userId: string,
  filter: { topicIds?: string[]; before?: Date; details?: boolean } = {},
) {
  const rows = await db
    .select({
      lessonId: queue.lessonId,
      blockId: queue.blockId,
      stepId: queue.stepId,
      box: queue.box,
      dueAt: queue.dueAt,
      topicId: lessons.topicId,
      lessonTitle: lessons.title,
      exerciseHash: queue.exerciseHash,
      block: sql<Block | null>`(select b from jsonb_array_elements(${lessons.blocks}) b where b->>'id'=${queue.blockId})`,
      solved: filter.details
        ? sql<boolean>`coalesce(${stepAssessment(userId)}='got-it',false)`
        : sql<boolean>`false`,
    })
    .from(queue)
    .innerJoin(
      lessons,
      and(
        eq(lessons.id, queue.lessonId),
        eq(lessons.userId, queue.lessonOwnerId),
        readableTopic(userId, lessons.userId, lessons.topicId),
      ),
    )
    .where(
      and(
        eq(queue.userId, userId),
        filter.topicIds && inArray(lessons.topicId, filter.topicIds),
        filter.before && lt(queue.dueAt, filter.before),
      ),
    )
    .orderBy(queue.dueAt, queue.id);
  return rows.flatMap(({ block, exerciseHash, ...step }) => {
    if (block?.type !== "exercise" || blockHash(block) !== exerciseHash) return [];
    if (
      "statement" in block
        ? !exerciseTaskForStep(block, step.stepId ?? undefined)
        : step.stepId !== null
    )
      return [];
    return [
      {
        ...step,
        title: exerciseTitle(block),
        ...("statement" in block && {
          difficulty: block.difficulty,
          estimatedMinutes: block.statement.estimatedMinutes,
        }),
      },
    ];
  });
}

export async function practiceByTopic(db: Connection, userId: string, topicIds?: string[]) {
  return practiceLevels(await currentSteps(db, userId, { topicIds }));
}

export function practiceLevels(steps: { topicId: string; box: PracticeLevel }[]) {
  const levels = new Map<string, PracticeLevel>();
  for (const { topicId, box } of steps) {
    if (box < (levels.get(topicId) ?? Infinity)) levels.set(topicId, box);
  }
  return (...ids: string[]) => {
    let practiceLevel: PracticeLevel | undefined;
    for (const id of ids) {
      const box = levels.get(id);
      if (box !== undefined && (practiceLevel === undefined || box < practiceLevel))
        practiceLevel = box;
    }
    return practiceLevel === undefined ? {} : { practiceLevel };
  };
}

export async function duePracticeCount(db: Connection, userId: string, before: Date) {
  return (await currentSteps(db, userId, { before })).length;
}

export async function listPracticeQueue(db: Connection, userId: string, timeZone: string) {
  const now = new Date();
  const before = startOfNextLocalDay(now, timeZone);
  const steps = await currentSteps(db, userId, { details: true });
  return {
    today: calendarDay(now, timeZone),
    timeZone,
    due: steps.filter((s) => s.dueAt < before),
    upcoming: steps.filter((s) => s.dueAt >= before),
  };
}
