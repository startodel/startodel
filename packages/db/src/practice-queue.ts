import {
  blockHash,
  calendarDay,
  exerciseTaskForStep,
  schedulePractice,
  startOfNextLocalDay,
  type Block,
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
        ? sql<boolean>`coalesce((select a.assessment='got-it' from exercise_attempts a
      where a.user_id=${userId} and a.lesson_id=${queue.lessonId} and a.block_id=${queue.blockId}
        and a.step_id is not distinct from ${queue.stepId} and a.exercise_hash=${queue.exerciseHash}
        and a.assessment is not null order by a.created_at desc,a.id desc limit 1),false)`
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
        title: block.title ?? ("statement" in block ? block.statement.goal : block.prompt),
        ...("statement" in block && {
          difficulty: block.difficulty,
          estimatedMinutes: block.statement.estimatedMinutes,
        }),
      },
    ];
  });
}

export async function practiceByTopic(db: Connection, userId: string, topicIds?: string[]) {
  const levels = new Map<string, PracticeLevel>();
  for (const { topicId, box } of await currentSteps(db, userId, { topicIds })) {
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
