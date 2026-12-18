import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { eq, inArray, sql } from "drizzle-orm";
import { createDatabase, forUser } from "@startodel/db";
import { trackExerciseAudits, trackExercises, users } from "@startodel/db/schema";
import { blockHash } from "@startodel/core";
import { explanation, referenceBody } from "./exercise-lesson.ts";
import { auditTrackGreen } from "./audit-fixture.ts";

describe.skipIf(!process.env.DATABASE_URL_TEST)("Track Exercise audits", () => {
  let db: ReturnType<typeof createDatabase>;
  let owners: string[];
  let owner: ReturnType<typeof forUser>;
  beforeEach(async () => {
    db = createDatabase(process.env.DATABASE_URL_TEST!);
    owners = (
      await db
        .insert(users)
        .values(
          ["ex-auditor", "another-auditor"].map((login) => ({
            login,
            handle: crypto.randomUUID(),
          })),
        )
        .returning()
    ).map((u) => u.id);
    owner = forUser(db, owners[0]!);
  });
  afterEach(async () => {
    try {
      await db.delete(users).where(inArray(users.id, owners));
    } finally {
      await db.$client.end();
    }
  });

  async function fixture(author = owner) {
    const track = await author.createTrack({
      title: "Exercise sequence",
      slug: "audit-" + crypto.randomUUID(),
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await author.upsertTopic({ title: "Stores", slug: "stores" });
    await author.attachTopics(track.id, [topic.slug]);
    const lessons = await Promise.all(
      ["a", "b"].map((title) =>
        author.createLesson({
          topicId: topic.id,
          title,
          blocks: [{ id: title, type: "theory", markdown: "Cost." }],
        }),
      ),
    );
    return { track, lesson: lessons[0]!, other: lessons[1]! };
  }

  test("source verdicts survive moves, relinks, translations and revisions; Track flow follows the ordered sequence", async () => {
    const { track, lesson, other } = await fixture();
    const flow = async () => (await owner.getTrackAudit(track.id))!.subjects.trackFlow.currentHash;
    const empty = await flow();
    const a = (await owner.createTrackExercise(track.id, {
      body: explanation,
      unlockedBy: [lesson.id, other.id],
      relatedLessons: [other.id, lesson.id],
    }))!;
    const afterAdd = await flow();
    expect(afterAdd).not.toBe(empty);
    const legacy = referenceBody({
      kind: "predict",
      prompt: "Predict the output.",
      solution: "Ready.",
    });
    const [b] = await db
      .insert(trackExercises)
      .values({
        trackId: track.id,
        userId: owners[0]!,
        body: legacy,
        migration: "legacy",
        position: 1,
      })
      .returning();
    const full = await flow();
    expect(full).not.toBe(afterAdd);
    await auditTrackGreen(owner, track.id);
    const findings = async () => (await owner.getTrackAudit(track.id))!.exercises;
    expect(await findings()).toMatchObject([
      {
        exerciseId: a.id,
        hash: blockHash(explanation),
        title: explanation.statement.goal,
        level: "green",
      },
      { exerciseId: b!.id, hash: blockHash(legacy), title: legacy.statement.goal, level: "green" },
    ]);
    const sequenceRun = (await owner.startAuditRun(track.id))!;
    await owner.recordSubjectAudits(sequenceRun.id, [
      {
        kind: "track_flow",
        trackId: track.id,
        hash: full,
        level: "yellow",
        category: "gaps",
        comment: "Check sequencing.",
      },
    ]);
    expect(await owner.getGuideAudits(track)).toMatchObject({ subjectIssues: 1, blockIssues: 0 });
    const exercise = () => owner.getTrackExercise(a.id);
    const change = async (patch: Parameters<typeof owner.updateTrackExercise>[1]) =>
      owner.updateTrackExercise(a.id, patch, (await exercise())!.revision);
    await change({ position: 1 });
    const moved = await flow();
    expect(moved).not.toBe(full);
    expect(await owner.getGuideAudits(track)).toMatchObject({ subjectIssues: 0, blockIssues: 0 });
    expect((await findings()).map((e) => [e.exerciseId, e.level])).toEqual([
      [b!.id, "green"],
      [a.id, "green"],
    ]);
    await change({ unlockedBy: [other.id, lesson.id] });
    const unlocked = await flow();
    expect(unlocked).not.toBe(moved);
    await change({ relatedLessons: [lesson.id, other.id] });
    const linked = await flow();
    expect(linked).not.toBe(unlocked);
    await change({ translation: { language: "ru", exercise: { title: "Склад" } } });
    expect(await flow()).toBe(linked);
    expect(await exercise()).toMatchObject({ audit: "green", auditHash: blockHash(explanation) });
    const run = (await owner.startAuditRun(track.id))!;
    await owner.recordBlockAudits(run.id, [
      {
        exerciseId: a.id,
        hash: blockHash(explanation),
        level: "red",
        category: "facts",
        comment: "Check the event names.",
      },
    ]);
    expect(await owner.getGuideAudits(track)).toMatchObject({ blockIssues: 1 });
    await change({ body: { ...explanation, explanation: "First receive, then send." } });
    expect(await flow()).not.toBe(linked);
    expect((await findings())[1]).toMatchObject({
      level: "unchecked",
      category: "facts",
      comment: "Check the event names.",
    });
    expect(await owner.getGuideAudits(track)).toMatchObject({ blockIssues: 0 });
    await owner.deleteTrackExercise(a.id);
    expect(await db.$count(trackExerciseAudits, eq(trackExerciseAudits.exerciseId, a.id))).toBe(0);
    expect(await db.$count(trackExerciseAudits, eq(trackExerciseAudits.exerciseId, b!.id))).toBe(1);
    expect(await flow()).not.toBe(full);
    await owner.deleteTrack(track.id);
    expect(await db.$count(trackExerciseAudits, eq(trackExerciseAudits.trackId, track.id))).toBe(0);
  });

  test("another Track or Owner cannot be recorded in the run or associated through the Exercise foreign key", async () => {
    const own = await fixture(),
      other = forUser(db, owners[1]!),
      theirs = await fixture(other);
    const run = (await owner.startAuditRun(own.track.id))!;
    const block = {
      lessonId: own.lesson.id,
      blockId: "a",
      hash: blockHash(own.lesson.blocks[0]!),
      level: "green" as const,
    };
    const sibling = await owner.createTrack("Different Track");
    await owner.attachTopics(sibling.id, ["stores"]);
    const created = await Promise.all([
      owner.createTrackExercise(sibling.id, { body: explanation, unlockedBy: [own.lesson.id] }),
      other.createTrackExercise(theirs.track.id, {
        body: explanation,
        unlockedBy: [theirs.lesson.id],
      }),
    ]);
    for (const row of created) {
      expect(
        await owner.recordBlockAudits(run.id, [
          block,
          { exerciseId: row!.id, level: "green", hash: blockHash(explanation) },
        ]),
      ).toBeUndefined();
      expect((await owner.getTrackAudit(own.track.id))!.lessons[0]!.blocks[0]!.level).toBe(
        "unchecked",
      );
      await expect(
        db.insert(trackExerciseAudits).values({
          runId: run.id,
          ownerId: owners[0]!,
          trackId: own.track.id,
          exerciseId: row!.id,
          blockHash: blockHash(explanation),
          level: "green",
        }),
      ).rejects.toMatchObject({ cause: { code: "23503" } });
    }
  });

  test("deleting the Track while an Exercise audit waits does not deadlock with the cascading run deletion", async () => {
    const { track, lesson } = await fixture();
    const exercise = (await owner.createTrackExercise(track.id, {
      body: explanation,
      unlockedBy: [lesson.id],
    }))!;
    const run = (await owner.startAuditRun(track.id))!;
    let audit!: Promise<unknown>;
    await db.transaction(async (removing) => {
      await removing.execute(
        sql`select id from tracks where id=${track.id} and user_id=${owners[0]} for update`,
      );
      const waiter = Promise.withResolvers<number>();
      audit = db.transaction(async (recording) => {
        const { rows } = await recording.execute<{ pid: number }>(
          sql`select pg_backend_pid() as pid`,
        );
        waiter.resolve(rows[0]!.pid);
        return forUser(recording, owners[0]!).recordBlockAudits(run.id, [
          { exerciseId: exercise.id, hash: blockHash(explanation), level: "green" },
        ]);
      });
      // Observe both outcomes: deadlock detection may abort either transaction.
      void audit.catch(() => {});
      const pid = await waiter.promise;
      await expect
        .poll(
          async () =>
            (
              await removing.execute<{ blocked: boolean }>(
                sql`select pg_backend_pid() = any(pg_blocking_pids(${pid})) as blocked`,
              )
            ).rows[0]!.blocked,
        )
        .toBe(true);
      await forUser(removing, owners[0]!).deleteTrack(track.id);
    });
    expect(await audit).toBeUndefined();
  });

  test("a change holding the Track lock cannot race past the Invite Gate or stale Exercise audit check", async () => {
    const { track, lesson } = await fixture();
    const a = (await owner.createTrackExercise(track.id, {
      body: explanation,
      unlockedBy: [lesson.id],
    }))!;
    await auditTrackGreen(owner, track.id);
    const run = (await owner.startAuditRun(track.id))!;
    const original = blockHash(explanation);
    let transitions!: Promise<unknown>[];
    await db.transaction(async (edit) => {
      await forUser(edit, owners[0]!).updateTrackExercise(a.id, {
        body: { ...explanation, title: "Changed" },
      });
      const waiters = [Promise.withResolvers<number>(), Promise.withResolvers<number>()];
      transitions = waiters.map((wait, i) =>
        expect(
          db.transaction(async (opening) => {
            const { rows } = await opening.execute<{ pid: number }>(
              sql`select pg_backend_pid() as pid`,
            );
            wait.resolve(rows[0]!.pid);
            const author = forUser(opening, owners[0]!);
            return i === 0
              ? author.setTrackVisibility(track.id, "invite", true)
              : author.recordBlockAudits(run.id, [
                  { exerciseId: a.id, level: "green", hash: original },
                ]);
          }),
        ).rejects.toThrow(i === 0 ? /unchecked/ : /different Block Hash/),
      );
      for (const waiter of waiters) {
        const pid = await waiter.promise;
        await expect
          .poll(
            async () =>
              (
                await edit.execute<{ blocked: boolean }>(
                  sql`select cardinality(pg_blocking_pids(${pid})) > 0 as blocked`,
                )
              ).rows[0]!.blocked,
          )
          .toBe(true);
      }
    });
    await Promise.all(transitions);
    expect((await owner.getTrack(track.id))!.visibility).toBe("private");
  });
});
