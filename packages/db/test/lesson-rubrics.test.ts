import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { eq, inArray } from "drizzle-orm";
import { createDatabase } from "@startodel/db";
import { auditRuns, lessonRubrics, users } from "@startodel/db/schema";
import { forAuditTestUser } from "./audit-fixture.ts";
import { explanation } from "./exercise-lesson.ts";

const scores = { accuracy: 5, clarity: 5, practice: 4, pacing: 5, style: 4 };
const evidence = {
  blockId: "compare",
  nextBlockId: "predict",
  distinction: "Cost compares work rather than elapsed seconds.",
  changedCase: "Double the estimated cost. Runtime need not double.",
};
const rubric = { ...scores, evidence };
function entry(lesson: { id: string; revision: number; rubric: { currentHash: string } }) {
  return {
    lessonId: lesson.id,
    revision: lesson.revision,
    hash: lesson.rubric.currentHash,
    rubric,
  };
}

describe.skipIf(!process.env.DATABASE_URL_TEST)("Lesson rubrics", () => {
  let db: ReturnType<typeof createDatabase>;
  let owners: string[];
  let author: ReturnType<typeof forAuditTestUser>;
  let other: typeof author;
  beforeEach(async () => {
    db = createDatabase(process.env.DATABASE_URL_TEST!);
    owners = (
      await db
        .insert(users)
        .values(["reviewer", "other"].map((login) => ({ login, handle: crypto.randomUUID() })))
        .returning()
    ).map((row) => row.id);
    author = forAuditTestUser(db, owners[0]!);
    other = forAuditTestUser(db, owners[1]!);
  });
  afterEach(async () => {
    try {
      await db.delete(users).where(inArray(users.id, owners));
    } finally {
      await db.$client.end();
    }
  });

  async function fixture(owner = author) {
    const track = await owner.createTrack({ title: "Query plans", audience: "New analysts" });
    const topic = await owner.upsertTopic({ title: "Cost", slug: "cost" });
    await owner.attachTopics(track.id, [topic.slug]);
    for (const title of ["Plan cost", "Plan choice"]) {
      await owner.createLesson({
        topicId: topic.id,
        title,
        blocks: [
          { type: "theory", id: "compare", markdown: "Compare work." },
          { type: "theory", id: "predict", markdown: "Predict the cost." },
        ],
      });
    }
    const report = async () => (await owner.getTrackAudit(track.id))!;
    const start = async () => (await owner.startAuditRun(track.id))!.id;
    const initial = await report();
    return {
      track,
      topic,
      report,
      start,
      first: entry(initial.lessons[0]!),
      second: entry(initial.lessons[1]!),
    };
  }

  test("batches reject foreign targets, stale versions, invalid citations and duplicates atomically", async () => {
    const { report, start, first, second } = await fixture();
    const foreign = await fixture(other);
    const run = await start();
    const record = (items: (typeof first)[]) => author.recordLessonRubrics(run, items);
    expect(await other.recordLessonRubrics(run, [first])).toBeUndefined();
    expect(
      await author.recordLessonRubrics(await foreign.start(), [foreign.first]),
    ).toBeUndefined();
    for (const invalid of [
      foreign.first,
      { ...second, revision: 9 },
      { ...second, hash: "0".repeat(64) },
      { ...second, rubric: { ...rubric, evidence: { ...evidence, blockId: "absent" } } },
      { ...second, rubric: { ...rubric, evidence: { ...evidence, nextBlockId: "compare" } } },
      {
        ...second,
        rubric: {
          ...rubric,
          clarity: 3,
          findings: {
            clarity: { blockId: "absent", comment: "Missing unit.", correction: "Clarify." },
          },
        },
      },
    ]) {
      await expect(record([first, invalid])).rejects.toThrow(/rubrics\[1\]/);
    }
    await expect(record([first, first])).rejects.toThrow(/only once/);
    expect((await report()).lessonRubrics.counts.missing).toBe(2);
    expect(await record([first])).toEqual({ recorded: 1 });
    await expect(record([second, first])).rejects.toThrow(/only once/);
    expect((await report()).lessonRubrics.counts).toEqual({ current: 1, missing: 1, stale: 0 });
    await author.finishAuditRun(run, scores);
    await expect(record([second])).rejects.toThrow("finished");
    expect((await report()).lessons[1]!.rubric.status).toBe("missing");
    await expect(
      db.insert(lessonRubrics).values({
        ownerId: owners[0]!,
        trackId: foreign.track.id,
        runId: run,
        lessonId: second.lessonId,
        contentHash: second.hash,
        revision: second.revision,
        rubric,
      }),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  test("concurrent writers serialize with subject checks and closing a run", async () => {
    const { report, start, first, second, track } = await fixture();
    const run = await start();
    const hash = (await report()).subjects.trackFlow.currentHash;
    const attempts = await Promise.allSettled([
      author.recordLessonRubrics(run, [first]),
      author.recordLessonRubrics(run, [first]),
      author.recordSubjectAudits(run, [
        { kind: "track_flow", level: "green", trackId: track.id, hash },
      ]),
    ]);
    expect(attempts.filter((result) => result.status === "rejected")).toMatchObject([
      { reason: { message: "A Lesson can be graded only once per Audit Run" } },
    ]);
    const [write, finish] = await Promise.allSettled([
      author.recordLessonRubrics(run, [second]),
      author.finishAuditRun(run),
    ]);
    expect(finish.status).toBe("fulfilled");
    if (write.status === "rejected")
      expect(write.reason).toMatchObject({ message: "Audit Run is finished" });
    expect((await report()).lessonRubrics.counts.current).toBe(
      write.status === "fulfilled" ? 2 : 1,
    );
    await expect(author.recordLessonRubrics(run, [second])).rejects.toThrow("finished");
  });

  test("shared Lessons are graded per Track audience, independently of Track Exercises", async () => {
    const { report, start, first, second, topic, track } = await fixture();
    const shared = await author.createTrack({ title: "Query plans", audience: "DBAs" });
    await author.attachTopics(shared.id, [topic.slug]);
    const peer = async () => (await author.getTrackAudit(shared.id))!;
    const run = await start();
    await author.recordLessonRubrics(run, [first, second]);
    await author.finishAuditRun(run);
    expect((await peer()).lessonRubrics.counts.missing).toBe(2);
    const theirRun = (await author.startAuditRun(shared.id))!.id;
    await expect(author.recordLessonRubrics(theirRun, [first])).rejects.toThrow(/hash/);
    const same = entry((await peer()).lessons[0]!);
    await author.recordLessonRubrics(theirRun, [{ ...same, rubric: { ...rubric, clarity: 4 } }]);
    await author.finishAuditRun(theirRun);
    await author.createTrackExercise(track.id, { body: explanation, unlockedBy: [first.lessonId] });
    expect((await report()).lessons[0]!.rubric).toMatchObject({ status: "current", clarity: 5 });
    await author.updateTrack(track.id, { audience: "Experts" });
    expect((await report()).lessonRubrics.counts.stale).toBe(2);
    expect((await peer()).lessons[0]!.rubric).toMatchObject({ status: "current", clarity: 4 });
    await author.updateTrack(track.id, { audience: "New analysts" });
    expect((await report()).lessonRubrics.counts.stale).toBe(2);
    await author.updateTopic(topic.id, { summary: "Compare work." });
    expect((await peer()).lessons[0]!.rubric.status).toBe("stale");
  });

  test("only the latest inspection counts, through edits, reversions and partial regrading", async () => {
    const { report, start, first, second } = await fixture();
    const run = await start();
    await author.recordLessonRubrics(run, [first, second]);
    await author.finishAuditRun(run);
    for (const patch of [
      { summary: "Compare costs." },
      { summary: null },
      { terms: [{ id: "work", term: "Cost", definition: "Estimated work." }] },
      { title: "Read cost" },
    ]) {
      await author.updateLesson(first.lessonId, patch);
      const changed = await report();
      expect(changed.lessonRubrics.counts).toEqual({ current: 1, missing: 0, stale: 1 });
      expect(changed.lessons[0]!.rubric).not.toHaveProperty("clarity");
      const next = await start();
      await author.recordLessonRubrics(next, [entry(changed.lessons[0]!)]);
      await author.finishAuditRun(next);
      expect((await report()).lessons[0]!.rubric).toMatchObject({ status: "current", runId: next });
    }
    await author.deleteLessonBlock(first.lessonId, "predict");
    expect((await report()).lessons[0]!.rubric.status).toBe("stale");
  });

  test("legacy whole-Track grades without a snapshot stay historical even on fully green content", async () => {
    const { track, start, report } = await fixture();
    const run = await start();
    const { subjects, lessons } = await report();
    await author.recordSubjectAudits(run, [
      { kind: "track_text", trackId: track.id, hash: subjects.track!.currentHash, level: "green" },
      {
        kind: "track_flow",
        trackId: track.id,
        hash: subjects.trackFlow.currentHash,
        level: "green",
      },
      ...subjects.topicFlows.map((t) => ({
        kind: "topic_flow" as const,
        topicId: t.topicId,
        hash: t.currentHash,
        level: "green" as const,
      })),
      ...subjects.lessons.map((l) => ({
        kind: "lesson_flow" as const,
        lessonId: l.lessonId,
        hash: l.flow!.currentHash,
        level: "green" as const,
      })),
    ]);
    await author.recordBlockAudits(
      run,
      lessons.flatMap((l) =>
        l.blocks.map((b) => ({
          lessonId: l.id,
          blockId: b.blockId,
          hash: b.hash,
          level: "green" as const,
        })),
      ),
    );
    await author.finishAuditRun(run, scores);
    expect((await report()).latestRubric?.stale).toBe(false);
    await db.update(auditRuns).set({ snapshotHash: null }).where(eq(auditRuns.id, run));
    expect((await report()).latestRubric).toMatchObject({ ...scores, stale: true });
    expect((await report()).lessonRubrics.counts.missing).toBe(2);
    expect(await author.listAuditRuns(track.id)).toMatchObject([
      { rubric: scores, lessonRubricCount: 0 },
    ]);
  });
});
