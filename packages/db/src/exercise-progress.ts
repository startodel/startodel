import { blockHash, type Block, type ExerciseV2 } from "@startodel/core";
import { sql } from "drizzle-orm";
import type { Connection } from "./index.ts";

type Exercise = Extract<Block, { type: "exercise" }>;

/** A pending answer or Runner error never displaces an assessment on the same Block Hash. */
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
    hash: string;
    assessment: string | null;
  }>(sql`
    select s.ordinal, s.step_id as "stepId", s.exercise_hash as hash,
      (select coalesce(a.assessment,'pending') from exercise_attempts a
        where a.user_id=${userId} and a.lesson_id=s.lesson_id and a.block_id=s.block_id
          and a.step_id is not distinct from s.step_id and a.exercise_hash=s.exercise_hash
        order by (a.assessment is not null) desc,a.created_at desc,a.id desc limit 1) as assessment
    from jsonb_to_recordset(${JSON.stringify(steps)}::jsonb)
      as s(ordinal int, position int, lesson_id uuid, block_id text, step_id text, exercise_hash text)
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
    const steps = group.map(({ stepId, assessment }, i) => ({
      stepId,
      solved: assessment === "got-it",
      hintTiers: tasks[i]!.hints.map((h) => h.tier),
    }));
    const { stepId } = steps.find((step) => !step.solved) ?? steps[0]!;
    return { blockId: block.id, hash: group[0]!.hash, stepId, steps };
  });
}
