import { Block, blockHash } from "@startodel/core";
import { auditTrackGreen } from "./audit-fixture.ts";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createDatabase, forUser } from "@startodel/db";
import { profiles, users } from "@startodel/db/schema";
import { nodeTrack, studyNode } from "./reset-fixture.ts";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("exclusive Track progress", () => {
  let db: ReturnType<typeof createDatabase>;
  let members: (typeof users.$inferSelect)[];
  let author: ReturnType<typeof forUser>, learner: typeof author;
  let fixture: Awaited<ReturnType<typeof nodeTrack>>;
  const preview = async (reader = author) => (await reader.previewTrackReset(fixture.track.id))!;
  const commit = (snapshot: string, reader = author) =>
    reader.resetTrackProgress(fixture.track.id, snapshot, Date.now() + 60000);
  beforeEach(async () => {
    db = createDatabase(url!);
    members = await db
      .insert(users)
      .values(["owner", "reader"].map((login) => ({ login, handle: randomUUID() })))
      .returning();
    await db
      .insert(profiles)
      .values(members.map((m) => ({ userId: m.id, onboardedAt: new Date() })));
    author = forUser(db, members[0]!.id);
    learner = forUser(db, members[1]!.id);
    fixture = await nodeTrack(db, members[0]!.id);
  });
  afterEach(async () => {
    try {
      await db.$client.query("delete from users where id=any($1)", [members.map((u) => u.id)]);
    } finally {
      await db.$client.end();
    }
  });
  test("a rejected review note creates no learner Topic in an untouched Enrollment", async () => {
    const { lesson, track } = fixture;
    await learner.enrollTrack(members[0]!.handle, track.slug);
    const other = (await author.saveExerciseAttempt(lesson.id, "pause", "Wait.", track.id))!;
    expect(
      await learner.saveExerciseReviewNote(lesson.id, "pause", other.id, "No."),
    ).toBeUndefined();
    const { rows } = await db.$client.query("select id from topics where user_id=$1", [
      members[1]!.id,
    ]);
    expect(rows).toEqual([]);
  });

  test("a private review note invalidates an exclusive reset preview and leaves with the attempt", async () => {
    const { lesson, track } = fixture;
    await learner.enrollTrack(members[0]!.handle, track.slug);
    const attempt = (await learner.saveExerciseAttempt(lesson.id, "pause", "Wait.", track.id))!;
    const before = await preview(learner);
    const note = "Name the stream event.";
    expect(
      await author.saveExerciseReviewNote(lesson.id, "pause", attempt.id, note),
    ).toBeUndefined();
    await learner.saveExerciseReviewNote(lesson.id, "pause", attempt.id, note);
    expect(await learner.getExerciseAttempt(attempt.id)).toMatchObject({
      reviewNote: note,
      assessment: null,
    });
    expect(await learner.listPracticeQueue()).toMatchObject({ due: [], upcoming: [] });
    const after = await preview(learner);
    expect(after.impact).toEqual(before.impact);
    expect(await commit(before.snapshot, learner)).toBeUndefined();
    expect(await commit(after.snapshot, learner)).toMatchObject({ id: track.id });
    expect(await learner.getExerciseAttempt(attempt.id)).toBeUndefined();
  });

  test("private solution markers are scoped to a learner and included silently in an exclusive reset", async () => {
    const { lesson, track } = fixture;
    const block = Block.parse({
      id: "ex",
      type: "exercise",
      introduction: "Practice.",
      difficulty: "easy",
      capstone: false,
      statement: {
        goal: "Explain drain.",
        requirements: [],
        examples: [],
        constraints: [],
        estimatedMinutes: 5,
      },
      kind: "explain",
      files: [],
      checks: [],
      hints: [],
      explanation: "Wait.",
      rubric: ["Names drain."],
    });
    await author.updateLesson(lesson.id, { blocks: [block] });
    const view = (data: typeof author) =>
      data.recordSolutionView(lesson.id, block.id, undefined, blockHash(block));
    expect(await view(learner)).toBeUndefined();
    await learner.enrollTrack(members[0]!.handle, track.slug);
    await learner.deferExercise(lesson.id, block.id);
    const before = await preview(learner);
    expect(await view(learner)).toBe(true);
    await view(learner);
    await view(author);
    const after = await preview(learner);
    expect(after.impact).toEqual(before.impact);
    expect(after.impact).toMatchObject({
      status: "ready",
      counts: { queuedSteps: 1, exercises: 0 },
    });
    expect(await commit(before.snapshot, learner)).toBeUndefined();
    expect(await commit(after.snapshot, learner)).toMatchObject({ id: track.id });
    expect(await learner.listPracticeQueue()).toMatchObject({ due: [], upcoming: [] });
    expect((await author.listPracticeQueue()).upcoming).toHaveLength(1);
    const views = await db.$client.query(
      "select user_id from exercise_solution_views where lesson_id=$1",
      [lesson.id],
    );
    expect(views.rows).toEqual([{ user_id: members[0]!.id }]);
    await expect(
      db.$client.query(
        "insert into exercise_solution_views(user_id,lesson_owner_id,lesson_id,block_id,exercise_hash) values ($1,$1,$2,'ex','hash')",
        [members[1]!.id, lesson.id],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  test("clears personal results, pending judgments and Practice while preserving the author and Enrollment", async () => {
    const { track, topic, lesson } = fixture;
    expect(await preview(learner)).toBeUndefined();
    const enrolled = (await learner.enrollTrack(members[0]!.handle, track.slug))!;
    await author.markLessonRead(lesson.id);
    expect((await preview(learner)).impact.status).toBe("empty");
    const { session, question, anchor, revision } = await studyNode(learner, fixture);
    const plan = await preview(learner);
    const sameAccount = forUser(db, members[1]!.id.toUpperCase());
    expect(await preview(sameAccount)).toEqual(plan);
    expect(plan.impact).toMatchObject({
      status: "ready",
      counts: {
        reads: 1,
        lessonQuizzes: 1,
        practiceQuizzes: 1,
        reasks: 1,
        exercises: 1,
        queuedSteps: 1,
        mastery: 1,
        unlocks: 1,
        scheduledReviews: 1,
        reviewResults: 2,
        grills: 1,
        questions: 1,
      },
    });
    expect((await learner.getDashboard()).nextStep.kind).toBe("grill");
    expect(await commit(plan.snapshot)).toBeUndefined();
    expect(await commit(plan.snapshot, learner)).toMatchObject({ id: track.id });
    expect(await learner.getGrill(session.id)).toBeUndefined();
    expect(await learner.judgeGrillQuestion(question.id, "weak")).toBeUndefined();
    expect(await learner.answerGrillQuestion(question.id, "Again", "mcp")).toBeUndefined();
    expect(await learner.submitPractice(anchor, revision, [])).toBeUndefined();
    expect(await learner.getMastery(topic.id)).toBeUndefined();
    expect(await learner.getDashboard()).toMatchObject({
      dueReviewsCount: 0,
      tracks: [{ percent: 0 }],
      nextStep: { kind: "study", topic: { firstLessonId: lesson.id } },
    });
    expect((await preview(learner)).impact.status).toBe("empty");
    expect((await preview()).impact.counts.reads).toBe(1);
    expect((await author.getTrackAnalytics(track.id))!.counts).toMatchObject({
      learners: 1,
      started: 0,
      completed: 0,
    });
    expect(await author.getLearnerAnalytics(track.id, enrolled.id)).toMatchObject({
      topics: [{ read: 0, mastery: 0 }],
      answers: [],
      exercises: [],
      reviews: [],
      grills: [],
    });
  });
  test("new work, a changed row with the same count, concurrent reads and expiry invalidate approval", async () => {
    const { track, lesson, topic } = fixture;
    await author.markLessonRead(lesson.id);
    const first = await preview();
    await author.markLessonRead(lesson.id);
    const changed = await preview();
    expect(changed.impact.counts).toEqual(first.impact.counts);
    expect(await commit(first.snapshot)).toBeUndefined();
    expect(
      await author.resetTrackProgress(track.id, changed.snapshot, Date.now() - 1),
    ).toBeUndefined();
    await db.transaction(async (tx) => {
      const writer = forUser(tx, members[0]!.id);
      await writer.recordReviewResult(topic.id, "weak");
      expect(await commit(changed.snapshot)).toBeUndefined();
    });
    expect(await commit(changed.snapshot)).toBeUndefined();
    const last = await preview();
    expect(last.impact.counts.reviewResults).toBe(1);
    const deliveries = await Promise.all([commit(last.snapshot), commit(last.snapshot)]);
    expect(deliveries.filter(Boolean)).toHaveLength(1);
    expect((await preview()).impact.status).toBe("empty");
  });

  test("an abort restores every category and a successful reset keeps unrelated sessions, Flags and Audits", async () => {
    const { track, lesson } = fixture;
    await auditTrackGreen(author, track.id);
    const audits = await author.listAuditRuns(track.id);
    await learner.submitFlag(
      { scope: "public", track: track.slug, lessonId: lesson.id },
      { kind: "unclear" },
    );
    const flags = await author.listFlags();
    expect(flags).toHaveLength(1);
    const outside = await author.upsertTopic({ slug: "outside", title: "Trees" });
    const unrelated = (await author.startGrill({ title: "Trees" }))!;
    const q = (await author.addGrillQuestion(unrelated.id, {
      topicId: outside.id,
      prompt: "Define a leaf.",
    }))!;
    await author.answerGrillQuestion(q.id, "No children.", "ui");
    const original = await author.getGrill(unrelated.id);
    const { session, question } = await studyNode(author, fixture);
    await author.finishGrill(session.id);
    const plan = await preview();
    await expect(
      db.transaction(async (tx) => {
        const reader = forUser(tx, members[0]!.id);
        expect(
          await reader.resetTrackProgress(track.id, plan.snapshot, Date.now() + 60000),
        ).toBeDefined();
        expect((await reader.previewTrackReset(track.id))!.impact.status).toBe("empty");
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");
    expect(await preview()).toEqual(plan);
    expect(await commit(plan.snapshot)).toBeDefined();
    expect(await author.judgeGrillQuestion(question.id, "partial")).toBeUndefined();
    expect(await author.getGrill(unrelated.id)).toEqual(original);
    expect(await author.listFlags()).toEqual(flags);
    expect(await author.listAuditRuns(track.id)).toEqual(audits);
    expect(await author.getTrack(track.id)).toMatchObject({ visibility: "public" });
    expect((await author.getLesson(lesson.id))!.blocks).toEqual(lesson.blocks);
  });

  test("a second membership or a different Track on the same slug blocks deletion even after leaving", async () => {
    const { track, lesson, topic } = fixture;
    await author.markLessonRead(lesson.id);
    const plan = await preview();
    const other = await author.createTrack({ title: "More streams", slug: "more-streams" });
    await author.attachTopics(other.id, [topic.slug]);
    expect((await preview()).impact).toMatchObject({
      status: "blocked",
      conflicts: [{ reason: "shared_topic", slug: topic.slug }],
    });
    expect(await commit(plan.snapshot)).toBeUndefined();
    await author.detachTopicFromTrack(other.id, topic.id);
    expect((await preview()).impact.status).toBe("ready");
    const shared = await nodeTrack(db, members[1]!.id);
    await author.enrollTrack(members[1]!.handle, shared.track.slug);
    const overlap = { reason: "shared_slug", slug: topic.slug };
    expect((await preview()).impact.conflicts).toContainEqual(overlap);
    await author.leaveTrack(shared.track.id);
    expect((await preview()).impact.conflicts).toContainEqual(overlap);
    expect(await author.previewTrackReset(shared.track.id)).toBeUndefined();
    expect(await commit((await preview()).snapshot)).toBeUndefined();
    expect((await preview()).impact.track.id).toBe(track.id);
    expect((await preview()).impact.counts.reads).toBe(1);
  });

  test("a personal Lesson or evidence from before attachment is never erased", async () => {
    const { track, lesson, topic } = fixture;
    const personal = await learner.upsertTopic({ title: topic.title, slug: topic.slug });
    const personalLesson = (await learner.createLesson({
      topicId: personal.id,
      title: "An earlier attempt",
    }))!;
    await learner.markLessonRead(personalLesson.id);
    await learner.enrollTrack(members[0]!.handle, track.slug);
    await learner.markLessonRead(lesson.id);
    const plan = await preview(learner);
    expect(plan.impact.conflicts).toContainEqual({ reason: "standalone", slug: topic.slug });
    expect(await commit(plan.snapshot, learner)).toBeUndefined();
    await author.detachTopicFromTrack(track.id, topic.id);
    await author.markLessonRead(lesson.id);
    await author.attachTopics(track.id, [topic.slug]);
    expect((await preview()).impact.conflicts).toContainEqual({
      reason: "earlier_progress",
      slug: topic.slug,
    });
  });

  test("losing access invalidates the preview and leaves all prior results in place", async () => {
    const { track, lesson } = fixture;
    const enroll = () => learner.enrollTrack(members[0]!.handle, track.slug);
    await enroll();
    await learner.markLessonRead(lesson.id);
    const plan = await preview(learner);
    await learner.leaveTrack(track.id);
    expect(await preview(learner)).toBeUndefined();
    expect(await commit(plan.snapshot, learner)).toBeUndefined();
    await enroll();
    expect(await commit(plan.snapshot, learner)).toBeUndefined();
    expect((await preview(learner)).impact.counts.reads).toBe(1);
  });

  test("an Exercise Attempt keeps its original Track context after detaching the shared Topic", async () => {
    const { lesson, topic } = fixture;
    const other = await author.createTrack({ title: "More streams", slug: "more-streams" });
    await author.attachTopics(other.id, [topic.slug]);
    const attempt = await author.saveExerciseAttempt(
      lesson.id,
      "pause",
      "Wait for drain.",
      other.id,
    );
    await author.detachTopicFromTrack(other.id, topic.id);
    const plan = await preview();
    expect(plan.impact.conflicts).toContainEqual({ reason: "exercise_context", slug: topic.slug });
    expect(await commit(plan.snapshot)).toBeUndefined();
    expect(await author.latestExerciseAttempts(lesson.id)).toMatchObject([{ id: attempt!.id }]);
  });

  test.each(["trackless", "mixed"])("a %s Grill cannot be assigned exclusively", async (kind) => {
    const { track, topic } = fixture;
    const outside = await author.upsertTopic({ slug: "outside", title: "Trees" });
    const session = (await author.startGrill({
      title: "Recall",
      trackId: kind === "mixed" ? track.id : null,
    }))!;
    await author.addGrillQuestion(session.id, { topicId: topic.id, prompt: "Why wait?" });
    const candidate = await preview();
    if (kind === "mixed") {
      expect(candidate.impact.status).toBe("ready");
      await author.addGrillQuestion(session.id, { topicId: outside.id, prompt: "Define a leaf." });
    }
    const plan = await preview();
    expect(plan.impact.status).toBe("blocked");
    expect(plan.impact.conflicts).toContainEqual(
      expect.objectContaining({ reason: "grill_context" }),
    );
    expect(await commit(candidate.snapshot)).toBeUndefined();
    expect(await preview()).toEqual(plan);
  });
});
