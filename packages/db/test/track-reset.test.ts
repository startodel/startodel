import { pastAttempt } from "./exercise-lesson.ts";
import { auditTrackGreen } from "./audit-fixture.ts";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { and, eq, sql } from "drizzle-orm";
import { createDatabase, forUser, isTrackResetBusy, trackResetBusy } from "@startodel/db";
import { lessonProgress, profiles, users } from "@startodel/db/schema";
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
  test("a confirmed reset forgets the Practice receipt and its feedback, even after re-enrollment in Practice", async () => {
    const { track, lesson, topic } = fixture;
    await learner.enrollTrack(members[0]!.handle, track.slug);
    await learner.markLessonRead(lesson.id);
    const anchor = (await learner.getMastery(topic.id))!.topicId;
    const { revision } = (await learner.getPractice(anchor))!;
    const answers = [{ lessonId: lesson.id, blockId: "buffer", answers: [1] }];
    const delivery = { id: randomUUID() };
    const submit = () =>
      learner.submitPractice(anchor, revision, answers, "en", track.id, delivery);
    const original = await submit();
    expect(original).toMatchObject({ total: 1, correct: 1 });
    expect(await submit()).toEqual(original);
    const plan = await preview(learner);
    expect(plan.impact.counts.reviewResults).toBe(1);
    expect(await commit(plan.snapshot, learner)).toMatchObject({ id: track.id });
    expect(await submit()).toBeUndefined();
    expect((await preview(learner)).impact.status).toBe("empty");
    expect(await learner.getMastery(topic.id)).toBeUndefined();
    await learner.markLessonRead(lesson.id);
    expect(await submit()).toBe("stale");
    expect((await preview(learner)).impact.counts).toMatchObject({
      practiceQuizzes: 0,
      reviewResults: 0,
    });
  });

  test("a receipt does not expose a source Lesson after leaving its Track", async () => {
    const { track, lesson, topic } = fixture;
    await learner.enrollTrack(members[0]!.handle, track.slug);
    await learner.markLessonRead(lesson.id);
    const anchor = (await learner.getMastery(topic.id))!.topicId;
    const { revision } = (await learner.getPractice(anchor))!;
    const delivery = { id: randomUUID() };
    const submit = () =>
      learner.submitPractice(
        anchor,
        revision,
        [{ lessonId: lesson.id, blockId: "buffer", answers: [1] }],
        "en",
        track.id,
        delivery,
      );
    expect(await submit()).toMatchObject({ total: 1 });
    await learner.leaveTrack(track.id);
    expect(await submit()).toBeUndefined();
  });

  test.each(["locale", "lesson translation", "quiz translation"] as const)(
    "withdrawing the %s also withdraws access to its replay",
    async (removed) => {
      const { track, lesson, topic } = fixture;
      await db.$client.query("update tracks set available_languages=array['en','ru'] where id=$1", [
        track.id,
      ]);
      await author.updateLesson(
        lesson.id,
        {
          blocks: [
            {
              type: "quiz",
              id: "buffer",
              questions: [
                {
                  prompt: "Когда продолжить?",
                  options: [{ text: "На close" }, { text: "На drain" }],
                  correctIndex: 1,
                  explanation: "Продолжай после drain.",
                },
              ],
            },
          ],
        },
        "ru",
      );
      await learner.enrollTrack(members[0]!.handle, track.slug);
      await learner.markLessonRead(lesson.id);
      const anchor = (await learner.getMastery(topic.id))!.topicId;
      const { revision } = (await learner.getPractice(anchor, "ru", track.id))!;
      const delivery = { id: randomUUID() };
      const submit = () =>
        learner.submitPractice(
          anchor,
          revision,
          [{ lessonId: lesson.id, blockId: "buffer", answers: [1] }],
          "ru",
          track.id,
          delivery,
        );
      expect(await submit()).toMatchObject({
        results: [{ feedback: [{ explanation: "Продолжай после drain." }] }],
      });
      if (removed === "locale") {
        await db.$client.query("update tracks set available_languages=array['en'] where id=$1", [
          track.id,
        ]);
      } else if (removed === "lesson translation") {
        await db.$client.query(
          "delete from lesson_translations where lesson_id=$1 and language='ru'",
          [lesson.id],
        );
      } else {
        await db.$client.query(
          "update lesson_translations set blocks=blocks - 'buffer', title='Буфер' where lesson_id=$1 and language='ru'",
          [lesson.id],
        );
      }
      expect(await submit()).toBeUndefined();
    },
  );

  test("a private note from another reader stays invisible", async () => {
    const { lesson, track } = fixture;
    await learner.enrollTrack(members[0]!.handle, track.slug);
    await pastAttempt(db, author, lesson.id, "pause", "Wait.", track.id, {
      reviewNote: "Private.",
    });
    expect((await learner.getProgress()).recentExerciseAttempts).toEqual([]);
    expect((await preview(learner)).impact.counts.exercises).toBe(0);
  });

  test("a private review note invalidates an exclusive reset preview and leaves with the attempt", async () => {
    const { lesson, track } = fixture;
    await learner.enrollTrack(members[0]!.handle, track.slug);
    const attempt = await pastAttempt(db, learner, lesson.id, "pause", "Wait.", track.id);
    const before = await preview(learner);
    const note = "Name the stream event.";
    await db.$client.query("update exercise_attempts set review_note=$1 where id=$2", [
      note,
      attempt.id,
    ]);
    expect((await learner.getProgress()).recentExerciseAttempts[0]).not.toHaveProperty(
      "reviewNote",
    );
    const after = await preview(learner);
    expect(after.impact).toEqual(before.impact);
    expect(await commit(before.snapshot, learner)).toBeUndefined();
    expect(await commit(after.snapshot, learner)).toMatchObject({ id: track.id });
    expect((await learner.getProgress()).recentExerciseAttempts).toEqual([]);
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
      expect(await commit(changed.snapshot)).toEqual(trackResetBusy);
    });
    expect(await commit(changed.snapshot)).toBeUndefined();
    const last = await preview();
    expect(last.impact.counts.reviewResults).toBe(1);
    const deliveries = await Promise.all([commit(last.snapshot), commit(last.snapshot)]);
    expect(deliveries.filter((result) => result && !isTrackResetBusy(result))).toHaveLength(1);
    expect(deliveries.filter((result) => !result || isTrackResetBusy(result))).toHaveLength(1);
    expect((await preview()).impact.status).toBe("empty");
  });

  test("a lock timeout stays retryable while expiry, a mismatch and a plan that is not ready do not", async () => {
    const { track, lesson } = fixture;
    expect(await author.resetTrackProgress(track.id, "unused", Date.now() + 60000)).toBeUndefined();
    await author.markLessonRead(lesson.id);
    const plan = await preview();
    expect(plan.impact.status).toBe("ready");
    expect(
      await author.resetTrackProgress(track.id, plan.snapshot, Date.now() - 1),
    ).toBeUndefined();
    expect((await preview()).impact.counts.reads).toBe(1);
    await db.transaction(async (holding) => {
      await holding.execute(sql`select id from users where id=${members[0]!.id} for update`);
      expect(await commit(plan.snapshot)).toEqual(trackResetBusy);
    });
    expect((await preview()).snapshot).toBe(plan.snapshot);
    await author.markLessonRead(lesson.id);
    expect(await commit(plan.snapshot)).toBeUndefined();
    const current = await preview();
    expect(current.snapshot).not.toBe(plan.snapshot);
    expect(await commit(current.snapshot)).toMatchObject({ id: track.id });
    expect(await commit(current.snapshot)).toBeUndefined();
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
    const read = (await learner.markLessonRead(personalLesson.id))!;
    await learner.enrollTrack(members[0]!.handle, track.slug);
    await learner.markLessonRead(lesson.id);
    const plan = await preview(learner);
    expect(plan.impact.conflicts).toContainEqual({ reason: "standalone", slug: topic.slug });
    expect(await commit(plan.snapshot, learner)).toBeUndefined();
    expect(await learner.getLesson(personalLesson.id)).toEqual(personalLesson);
    const [savedRead] = await db
      .select()
      .from(lessonProgress)
      .where(and(eq(lessonProgress.userId, read.userId), eq(lessonProgress.id, read.id)));
    expect(savedRead).toMatchObject({
      id: read.id,
      lessonId: personalLesson.id,
      readAt: read.readAt,
    });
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
    const attempt = await pastAttempt(db, author, lesson.id, "pause", "Wait for drain.", other.id);
    await author.detachTopicFromTrack(other.id, topic.id);
    const plan = await preview();
    expect(plan.impact.conflicts).toContainEqual({ reason: "exercise_context", slug: topic.slug });
    expect(await commit(plan.snapshot)).toBeUndefined();
    expect((await author.getProgress()).recentExerciseAttempts).toMatchObject([{ id: attempt.id }]);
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
