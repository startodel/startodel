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
const findings = {
  accuracy: { blockId: "compare", comment: "Cost ranks work in planner units." },
  clarity: { blockId: "compare", comment: "Two observations distinguish time from work." },
  practice: { blockId: "predict", comment: "The prediction uses a second plan." },
  pacing: {
    blockId: "compare",
    nextBlockId: "predict",
    comment: "The comparison prepares the prediction.",
  },
  style: { blockId: "compare", comment: "The contrast uses concrete verbs." },
};
const rubric = { ...scores, evidence, findings };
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
      {
        ...second,
        rubric: {
          ...rubric,
          findings: { ...findings, style: { ...findings.style, blockId: "unknown" } },
        },
      },
      {
        ...second,
        rubric: {
          ...rubric,
          findings: { ...findings, pacing: { ...findings.pacing, nextBlockId: "compare" } },
        },
      },
      { ...second, hash: "0".repeat(64) },
      { ...second, rubric: { ...rubric, evidence: { ...evidence, blockId: "absent" } } },
      { ...second, rubric: { ...rubric, evidence: { ...evidence, nextBlockId: "compare" } } },
      {
        ...second,
        rubric: {
          ...rubric,
          clarity: 3,
          findings: {
            ...findings,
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
    const coverage = async (id: string) =>
      (await author.getTrackScorecard(id))!.editorial.lessonCounts;
    const run = await start();
    await author.recordLessonRubrics(run, [first, second]);
    await author.finishAuditRun(run);
    expect((await peer()).lessonRubrics.counts.missing).toBe(2);
    expect(await coverage(shared.id)).toMatchObject({ missing: 2, current: 0 });
    expect(await coverage(track.id)).toMatchObject({ missing: 0, current: 2 });
    const theirRun = (await author.startAuditRun(shared.id))!.id;
    await expect(author.recordLessonRubrics(theirRun, [first])).rejects.toThrow(/hash/);
    const same = entry((await peer()).lessons[0]!);
    await author.recordLessonRubrics(theirRun, [{ ...same, rubric: { ...rubric, clarity: 4 } }]);
    await author.finishAuditRun(theirRun);
    await author.createTrackExercise(track.id, { body: explanation, unlockedBy: [first.lessonId] });
    expect((await report()).lessons[0]!.rubric).toMatchObject({ status: "current", clarity: 5 });
    expect(await coverage(track.id)).toMatchObject({ current: 2 });
    await author.updateTrack(track.id, { audience: "Experts" });
    expect(await coverage(track.id)).toMatchObject({ stale: 2, current: 0 });
    expect(await coverage(shared.id)).toMatchObject({ current: 1, missing: 1, stale: 0 });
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
      await author.updateLesson(second.lessonId, patch);
      const changed = await report();
      expect(changed.lessonRubrics.counts).toEqual({ current: 1, missing: 0, stale: 1 });
      expect(changed.lessons[1]!.rubric).not.toHaveProperty("clarity");
      const next = await start();
      await author.recordLessonRubrics(next, [entry(changed.lessons[1]!)]);
      await author.finishAuditRun(next);
      expect((await report()).lessons[1]!.rubric).toMatchObject({ status: "current", runId: next });
    }
    await author.deleteLessonBlock(second.lessonId, "predict");
    expect((await report()).lessons[1]!.rubric.status).toBe("stale");
  });

  async function markGreen(trackId: string, run: string) {
    const { subjects, lessons } = (await author.getTrackAudit(trackId))!;
    await author.recordSubjectAudits(run, [
      { kind: "track_text", trackId, hash: subjects.track!.currentHash, level: "green" },
      {
        kind: "track_flow",
        trackId,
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
  }

  test("rechecking every flow after removing a prerequisite cannot revive downstream scores", async () => {
    const { track, start, report, first } = await fixture();
    for (const slug of ["indexes", "planning", "isolation"]) {
      const topic = await author.upsertTopic({ slug, title: slug });
      await author.attachTopics(track.id, [slug]);
      await author.createLesson({
        topicId: topic.id,
        title: slug,
        blocks: [
          { type: "theory", id: "compare", markdown: "Compare two scans." },
          { type: "theory", id: "predict", markdown: "Predict the cheaper plan." },
        ],
      });
    }
    await author.addEdges([
      { from: "cost", to: "indexes" },
      { from: "indexes", to: "planning" },
    ]);
    const run = await start();
    const original = await report();
    await markGreen(track.id, run);
    await author.recordLessonRubrics(run, original.lessons.map(entry));
    await author.finishAuditRun(run, scores);
    expect((await report()).latestRubric?.stale).toBe(false);
    await author.updateLessonBlock(first.lessonId, "compare", {
      type: "theory",
      markdown: "Read the table name.",
    });
    const next = await start();
    await markGreen(track.id, next);
    const downstream = original.lessons.find((l) => l.title === "planning")!;
    await expect(author.recordLessonRubrics(next, [entry(downstream)])).rejects.toThrow(/hash/);
    await author.recordLessonRubrics(next, [
      entry((await report()).lessons.find((l) => l.id === first.lessonId)!),
    ]);
    await author.finishAuditRun(next);
    const current = await report();
    expect(current.subjects.counts).toMatchObject({ unchecked: 0, yellow: 0, red: 0 });
    expect(current.latestRubric?.stale).toBe(true);
    expect(current.lessons.map((l) => [l.title, l.rubric.status])).toEqual(
      expect.arrayContaining([
        ["Plan cost", "current"],
        ["Plan choice", "stale"],
        ["indexes", "stale"],
        ["planning", "stale"],
        ["isolation", "current"],
      ]),
    );
    const later = current.lessons.find((l) => l.id === downstream.id)!;
    expect(later.revision).toBe(downstream.revision);
    expect(later.rubric).not.toHaveProperty("clarity");
    const score = (await author.getTrackScorecard(track.id))!;
    expect(score.editorial).toMatchObject({
      trackStatus: "stale",
      lessonCounts: { current: 2, stale: 3, missing: 0, weak: 0 },
      issues: [
        ...["Plan choice", "indexes", "planning"].map((title) => ({
          code: "lesson_rubric_stale",
          lessonId: original.lessons.find((l) => l.title === title)!.id,
          suggestedTool: "record_lesson_rubrics",
        })),
        { code: "track_rubric_stale", suggestedTool: "finish_audit_run" },
      ],
    });
  });

  test("external chains follow incoming Catalog edges across Track boundaries and isolate other branches", async () => {
    const { track, start, report, first } = await fixture();
    const shared = await author.createTrack({ title: "Shared start" });
    async function teach(slug: string) {
      const topic = await author.upsertTopic({ slug, title: slug });
      return (await author.createLesson({
        topicId: topic.id,
        title: slug,
        blocks: [
          { type: "theory", id: "compare", markdown: "Compare scans." },
          { type: "theory", id: "predict", markdown: "Predict the cost." },
        ],
      }))!;
    }
    const intro = await teach("intro");
    const bridge = await teach("bridge");
    await teach("plans");
    await teach("independent");
    await author.attachTopics(track.id, ["intro", "cost", "plans", "independent"]);
    await author.attachTopics(shared.id, ["intro", "independent"]);
    await author.addEdges([
      { from: "cost", to: "plans" },
      { from: "intro", to: "bridge" },
    ]);
    const peer = () => author.getTrackAudit(shared.id);
    const original = await report();
    const run = await start();
    await markGreen(track.id, run);
    await author.recordLessonRubrics(run, original.lessons.map(entry));
    await author.finishAuditRun(run, scores);
    expect((await report()).latestRubric?.stale).toBe(false);

    const unaffected = await peer();
    await author.addEdge("bridge", "cost");
    const outside = async () =>
      (await author.checkTrack(track.id))!.issues.filter((i) => i.code === "external_prerequisite");
    expect(await outside()).toMatchObject([
      { slugs: ["bridge", "cost"], message: expect.stringMatching(/Study bridge outside/) },
    ]);
    const direct = await report();
    expect(direct.latestRubric?.stale).toBe(true);
    expect(direct.lessons.map((l) => [l.title, l.rubric.status])).toEqual([
      ["intro", "current"],
      ["Plan cost", "stale"],
      ["Plan choice", "stale"],
      ["plans", "stale"],
      ["independent", "current"],
    ]);
    const root = await author.upsertTopic({ slug: "basics", title: "Basics" });
    await author.addEdge(root.id, bridge.topicId);
    expect(await outside()).toMatchObject([{ message: expect.stringMatching(/missing.*basics/) }]);
    const changed = await report();
    const cost = (snapshot: typeof changed) =>
      entry(snapshot.lessons.find((l) => l.id === first.lessonId)!);
    expect(cost(changed).hash).not.toBe(cost(direct).hash);
    const checking = await start();
    const flow = (snapshot: typeof changed) => ({
      kind: "track_flow" as const,
      trackId: track.id,
      level: "green" as const,
      hash: snapshot.subjects.trackFlow.currentHash,
    });
    await expect(author.recordSubjectAudits(checking, [flow(direct)])).rejects.toThrow(
      /Hash changed/,
    );
    await expect(author.recordLessonRubrics(checking, [cost(direct)])).rejects.toThrow(
      /hash changed/,
    );
    await author.updateTopic(root.id, { summary: "Where to start." });
    expect(cost(await report()).hash).not.toBe(cost(changed).hash);
    const basics = await teach("basics");
    expect((await outside())[0]!.message).not.toMatch(/missing/);
    const taught = await report();
    expect(cost(taught).hash).not.toBe(cost(changed).hash);
    await author.updateLesson(basics.id, { title: "New foundation" });
    await expect(author.recordSubjectAudits(checking, [flow(taught)])).rejects.toThrow(
      /Hash changed/,
    );
    await expect(author.recordLessonRubrics(checking, [cost(taught)])).rejects.toThrow(
      /hash changed/,
    );
    const revised = await report();
    await markGreen(track.id, checking);
    await author.recordLessonRubrics(checking, revised.lessons.map(entry));
    await author.finishAuditRun(checking, scores);
    // Rechecking with fresh hashes cannot replace the earlier start snapshot.
    expect((await report()).latestRubric?.stale).toBe(true);
    expect(await peer()).toEqual(unaffected);
    expect(await other.externalPrerequisites(track.id)).toEqual({
      topics: [],
      edges: [],
      versions: [],
    });
    await author.updateLesson(intro.id, { title: "Earlier member" });
    expect((await report()).lessonRubrics.counts).toMatchObject({ stale: 4, current: 1 });
  });

  test("Exercise Translation edits preserve the Track grade through an open Audit Run", async () => {
    const { track, start, report, first, second } = await fixture();
    const links = [first.lessonId, second.lessonId];
    const input = { body: explanation, unlockedBy: links, relatedLessons: links };
    const exercise = (await author.createTrackExercise(track.id, input))!;
    const language: "en" | "ru" = track.language === "ru" ? "en" : "ru";
    const translation = { language, exercise: { title: "Events" } };
    const change = async (patch: Parameters<typeof author.updateTrackExercise>[1]) => {
      const { revision } = (await author.getTrackExercise(exercise.id))!;
      return author.updateTrackExercise(exercise.id, { ...patch, translation }, revision);
    };
    const grade = async () => {
      const run = await start();
      await markGreen(track.id, run);
      await author.finishAuditRun(run, scores);
      expect((await report()).latestRubric?.stale).toBe(false);
    };
    const run = await start();
    await markGreen(track.id, run);
    const { exerciseId, hash } = (await report()).exercises[0]!;
    await author.recordBlockAudits(run, [{ exerciseId, hash, level: "green" }]);
    await change({});
    await change({ ...input, position: 0 });
    await author.finishAuditRun(run, scores);
    expect((await report()).latestRubric?.stale).toBe(false);

    // Restore each ordered link list. The flow is green again, but the original
    // was edited, even though a Translation was saved in the same write.
    for (const key of ["unlockedBy", "relatedLessons"] as const) {
      await change({ [key]: links.toReversed() });
      await change({ [key]: links });
      expect((await report()).subjects.trackFlow.checked).toBe(true);
      expect((await report()).latestRubric?.stale).toBe(true);
      await grade();
    }

    // Discard the temporary sibling after restoring the sequence. This
    // isolates the revision of the Exercise moved alongside its Translation.
    const last = (await author.createTrackExercise(track.id, input))!;
    await change({ position: 1 });
    await change({ position: 0 });
    await author.deleteTrackExercise(last.id);
    expect((await report()).subjects.trackFlow.checked).toBe(true);
    expect((await report()).latestRubric?.stale).toBe(true);
    await grade();

    // Now only the insertion and deletion shift the surviving Exercise.
    const { revision } = (await author.getTrackExercise(exercise.id))!;
    const sibling = (await author.createTrackExercise(track.id, { ...input, position: 0 }))!;
    await author.deleteTrackExercise(sibling.id);
    expect(await author.getTrackExercise(exercise.id)).toMatchObject({
      position: 0,
      revision: revision + 2,
    });
    expect((await report()).subjects.trackFlow.checked).toBe(true);
    expect((await report()).latestRubric?.stale).toBe(true);
  });

  test("editing a Translation does not change or inherit the original assessment", async () => {
    const { report, start, first } = await fixture();
    const run = await start();
    await author.recordLessonRubrics(run, [first]);
    await author.finishAuditRun(run);
    const original = await report();
    const language = original.lessons[0]!.originalLanguage;
    await author.updateLesson(
      first.lessonId,
      { title: "Translated plan" },
      language === "ru" ? "en" : "ru",
    );
    expect(await report()).toMatchObject({
      rubricScope: "original",
      lessons: original.lessons,
    });
  });

  test("legacy whole-Track grades without a snapshot stay historical even on fully green content", async () => {
    const { track, start, report } = await fixture();
    const run = await start();
    await markGreen(track.id, run);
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
