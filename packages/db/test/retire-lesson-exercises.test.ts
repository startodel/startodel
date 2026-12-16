import { readFile } from "node:fs/promises";
import { createDatabase } from "@startodel/db";
import { expect, test } from "vite-plus/test";

test.skipIf(!process.env.DATABASE_URL_TEST)(
  "0051 fails closed on either leftover and never rewrites Blocks",
  async () => {
    const db = createDatabase(process.env.DATABASE_URL_TEST!);
    const client = await db.$client.connect();
    const upgrade = await readFile(
      new URL("../migrations/0051_retire_lesson_exercises.sql", import.meta.url),
      "utf8",
    );
    try {
      await client.query("begin");
      // Match the pre-0051 JSONB columns without changing the suite's shared schema.
      await client.query(
        "create temporary table lessons (blocks jsonb); create temporary table lesson_translations(blocks jsonb)",
      );
      const quiz = { type: "quiz", id: "quiz" };
      const old = { type: "exercise", id: "ex", prompt: "Test", solution: "Answer" };
      for (const [lesson, translation, constraint] of [
        [[quiz, old], {}, "lessons_no_exercise_blocks"],
        [[{ type: "exercise", statement: { goal: "Predict" } }], {}, "lessons_no_exercise_blocks"],
        [[quiz], { ex: old }, "lesson_translations_no_exercise_blocks"],
      ] as const) {
        await client.query("savepoint fixture");
        await client.query("insert into lessons values($1)", [JSON.stringify(lesson)]);
        await client.query("insert into lesson_translations values($1)", [
          JSON.stringify(translation),
        ]);
        await client.query("savepoint upgrade");
        await expect(client.query(upgrade)).rejects.toMatchObject({ code: "23514", constraint });
        await client.query("rollback to upgrade");
        expect((await client.query("select blocks from lessons")).rows).toEqual([
          { blocks: lesson },
        ]);
        expect((await client.query("select blocks from lesson_translations")).rows).toEqual([
          { blocks: translation },
        ]);
        await client.query("rollback to fixture");
      }
      await client.query("insert into lessons values($1)", [JSON.stringify([quiz])]);
      await client.query("insert into lesson_translations values($1)", [JSON.stringify({ quiz })]);
      await client.query(upgrade);
      expect((await client.query("select blocks from lessons")).rows).toEqual([{ blocks: [quiz] }]);
      expect((await client.query("select blocks from lesson_translations")).rows).toEqual([
        { blocks: { quiz } },
      ]);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);
