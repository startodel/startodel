import { quizQuestionHash, type LessonBlocks } from "@startodel/core";
import { sql } from "drizzle-orm";
import type { Connection } from "./index.ts";

export function questionsAtRisk(lessonId: string, before: LessonBlocks, after?: LessonBlocks) {
  const next = new Map(after?.map((block) => [block.id, block]));
  return before.flatMap((block) => {
    if (block.type !== "quiz") return [];
    const revised = next.get(block.id);
    return block.questions.flatMap((question, questionIndex) => {
      const replacement = revised?.type === "quiz" && revised.questions[questionIndex];
      const hash = quizQuestionHash(question);
      if (replacement && hash === quizQuestionHash(replacement)) return [];
      return [{ lessonId, blockId: block.id, questionIndex, hash }];
    });
  });
}

export async function countQuestionAnswers(
  db: Connection,
  ownerId: string,
  questions: ReturnType<typeof questionsAtRisk>,
) {
  if (!questions.length) return [];
  const { rows } = await db.execute<{
    lessonId: string;
    blockId: string;
    questionIndex: number;
    count: number;
  }>(sql`
    select q."lessonId", q."blockId", q."questionIndex", count(*)::int as count
    from jsonb_to_recordset(${JSON.stringify(questions)}::jsonb)
      as q("lessonId" uuid, "blockId" text, "questionIndex" int, hash text)
    join quiz_attempts a on a.lesson_owner_id = ${ownerId}
      and a.lesson_id = q."lessonId" and a.block_id = q."blockId"
    where a.question_results -> q."questionIndex" ->> 'hash' = q.hash
      and (a.question_results -> q."questionIndex" ->> 'chosen' is not null
        or (a.question_results -> q."questionIndex" ->> 'unknown')::boolean)
    group by q."lessonId", q."blockId", q."questionIndex"
    order by q."lessonId", q."blockId", q."questionIndex"`);
  return rows;
}
