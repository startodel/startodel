import { forAuditTestUser, fixtureAuditHash } from "./audit-fixture.ts";
import { pastAttempt, sourceExercise } from "./exercise-lesson.ts";
import { randomInt, randomUUID } from "node:crypto";
import {
  LEGAL_TERMS_VERSION,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  blockHash,
  satisfiesPrerequisite,
  isTopicComplete,
  lessonCharChange,
  lessonCharCounts,
  type LessonBlocks,
  type TrackExerciseInput,
  type QuizAnswers,
  type QuizReasks,
  type ProfileQuestionnaire,
} from "@startodel/core";
import { inArray, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { createDatabase, publicReader, signInWithGitHub } from "@startodel/db";
import { lessonProgress, users } from "@startodel/db/schema";
import { fixtureIdentity } from "./fixture-identity.ts";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("two independent Topic Catalogs", () => {
  let db: ReturnType<typeof createDatabase>;
  let alice: ReturnType<typeof forAuditTestUser>;
  let bob: typeof alice;
  let owners: string[];
  let handle: string;
  beforeEach(async () => {
    db = createDatabase(url!);
    const identity = {
      githubId: BigInt(-randomInt(1, 2 ** 46)) * 2n,
      login: fixtureIdentity("catalog"),
      name: null,
      avatarUrl: null,
    };
    const a = await signInWithGitHub(db, identity);
    const b = await signInWithGitHub(db, {
      ...identity,
      githubId: identity.githubId - 1n,
      login: fixtureIdentity("b"),
    });
    owners = [a.id, b.id];
    alice = forAuditTestUser(db, a.id);
    bob = forAuditTestUser(db, b.id);
    handle = (await alice.getPublicHandle())!;
  });
  afterEach(async () => {
    vi.useRealTimers();
    try {
      await db.delete(users).where(inArray(users.id, owners));
    } finally {
      await db.$client.end();
    }
  });

  const footer = async (lessonId: string, trackId?: string, reader = alice) =>
    reader.getLessonNextStep((await reader.getLessonDetails(lessonId))!, trackId);

  const explanation: TrackExerciseInput["body"] = {
    type: "exercise",
    introduction: "Follow one message.",
    statement: {
      goal: "Explain the order.",
      requirements: [],
      examples: [],
      constraints: [],
      estimatedMinutes: 5,
    },
    difficulty: "easy",
    capstone: false,
    kind: "explain",
    files: [],
    checks: [],
    hints: [],
    rubric: ["Names both events."],
    explanation: "Send before receive.",
  };

  test("issues one first-read receipt across simultaneous requests and retries", async () => {
    const topic = await alice.upsertTopic({ slug: "first-read", title: "First read" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Read once",
      blocks: [{ type: "theory", markdown: "An ordinary lesson." }],
    }))!;
    const unauthorized = await bob.markLessonRead(lesson.id, {});
    expect(unauthorized).toBeUndefined();

    const results = await Promise.all([
      alice.markLessonRead(lesson.id, {}),
      alice.markLessonRead(lesson.id, {}),
    ]);
    expect(results.filter((result) => result?.firstRead === true)).toHaveLength(1);
    expect(results.filter((result) => result?.firstRead === false)).toHaveLength(1);
    expect(results[0]?.id).toBe(results[1]?.id);
    expect(await alice.markLessonRead(lesson.id, {})).toMatchObject({
      id: results[0]?.id,
      readAt: expect.any(Date),
      firstRead: false,
    });
  });

  test("a blank read timestamp and an intentional reset allow a new reading receipt", async () => {
    const track = await alice.createTrack("Read from the beginning");
    const topic = await alice.upsertTopic({ slug: "read-again", title: "Read again" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "A Lesson",
      blocks: [{ type: "theory", markdown: "An ordinary lesson." }],
    }))!;
    await db.insert(lessonProgress).values({
      userId: owners[0]!,
      lessonOwnerId: owners[0]!,
      lessonId: lesson.id,
      readAt: null,
    });
    expect(await alice.markLessonRead(lesson.id, {})).toMatchObject({ firstRead: true });
    const preview = (await alice.previewTrackReset(track.id))!;
    expect(preview.impact.status).toBe("ready");
    expect(
      await alice.resetTrackProgress(track.id, preview.snapshot, Date.now() + 10000),
    ).toBeTruthy();
    expect(await alice.markLessonRead(lesson.id, {})).toMatchObject({ firstRead: true });
  });

  test("reset clears a learner's migrated Solve credit and source history without detaching the Exercise", async () => {
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Send",
      blocks: [{ type: "theory", markdown: "Sending." }],
    }))!;
    const track = await alice.createTrack("Queues");
    await alice.attachTopics(track.id, [topic.slug]);
    await alice.setTrackVisibility(track.id, "public", true);
    await bob.enrollTrack(handle, track.slug);
    await bob.markLessonRead(lesson.id);
    await pastAttempt(db, bob, lesson.id, "send", "Before migration", track.id, {
      exerciseHash: blockHash(explanation),
      assessment: "got-it",
    });
    const exercise = await sourceExercise(db, alice, track.id, lesson.id, "send", explanation);
    await db.$client.query(
      "insert into track_exercise_outcomes(user_id,exercise_owner_id,exercise_id,outcome) values($1,$2,$3,'solved')",
      [owners[1], owners[0], exercise.id],
    );
    expect(await bob.readTrackExercise(exercise.id)).toMatchObject({ outcome: "solved" });
    expect(await bob.trackExerciseHistory(exercise.id)).toHaveLength(1);
    const reset = (await bob.previewTrackReset(track.id))!;
    expect(reset.impact).toMatchObject({ status: "ready", counts: { exercises: 1 } });
    await bob.resetTrackProgress(track.id, reset.snapshot, Date.now() + 10000);
    await bob.markLessonRead(lesson.id);
    expect(await bob.trackExerciseHistory(exercise.id)).toEqual([]);
    expect(await bob.readTrackExercise(exercise.id)).toMatchObject({ outcome: "not-started" });
    expect(
      (
        await db.$client.query(
          "select lesson_id from track_exercise_sources where exercise_id=$1",
          [exercise.id],
        )
      ).rows,
    ).toEqual([{ lesson_id: lesson.id }]);
  });

  test("migration shares prior attempts and private notes, but new attempts belong to just one Track Exercise", async () => {
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Send",
      blocks: [{ type: "theory", markdown: "Sending." }],
    }))!;
    const answer = await pastAttempt(
      db,
      alice,
      lesson.id,
      "send",
      "Before either Track",
      undefined,
      { exerciseHash: blockHash(explanation), assessment: "got-it" },
    );
    expect(answer.trackId).toBeNull();
    await alice.markLessonRead(lesson.id);
    const tracks = [await alice.createTrack("Queues"), await alice.createTrack("Messages")];
    for (const track of tracks) {
      await alice.attachTopics(track.id, [topic.slug]);
      await alice.setTrackVisibility(track.id, "public", true);
      await bob.enrollTrack(handle, track.slug);
    }
    await bob.markLessonRead(lesson.id);
    const saved = await pastAttempt(db, bob, lesson.id, "send", "Try again", tracks[0]!.id, {
      reviewNote: "Private note",
    });
    // Both attempts predate 0048, when reveals were still recorded.
    const attempts = [answer.id, saved.id];
    await db.$client.query(
      "update exercise_attempts set solution_viewed=true where id in ($1,$2)",
      attempts,
    );
    const ids: string[] = [];
    for (const track of tracks) {
      const exercise = await sourceExercise(db, alice, track.id, lesson.id, "send", explanation);
      ids.push(exercise.id);
      await db.$client.query(
        "insert into track_exercise_outcomes(user_id,exercise_owner_id,exercise_id,outcome) values($1,$1,$2,'solved')",
        [owners[0], exercise.id],
      );
    }
    const viewed = await db.$client.query(
      "select id from exercise_attempts where id in ($1,$2) and solution_viewed",
      attempts,
    );
    expect(viewed.rowCount).toBe(2);
    for (const exerciseId of ids) {
      expect(await alice.readTrackExercise(exerciseId)).toMatchObject({ outcome: "solved" });
      expect(await alice.trackExerciseHistory(exerciseId)).toMatchObject([
        { id: answer.id, exerciseId, versionStatus: "current" },
      ]);
      expect(await bob.readTrackExercise(exerciseId)).toMatchObject({ outcome: "not-started" });
      const history = await bob.trackExerciseHistory(exerciseId);
      expect(history).toMatchObject([
        { id: saved.id, exerciseId, answer: "Try again", reviewNote: "Private note" },
      ]);
      expect(history![0]).not.toHaveProperty("solutionViewed");
    }
    const next = await bob.checkTrackExercise(
      ids[0]!,
      { answer: "Sent", assessment: "got-it" },
      vi.fn(),
    );
    expect(await bob.trackExerciseHistory(ids[0]!)).toMatchObject([next, { id: saved.id }]);
    expect(await bob.trackExerciseHistory(ids[1]!)).toMatchObject([{ id: saved.id }]);
    expect(await bob.readTrackExercise(ids[0]!)).toMatchObject({ outcome: "solved" });
    expect(await bob.readTrackExercise(ids[1]!)).toMatchObject({ outcome: "not-started" });
  });

  test("migration and subsequent Checks require a qualifying pass on every Step of the same hash", async () => {
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    const track = await alice.createTrack("Queues");
    await alice.attachTopics(track.id, [topic.slug]);
    const block: TrackExerciseInput["body"] = {
      type: "exercise",
      introduction: explanation.introduction,
      statement: explanation.statement,
      difficulty: "easy",
      capstone: false,
      steps: [
        {
          id: "reason",
          kind: "explain",
          instructions: "Why?",
          rubric: ["Names both."],
          files: [],
          checks: [],
          hints: [],
          explanation: "Send first.",
        },
        {
          id: "order",
          kind: "predict",
          instructions: "Which comes first?",
          files: [
            { path: "main.js", role: "readonly", content: "console.log('send')" },
            { path: "answer.txt", role: "solution", content: "send\n" },
          ],
          checks: [],
          hints: [],
          explanation: "Send first.",
        },
      ],
    };
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Order",
      blocks: [{ type: "theory", markdown: "Ordering." }],
    }))!;
    const { id } = await sourceExercise(db, alice, track.id, lesson.id, "events", block);
    const run = async () => ({
      status: "ok" as const,
      stdout: "send\n",
      stderr: "",
      exitCode: 0,
      signal: null,
      stdoutTruncated: false,
      stderrTruncated: false,
      time: { cpu: 1, wall: 1 },
      memory: 1,
    });
    const predict = { prediction: "send\n", stepId: "order" };
    await pastAttempt(db, alice, lesson.id, "events", "old prediction", undefined, {
      serverVerified: true,
      stepId: "order",
      assessment: "got-it",
    });
    await alice.setTrackVisibility(track.id, "public", true);
    await bob.enrollTrack(handle, track.slug);
    for (const learner of [alice, bob]) {
      await learner.markLessonRead(lesson.id);
      for (const assessment of ["got-it", "not-yet"] as const)
        await learner.checkTrackExercise(
          id,
          { stepId: "reason", answer: "Send first.", assessment },
          run,
        );
    }
    await bob.checkTrackExercise(id, predict, run);
    // Historical claims without server evidence and attempts with no hash cannot earn a pass.
    await db.$client.query(
      `insert into exercise_attempts(user_id, lesson_owner_id, lesson_id, block_id, step_id,
        exercise_hash, answer, assessment, assessment_method)
        values ($1,$1,$2,'events','order',$3,'claim','got-it','test_execution'),
               ($1,$1,$2,'events','order',null,'old','got-it','self')`,
      [owners[0], lesson.id, blockHash(block)],
    );
    expect(await bob.readTrackExercise(id)).toMatchObject({ outcome: "solved" });
    expect(await alice.readTrackExercise(id)).toMatchObject({
      outcome: "not-started",
      steps: [{ solved: true }, { solved: false }],
    });
    expect(await alice.trackExerciseHistory(id, "order")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ versionStatus: "outdated", serverVerified: true }),
        expect.objectContaining({ versionStatus: "unknown", answer: "old" }),
      ]),
    );
    await alice.checkTrackExercise(id, predict, run);
    expect(await alice.readTrackExercise(id)).toMatchObject({ outcome: "solved" });
  });

  test("Track Exercises are ordered independently and only the Owner can edit the current revision", async () => {
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const first = (await alice.createLesson({ topicId: topic.id, title: "Send" }))!;
    const second = (await alice.createLesson({ topicId: topic.id, title: "Receive" }))!;
    const input = { body: explanation, unlockedBy: [second.id, first.id] };
    expect(await bob.createTrackExercise(track.id, input)).toBeUndefined();
    const a = (await alice.createTrackExercise(track.id, input))!;
    expect(a).toMatchObject({
      ...input,
      relatedLessons: input.unlockedBy,
      position: 0,
      revision: 1,
    });
    expect(a.id[14]).toBe("7");
    expect(await bob.getTrackExercise(a.id)).toBeUndefined();
    expect(await bob.listTrackExercises(track.id)).toBeUndefined();
    expect(await bob.updateTrackExercise(a.id, { position: 0 })).toBeUndefined();
    const b = (await alice.createTrackExercise(track.id, { ...input, position: 0 }))!;
    const c = (await alice.createTrackExercise(track.id, input))!;
    expect(await alice.listTrackExercises(track.id)).toMatchObject([
      { id: b.id, position: 0 },
      { id: a.id, position: 1 },
      { id: c.id, position: 2 },
    ]);
    const move = () =>
      alice.updateTrackExercise(b.id, { position: 2, relatedLessons: [first.id] }, 1);
    const writes = await Promise.allSettled([move(), move()]);
    expect(writes.find((result) => result.status === "rejected")?.reason).toEqual(
      new RangeError(`Track Exercise ${b.id} is at revision 2, expected 1`),
    );
    expect(writes.find((result) => result.status === "fulfilled")?.value).toMatchObject({
      id: b.id,
      position: 2,
      revision: 2,
      hash: blockHash({ ...input.body, id: "original" }),
    });
    expect(await alice.listTrackExercises(track.id)).toMatchObject([
      { id: a.id, position: 0 },
      { id: c.id, position: 1 },
      { id: b.id, position: 2, relatedLessons: [first.id] },
    ]);
    await alice.deleteTrack(track.id);
    expect(await alice.getTrackExercise(b.id)).toBeUndefined();
  });

  async function enrolledExercise(body = explanation) {
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const [send, receive] = await Promise.all(
      ["Send", "Receive"].map((title) =>
        alice.createLesson({
          topicId: topic.id,
          title,
          blocks: [{ type: "theory", markdown: title }],
        }),
      ),
    );
    const exercise = (await alice.createTrackExercise(track.id, {
      body,
      unlockedBy: [send!.id, receive!.id],
      relatedLessons: [send!.id],
    }))!;
    await alice.setTrackVisibility(track.id, "public", true);
    await bob.enrollTrack(handle, track.slug);
    await bob.markLessonRead(send!.id);
    return { track, exercise, send: send!, receive: receive! };
  }

  test("Track Exercises unlock only after this learner reads every required Lesson on an accessible Track", async () => {
    const { track, exercise, send, receive } = await enrolledExercise();
    const other = (await alice.createTrackExercise(track.id, {
      body: explanation,
      unlockedBy: [send.id],
      position: 0,
    }))!;
    await alice.markLessonRead(receive.id);
    expect((await bob.getTrackGraph(track.id))?.exercises).toMatchObject([
      { id: other.id, locked: false, remaining: [], outcome: "not-started" },
      { id: exercise.id, locked: true, remaining: [{ id: receive.id, title: "Receive" }] },
    ]);
    expect(await bob.readTrackExercise(exercise.id)).toBeUndefined();
    await bob.markLessonRead(receive.id);
    const page = await bob.readTrackExercise(exercise.id);
    expect(page).toMatchObject({
      body: { statement: explanation.statement },
      relatedLessons: [{ id: send.id, title: "Send" }],
    });
    expect(JSON.stringify(page)).not.toMatch(/rubric|explanation|Names both|Send before/);
    await bob.leaveTrack(track.id);
    expect(await bob.readTrackExercise(exercise.id)).toBeUndefined();
  });

  test("the catalog only previews the next readable unfinished goal", async () => {
    const { track, exercise, send, receive } = await enrolledExercise({
      ...explanation,
      title: "First",
    });
    const second = (await alice.createTrackExercise(track.id, {
      body: {
        ...explanation,
        title: "Second",
        statement: { ...explanation.statement, goal: "Trace one message." },
      },
      unlockedBy: [send.id],
    }))!;
    const preview = async () =>
      (await bob.getTrackGraph(track.id, "en", { includeExerciseGoal: true }))!.exercises;
    expect(JSON.stringify((await bob.getTrackGraph(track.id))?.exercises)).not.toContain("goal");
    const locked = await preview();
    expect(locked[0]).not.toHaveProperty("goal");
    expect(locked[1]).toMatchObject({ id: second.id, goal: "Trace one message." });
    expect(JSON.stringify(locked)).not.toMatch(
      /rubric|explanation|Names both|Send before|Explain the order/,
    );
    await bob.markLessonRead(receive.id);
    const unlocked = await preview();
    expect(unlocked[0]).toMatchObject({ id: exercise.id, goal: explanation.statement.goal });
    expect(unlocked[1]).not.toHaveProperty("goal");
    await db.$client.query(
      "insert into track_exercise_outcomes(user_id, exercise_owner_id, exercise_id, outcome) values ($1,$2,$3,'solved')",
      [owners[1], owners[0], exercise.id],
    );
    const solved = await preview();
    expect(solved[0]).not.toHaveProperty("goal");
    expect(solved[1]).toMatchObject({ goal: "Trace one message." });
  });

  test("Track Exercise attempts and outcomes require the original Track and Owner", async () => {
    const { exercise } = await enrolledExercise();
    const other = await bob.createTrack("My own Track");
    await expect(
      db.$client.query(
        "insert into exercise_attempts (user_id, track_owner_id, track_id, exercise_id, answer) values ($1,$1,$2,$3,'Answer')",
        [owners[1], other.id, exercise.id],
      ),
    ).rejects.toMatchObject({ code: "23503", constraint: "exercise_attempts_track_exercise_fk" });
    await expect(
      db.$client.query(
        "insert into track_exercise_outcomes (user_id, exercise_owner_id, exercise_id, outcome) values ($1,$1,$2,'solved')",
        [owners[1], exercise.id],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  test("Track Exercise passes accumulate only on the current hash and the first outcome survives edits and retries", async () => {
    const body = {
      type: "exercise" as const,
      introduction: explanation.introduction,
      statement: explanation.statement,
      difficulty: explanation.difficulty,
      capstone: false,
      steps: ["send", "receive"].map((id) => ({
        id,
        instructions: id,
        kind: "explain" as const,
        files: [],
        checks: [],
        hints: [],
        rubric: ["Names the event."],
        explanation: "It happens once.",
      })),
    };
    const { exercise, receive, track } = await enrolledExercise(body);
    const execute = vi.fn();
    const submit = (
      stepId: string,
      assessment?: "got-it" | "not-yet",
      submissionId = randomUUID(),
    ) =>
      bob.checkTrackExercise(
        exercise.id,
        { stepId, submissionId, answer: stepId, assessment },
        execute,
      );
    expect(await submit("send", "got-it")).toBeUndefined();
    await bob.markLessonRead(receive.id);
    await submit("send", "got-it");
    await alice.updateTrackExercise(exercise.id, { body: { ...body, introduction: "Changed." } });
    const pending = (await submit("receive"))!;
    await bob.assessTrackExercise(exercise.id, pending.id, "got-it", {
      assessmentMethod: "agent_review",
    });
    await submit("receive", "not-yet");
    expect(await bob.readTrackExercise(exercise.id)).toMatchObject({
      outcome: "not-started",
      steps: [{ solved: false }, { solved: true }],
    });
    const delivery = randomUUID();
    const saved = await submit("send", "got-it", delivery);
    expect(await submit("send", "got-it", delivery)).toEqual(saved);
    const recent = (await bob.getProgress()).recentExerciseAttempts[0];
    expect(recent).toMatchObject({ exerciseId: exercise.id, versionStatus: "current" });
    expect(recent).not.toHaveProperty("trackOwnerId");
    expect(await bob.revealTrackExerciseSolution(exercise.id, "send")).toMatchObject({
      outcome: "solved",
    });
    await expect(submit("send", "not-yet")).rejects.toThrow(/closed/);
    await expect(bob.assessTrackExercise(exercise.id, pending.id, "not-yet")).rejects.toThrow(
      /closed/,
    );
    await alice.updateTrackExercise(exercise.id, { body });
    expect((await bob.getProgress()).recentExerciseAttempts[0]?.versionStatus).toBe("outdated");
    expect((await bob.getTrackGraph(track.id))?.exercises).toMatchObject([{ outcome: "solved" }]);
    expect(await bob.listReviews()).toMatchObject({ due: [], upcoming: [] });
    expect(execute).not.toHaveBeenCalled();
  });

  async function waitForAuthorLock(tx: Pick<typeof db, "execute">) {
    await vi.waitFor(
      async () => {
        const {
          rows: [state],
        } = await tx.execute<{ waiting: boolean }>(
          // A transaction's pg_stat_activity snapshot can predate the waiting connection.
          sql`select exists(select 1 from pg_locks where not granted and pg_backend_pid()=any(pg_blocking_pids(pid))) as waiting`,
        );
        expect(state?.waiting).toBe(true);
      },
      { timeout: 3000 },
    );
  }

  test("an order Step cannot record a pass during concurrent key replacement", async () => {
    const { track, send, receive } = await enrolledExercise();
    await bob.markLessonRead(receive.id);
    const order = ["c", "a", "b"];
    const body = {
      type: "exercise" as const,
      kind: "order" as const,
      introduction: "Sort the stops.",
      difficulty: "easy" as const,
      capstone: false,
      statement: explanation.statement,
      files: [],
      checks: [],
      hints: [],
      explanation: "Read the route.",
      items: order.map((id) => ({ id, text: id.toUpperCase() })),
    };
    const exercise = (await alice.createTrackExercise(track.id, {
      body,
      unlockedBy: [send.id, receive.id],
    }))!;
    const submit = () =>
      bob.checkTrackExercise(exercise.id, { order }, async () => {
        throw new Error("Unexpected Runner");
      });
    const { pending } = await db.transaction(async (tx) => {
      await forAuditTestUser(tx, owners[0]!).updateTrackExercise(
        exercise.id,
        { body: { ...body, correctOrder: order.toReversed() } },
        exercise.revision,
      );
      const pending = Promise.allSettled([submit()]);
      await waitForAuthorLock(tx);
      return { pending };
    });
    expect((await pending)[0]).toMatchObject({
      status: "rejected",
      reason: new RangeError("The Exercise changed. Reload before checking again."),
    });
    expect(await bob.trackExerciseHistory(exercise.id)).toEqual([]);
    expect(await submit()).toMatchObject({ assessment: "not-yet", inPlace: 1 });
  });

  test.each(["single task", "named Steps"])(
    "%s cannot reuse translated text keys after the source keys change",
    async (shape) => {
      const { track, send } = await enrolledExercise();
      await alice.updateTrack(track.id, { language: "en", availableLanguages: ["en", "ru"] });
      function body(acceptedAnswers: string[]): TrackExerciseInput["body"] {
        const task = {
          kind: "answer" as const,
          mode: "text" as const,
          acceptedAnswers,
          files: [],
          checks: [],
          hints: [],
          explanation: "Check the map.",
        };
        const common = {
          type: "exercise" as const,
          introduction: "Read the map.",
          difficulty: "easy" as const,
          capstone: false,
          statement: explanation.statement,
        };
        return shape === "single task"
          ? { ...common, ...task }
          : {
              ...common,
              steps: [
                { ...task, id: "city", instructions: "Name the capital." },
                {
                  ...task,
                  id: "river",
                  instructions: "Name the river.",
                  acceptedAnswers: ["Tiber"],
                },
              ],
            };
      }
      const translation = (city?: string[], river?: string[]) => ({
        language: "ru" as const,
        exercise: {
          title: "Карта",
          ...(shape === "single task"
            ? { acceptedAnswers: city }
            : {
                steps: [
                  { id: "city", acceptedAnswers: city },
                  { id: "river", acceptedAnswers: river },
                ],
              }),
        },
      });
      const oldKeys = ["Athens", "Athína"];
      const saved = (await alice.createTrackExercise(track.id, {
        body: body(oldKeys),
        unlockedBy: [send.id],
        translation: translation(["Афины"], ["Тибр"]),
      }))!;
      const original = await alice.getTrackExercise(saved.id);
      const redacted = translation();
      for (const keys of [["Rome"], oldKeys.toReversed()]) {
        await expect(
          alice.updateTrackExercise(
            saved.id,
            { body: body(keys), translation: redacted },
            saved.revision,
          ),
        ).rejects.toThrow(new RangeError("Translate acceptedAnswers for every text answer Step."));
        expect(await alice.getTrackExercise(saved.id)).toEqual(original);
      }
      // An explicit replacement for this Step can coexist with a retained key
      // on a different, unchanged Step.
      const current = (await alice.updateTrackExercise(
        saved.id,
        {
          body: body(["Rome"]),
          translation: translation(["Рим"]),
        },
        saved.revision,
      ))!;
      expect(current.translations).toMatchObject([{ language: "ru", status: "current" }]);
      const stale = (await alice.updateTrackExercise(
        saved.id,
        { body: body(["Paris"]) },
        current.revision,
      ))!;
      const staleRead = await alice.getTrackExercise(saved.id);
      expect(staleRead?.translations).toMatchObject([{ language: "ru", status: "stale" }]);
      await expect(
        alice.updateTrackExercise(saved.id, { translation: redacted }, stale.revision),
      ).rejects.toThrow(new RangeError("Translate acceptedAnswers for every text answer Step."));
      expect(await alice.getTrackExercise(saved.id)).toEqual(staleRead);
    },
  );

  test("a translated answer Step cannot commit an old key after a concurrent translation-only edit", async () => {
    const { track, send, receive } = await enrolledExercise();
    await alice.updateTrack(track.id, { language: "en", availableLanguages: ["en", "ru"] });
    await bob.markLessonRead(receive.id);
    const translation = (title: string, key?: string) => ({
      language: "ru" as const,
      exercise: {
        title,
        steps: [{ id: "city", instructions: "Столица?", ...(key && { acceptedAnswers: [key] }) }],
      },
    });
    const exercise = (await alice.createTrackExercise(track.id, {
      body: {
        type: "exercise",
        introduction: "Read the map.",
        difficulty: "easy",
        capstone: false,
        statement: explanation.statement,
        steps: [
          {
            id: "city",
            kind: "answer",
            instructions: "Capital?",
            mode: "text",
            acceptedAnswers: ["Athens"],
            files: [],
            checks: [],
            hints: [],
            explanation: "Follow the map.",
          },
        ],
      },
      unlockedBy: [send.id, receive.id],
      translation: translation("Карта", "Афины"),
    }))!;
    const submit = (answer: string) =>
      bob.checkTrackExercise(
        exercise.id,
        { stepId: "city", answer },
        async () => {
          throw new Error("Unexpected Runner");
        },
        "ru",
      );
    // Hold the author lock while the learner reads and checks against the prior committed key.
    const { updated, pending } = await db.transaction(async (tx) => {
      const updated = (await forAuditTestUser(tx, owners[0]!).updateTrackExercise(
        exercise.id,
        { translation: translation("Карта", "Афины город") },
        exercise.revision,
      ))!;
      const pending = Promise.allSettled([submit("Афины")]);
      await waitForAuthorLock(tx);
      return { updated, pending };
    });
    expect(updated.hash).not.toEqual(exercise.hash);
    expect((await pending)[0]).toMatchObject({
      status: "rejected",
      reason: new RangeError("The Exercise changed. Reload before checking again."),
    });
    expect(await bob.trackExerciseHistory(exercise.id)).toEqual([]);
    expect(await submit("Афины")).toMatchObject({ assessment: "not-yet" });
    const edited = (await alice.updateTrackExercise(
      exercise.id,
      { translation: translation("Другая карта") },
      updated.revision,
    ))!;
    expect(edited.hash).toBe(updated.hash);
    expect(await bob.readTrackExercise(exercise.id, "ru")).toMatchObject({
      body: { title: "Другая карта" },
    });
    expect(await submit("Афины город")).toMatchObject({ assessment: "got-it" });
    expect((await bob.readTrackExercise(exercise.id))?.outcome).toBe("solved");
  }, 10000);

  test("a Track Exercise reveal closes it before an in-flight Check can save, preserving earlier retries", async () => {
    const { exercise, track, receive } = await enrolledExercise({
      ...explanation,
      kind: "predict",
      rubric: undefined,
      files: [
        { role: "readonly", path: "main.js", content: "console.log(1)" },
        { role: "solution", path: "answer.txt", content: "1\n" },
      ],
    });
    expect(await bob.revealTrackExerciseSolution(exercise.id)).toBeUndefined();
    await bob.markLessonRead(receive.id);
    const result = {
      status: "ok" as const,
      stdout: "1\n",
      stderr: "",
      exitCode: 0,
      signal: null,
      stdoutTruncated: false,
      stderrTruncated: false,
      time: { cpu: 1, wall: 1 },
      memory: 1,
    };
    const run = vi.fn(async () => result);
    const input = { prediction: "1", submissionId: randomUUID() };
    const failed = await bob.checkTrackExercise(exercise.id, input, run);
    expect(failed).toMatchObject({ runResults: { status: "fail" } });
    await expect(
      bob.checkTrackExercise(exercise.id, { prediction: "1\n" }, async () => {
        expect(await bob.revealTrackExerciseSolution(exercise.id)).toMatchObject({
          outcome: "solved-with-help",
        });
        return result;
      }),
    ).rejects.toThrow(/closed/);
    expect(await bob.checkTrackExercise(exercise.id, input, run)).toEqual(failed);
    await expect(bob.checkTrackExercise(exercise.id, { prediction: "1\n" }, run)).rejects.toThrow(
      /closed/,
    );
    expect(run).toHaveBeenCalledTimes(1);
    expect(await bob.trackExerciseHistory(exercise.id)).toEqual([failed]);
    expect(await bob.getTrackProgress(track.id)).toMatchObject({
      trackExercises: { total: 1, solved: 0, solvedWithHelp: 1 },
    });
    expect(await bob.listReviews()).toMatchObject({ due: [], upcoming: [] });
    const reset = (await bob.previewTrackReset(track.id))!;
    expect(reset.impact).toMatchObject({ status: "ready", counts: { exercises: 1 } });
    await bob.resetTrackProgress(track.id, reset.snapshot, Date.now() + 10000);
    expect((await bob.getTrackGraph(track.id))?.exercises).toMatchObject([
      { locked: true, outcome: "not-started" },
    ]);
  });

  test.each(["write", "fix"] as const)(
    "reloading a %s Step keeps sanitized hidden-check failure feedback",
    async (kind) => {
      const hiddenTitle = "Boundary";
      const hiddenClue = "Check zero.";
      const { exercise, receive } = await enrolledExercise({
        type: "exercise",
        introduction: "Repair the increment.",
        statement: {
          goal: "Increment a number.",
          requirements: ["Return the next integer."],
          examples: [{ input: "2", output: "3" }],
          constraints: [],
          estimatedMinutes: 5,
        },
        difficulty: "easy",
        capstone: false,
        runtime: "node-26",
        command: "test",
        steps: [
          {
            id: "repair",
            kind,
            instructions: "Correct the function.",
            files: [
              { path: "inc.js", role: "starter", content: "export const inc = (n) => n" },
              { path: "answer.js", role: "solution", content: "export const inc = (n) => n + 1" },
              { path: "inc.test.js", role: "test", content: "test('positive', () => {})" },
              { path: "hidden.js", role: "hiddenTest", content: "test('zero', () => {})" },
            ],
            checks: [
              {
                id: "positive",
                title: "Increments two",
                visibility: "visible",
                onFail: "Check two.",
              },
              { id: "zero", title: hiddenTitle, visibility: "hidden", onFail: hiddenClue },
            ],
            hints: [{ tier: "nudge", text: "Add one." }],
            explanation: "Add one.",
          },
        ],
      });
      await bob.markLessonRead(receive.id);
      const event = (file: string, type: string, data: object) =>
        JSON.stringify({ file, type: "test:" + type, data });
      const submitted = await bob.checkTrackExercise(
        exercise.id,
        { stepId: "repair", files: { "inc.js": "export const inc = (n) => n" } },
        async () => ({
          status: "ok",
          stdout: [
            event("inc.test.js", "pass", { name: "positive" }),
            event("inc.test.js", "summary", { tests: 1, passed: 1, failed: 0, success: true }),
            event("hidden.js", "stdout", { message: "SECRET log" }),
            event("hidden.js", "fail", {
              name: "zero",
              assertion: true,
              message: "SECRET assertion",
            }),
            event("hidden.js", "summary", { tests: 1, passed: 0, failed: 1, success: false }),
          ].join("\n"),
          stderr: "SECRET stack",
          exitCode: 1,
          signal: null,
          stdoutTruncated: false,
          stderrTruncated: false,
          time: { cpu: 1, wall: 1 },
          memory: 1,
        }),
      );
      const hiddenChecks = [{ title: hiddenTitle, onFail: hiddenClue }];
      expect(submitted).toMatchObject({
        runResults: { status: "fail", tests: [{ name: "Increments two", status: "pass" }] },
        hiddenChecks,
      });
      expect(JSON.stringify(submitted)).not.toContain("SECRET");
      const reloaded = await bob.readTrackExercise(exercise.id);
      expect(reloaded?.steps).toMatchObject([
        {
          stepId: "repair",
          solved: false,
          latest: { hiddenChecks, runResults: { status: "fail" } },
        },
      ]);
      expect(JSON.stringify(reloaded?.steps[0]?.latest)).not.toContain("SECRET");
      expect(await bob.trackExerciseHistory(exercise.id, "repair")).toMatchObject([
        { hiddenChecks },
      ]);
    },
  );

  test("Track Exercise links survive moves within the Track and prevent broken memberships", async () => {
    const { id: trackId } = await alice.createTrack("Queues");
    const start = await alice.upsertTopic({ slug: "start", title: "Start" });
    const end = await alice.upsertTopic({ slug: "end", title: "End" });
    const outside = await alice.upsertTopic({ slug: "outside", title: "Outside" });
    await alice.attachTopics(trackId, [start.slug, end.slug]);
    const lesson = (await alice.createLesson({ topicId: start.id, title: "Send" }))!;
    const foreign = await bob.upsertTopic({ slug: "elsewhere", title: "Elsewhere" });
    const other = (await bob.createLesson({ topicId: foreign.id, title: "Receive" }))!;
    const input = { body: explanation, unlockedBy: [lesson.id] };
    await expect(
      alice.createTrackExercise(trackId, { ...input, relatedLessons: [other.id] }),
    ).rejects.toThrow(new RangeError("Link only distinct Lessons from this Track"));
    const saved = (await alice.createTrackExercise(trackId, input))!;
    await expect(
      db.$client.query(
        "insert into track_exercises(user_id,track_id,position,body) values ($1,$2,1,$3)",
        [owners[1], trackId, explanation],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    await expect(
      db.$client.query(
        "insert into track_exercise_translations(user_id,exercise_id,language,source_hash,exercise) values ($1,$2,'ru',$3,'{}')",
        [owners[1], saved.id, saved.hash],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    for (const [owner, source] of [
      [owners[0], other.id],
      [owners[1], other.id],
    ]) {
      await expect(
        db.$client.query(
          "insert into track_exercise_sources(user_id,track_id,exercise_id,lesson_id,block_id) values ($1,$2,$3,$4,'task')",
          [owner, trackId, saved.id, source],
        ),
      ).rejects.toMatchObject({ code: "23503" });
    }
    await expect(alice.moveLesson(lesson.id, undefined, undefined, outside.id)).rejects.toThrow(
      RangeError,
    );
    await expect(
      db.$client.query("update lessons set topic_id=$1 where user_id=$2 and id=$3", [
        outside.id,
        owners[0],
        lesson.id,
      ]),
    ).rejects.toMatchObject({ code: "23503", constraint: "track_exercise_lessons_membership_fk" });
    await expect(alice.deleteLesson(lesson.id)).rejects.toThrow(RangeError);
    await expect(
      db.$client.query("delete from lessons where user_id=$1 and id=$2", [owners[0], lesson.id]),
    ).rejects.toMatchObject({ code: "23503", constraint: "track_exercise_lessons_lesson_fk" });
    expect(await alice.moveLesson(lesson.id, undefined, undefined, end.id)).toMatchObject({
      topicId: end.id,
    });
    await expect(alice.detachTopicFromTrack(trackId, end.id)).rejects.toThrow(RangeError);
    await expect(
      db.$client.query(
        "delete from track_topics where user_id=$1 and track_id=$2 and topic_id=$3",
        [owners[0], trackId, end.id],
      ),
    ).rejects.toMatchObject({ code: "23503", constraint: "track_exercise_lessons_membership_fk" });
    expect(await alice.getTrackExercise(saved.id)).toEqual({
      ...saved,
      auditHash: fixtureAuditHash(explanation),
      audit: "unchecked",
    });
  });

  test("moving a Lesson retries when its former Topic disappears while waiting for a Track", async () => {
    const track = await alice.createTrack("Queues");
    const start = await alice.upsertTopic({ slug: "start", title: "Start" });
    const interim = await alice.upsertTopic({ slug: "interim", title: "Interim" });
    const end = await alice.upsertTopic({ slug: "end", title: "End" });
    await alice.attachTopics(track.id, [start.slug, interim.slug]);
    const lesson = (await alice.createLesson({ topicId: start.id, title: "Send" }))!;
    const { pending } = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from tracks where user_id=${owners[0]} and id=${track.id} for update`,
      );
      const pending = Promise.allSettled([
        alice.moveLesson(lesson.id, undefined, undefined, end.id),
      ]);
      await waitForAuthorLock(tx);
      const author = forAuditTestUser(tx, owners[0]!);
      await author.moveLesson(lesson.id, undefined, undefined, interim.id);
      await tx.execute(sql`delete from topics where user_id=${owners[0]} and id=${start.id}`);
      return { pending };
    });
    expect(await pending).toMatchObject([
      { status: "fulfilled", value: { id: lesson.id, topicId: end.id } },
    ]);
  });

  test("moving a Lesson sees a new linking Track attached while waiting for locks", async () => {
    const track = await alice.createTrack("Queues");
    const lateTrack = await alice.createTrack("Related");
    const start = await alice.upsertTopic({ slug: "start", title: "Start" });
    const end = await alice.upsertTopic({ slug: "end", title: "End" });
    await alice.attachTopics(track.id, [start.slug, end.slug]);
    const lesson = (await alice.createLesson({ topicId: start.id, title: "Send" }))!;
    const { pending, exercise } = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from tracks where user_id=${owners[0]} and id=${track.id} for update`,
      );
      const pending = Promise.allSettled([
        alice.moveLesson(lesson.id, undefined, undefined, end.id),
      ]);
      await waitForAuthorLock(tx);
      const author = forAuditTestUser(tx, owners[0]!);
      await author.attachTopics(lateTrack.id, [start.slug]);
      const exercise = await author.createTrackExercise(lateTrack.id, {
        body: explanation,
        unlockedBy: [lesson.id],
      });
      return { pending, exercise };
    });
    expect(await pending).toMatchObject([
      {
        status: "rejected",
        reason: { name: "RangeError", message: expect.stringContaining(exercise!.id) },
      },
    ]);
    expect((await alice.getLessonDetails(lesson.id))?.topic.id).toBe(start.id);
  });

  test("detaching a Topic waits for a concurrent Track Exercise writer and sees its links", async () => {
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lesson = (await alice.createLesson({ topicId: topic.id, title: "Send" }))!;
    const { pending, exercise } = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from tracks where user_id=${owners[0]} and id=${track.id} for update`,
      );
      const pending = Promise.allSettled([alice.detachTopicFromTrack(track.id, topic.id)]);
      await waitForAuthorLock(tx);
      const exercise = await forAuditTestUser(tx, owners[0]!).createTrackExercise(track.id, {
        body: explanation,
        unlockedBy: [lesson.id],
      });
      return { pending, exercise };
    });
    expect((await pending)[0]).toMatchObject({
      status: "rejected",
      reason: { name: "RangeError", message: expect.stringContaining(exercise!.id) },
    });
  });

  test.each(["Lesson", "Topic"])(
    "deleting a %s waits for an enrolled learner's first read before counting progress",
    async (entity) => {
      const track = await alice.createTrack("Queues");
      const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
      await alice.attachTopics(track.id, [topic.slug]);
      const lesson = (await alice.createLesson({
        topicId: topic.id,
        title: "Send",
        blocks: [{ type: "theory", markdown: "Sending." }],
      }))!;
      await alice.setTrackVisibility(track.id, "public", true);
      await bob.enrollTrack(handle, track.slug);
      const { pending } = await db.transaction(async (tx) => {
        await forAuditTestUser(tx, owners[1]!).markLessonRead(lesson.id);
        const deletion =
          entity === "Lesson" ? alice.deleteLesson(lesson.id) : alice.deleteTopic(topic.id);
        const pending = Promise.allSettled([deletion]);
        await waitForAuthorLock(tx);
        return { pending };
      });
      expect((await pending)[0]).toMatchObject({
        status: "rejected",
        reason: {
          name: "RangeError",
          message: expect.stringContaining("1 learner (Lesson Progress: 1)"),
        },
      });
      expect((await bob.getLessonDetails(lesson.id))?.readAt).toBeInstanceOf(Date);
    },
  );

  test("deleting a Topic rechecks a confirmed revision after a member Track retry", async () => {
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    await alice.openTopic(topic.id);
    const { pending } = await db.transaction(async (tx) => {
      await tx.execute(sql`select id from tracks where id=${track.id} for update`);
      const pending = Promise.allSettled([
        alice.deleteTopic(topic.id, {
          confirmDeleteProgress: true,
          expectedRevision: topic.revision,
        }),
      ]);
      await waitForAuthorLock(tx);
      await forAuditTestUser(tx, owners[0]!).updateTopic(topic.id, { title: "More events" });
      return { pending };
    });
    expect((await pending)[0]).toMatchObject({
      status: "rejected",
      reason: new RangeError(`Topic ${topic.id} is at revision 2, expected 1`),
    });
    await expect(alice.deleteTopic(topic.id)).rejects.toThrow("1 learner (soft-lock opens: 1)");
  });

  test("deleting a Topic waits for a concurrent Exercise writer on a member Track", async () => {
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lesson = (await alice.createLesson({ topicId: topic.id, title: "Send" }))!;
    const { pending, exercise } = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from tracks where user_id=${owners[0]} and id=${track.id} for update`,
      );
      const pending = Promise.allSettled([alice.deleteTopic(topic.id)]);
      await waitForAuthorLock(tx);
      const exercise = await forAuditTestUser(tx, owners[0]!).createTrackExercise(track.id, {
        body: explanation,
        unlockedBy: [lesson.id],
      });
      return { pending, exercise };
    });
    expect((await pending)[0]).toMatchObject({
      status: "rejected",
      reason: {
        name: "RangeError",
        message: expect.stringContaining(
          `${exercise!.id} (Track ${track.id}: unlockedBy and relatedLessons)`,
        ),
      },
    });
  });

  test.each(["attach", "publish"])(
    "deleting a Topic releases it while waiting for a Track held by %s",
    async (operation) => {
      const track = await alice.createTrack("Queues");
      const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
      await alice.attachTopics(track.id, [topic.slug]);
      await alice.createLesson({
        topicId: topic.id,
        title: "Send",
        blocks: [{ type: "theory", markdown: "Sending." }],
      });
      const { pending } = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select id from tracks where user_id=${owners[0]} and id=${track.id} for update`,
        );
        const pending = Promise.allSettled([alice.deleteTopic(topic.id)]);
        await waitForAuthorLock(tx);
        const author = forAuditTestUser(tx, owners[0]!);
        if (operation === "attach")
          expect(await author.attachTopics(track.id, [topic.slug])).toHaveLength(1);
        else
          expect((await author.setTrackVisibility(track.id, "public", true))?.visibility).toBe(
            "public",
          );
        return { pending };
      });
      expect(await pending).toEqual([{ status: "fulfilled", value: { id: topic.id } }]);
    },
  );

  test("the Lesson end previews the selected Track after reading without changing progress", async () => {
    await alice.updateProfile({ onboardedAt: new Date() });
    const track = await alice.createTrack("Queues");
    const start = await alice.upsertTopic({ slug: "send", title: "Send" });
    const end = await alice.upsertTopic({ slug: "receive", title: "Receive" });
    await alice.attachTopics(track.id, [start.slug, end.slug]);
    await alice.addEdge(start.id, end.id);
    const first = (await alice.createLesson({ topicId: start.id, title: "Enqueue" }))!;
    const next = (await alice.createLesson({ topicId: end.id, title: "Dequeue" }))!;
    const step = {
      nextStep: { kind: "study", lessonId: next.id, topicId: end.id },
      secondaryReview: null,
    };
    expect(await footer(first.id, track.id)).toMatchObject(step);
    expect((await alice.getLessonDetails(first.id))?.readAt).toBeNull();
    await alice.markLessonRead(first.id);
    expect(await footer(first.id, track.id)).toMatchObject(step);
    expect(await footer(next.id, track.id)).toEqual({
      nextStep: { kind: "plan" },
      secondaryReview: null,
    });
  });

  test("the Lesson end previews the unlocked Lesson and its secondary Review without writing progress", async () => {
    await alice.updateProfile({ onboardedAt: new Date() });
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Ordering",
      blocks: [
        {
          type: "quiz",
          questions: [
            { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
          ],
        },
      ],
    }))!;
    const dependent = await alice.upsertTopic({ slug: "delivery", title: "Delivery" });
    await alice.attachTopics(track.id, [dependent.slug]);
    await alice.addEdge(topic.id, dependent.id);
    const next = (await alice.createLesson({ topicId: dependent.id, title: "Receive" }))!;
    const preview = await footer(lesson.id, track.id);
    expect(preview).toMatchObject({
      nextStep: { kind: "study", lessonId: next.id, topicId: dependent.id },
      secondaryReview: {
        topicId: topic.id,
        href: "/reviews/" + topic.id + "/practice?track=" + track.slug,
      },
    });
    expect((await alice.getLessonDetails(lesson.id))?.readAt).toBeNull();
    expect(await alice.getMastery(topic.id)).toBeUndefined();
    expect(await alice.getPractice(topic.id)).toBeUndefined();
    await alice.markLessonRead(lesson.id);
    expect(await footer(lesson.id, track.id)).toEqual(preview);
    expect(await footer(next.id, track.id)).toMatchObject({
      nextStep: { kind: "plan" },
      secondaryReview: { topicId: topic.id },
    });
    expect(await alice.listDueReviews(new Date(), 10)).toMatchObject([
      { topicId: topic.id, box: 0 },
    ]);
  });

  test("the Lesson end respects current Quiz evidence and an existing Review schedule", async () => {
    await alice.updateProfile({ onboardedAt: new Date() });
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const quiz = {
      type: "quiz",
      id: "order",
      questions: [
        { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
      ],
    };
    const first = (await alice.createLesson({
      topicId: topic.id,
      title: "Ordering",
      blocks: [quiz, { ...quiz, id: "retry" }],
    }))!;
    const last = (await alice.createLesson({ topicId: topic.id, title: "Delivery" }))!;
    expect(await footer(first.id, track.id)).toMatchObject({
      nextStep: { kind: "study", lessonId: last.id },
      secondaryReview: null,
    });
    await alice.markLessonRead(first.id);
    await alice.recordQuizAttempt(first.id, quiz.id, [1], "ui");
    await alice.updateLesson(first.id, { blocks: [quiz] });
    // The pending mark will earn level 2 directly after the unattempted Quiz was removed.
    expect(await footer(last.id, track.id)).toEqual({
      nextStep: { kind: "plan" },
      secondaryReview: null,
    });
    expect((await alice.markLessonRead(last.id))?.mastery).toBe(2);
    expect(await footer(last.id, track.id)).toEqual({
      nextStep: { kind: "plan" },
      secondaryReview: null,
    });
    const [scheduled] = (await alice.listReviews()).upcoming;
    expect(scheduled?.topicId).toBe(topic.id);

    const extra = (await alice.createLesson({
      topicId: topic.id,
      title: "Retry",
      blocks: [quiz],
    }))!;
    await alice.setMastery(topic.id, 1);
    expect(await footer(extra.id, track.id)).toEqual({
      nextStep: { kind: "plan" },
      secondaryReview: null,
    });
    await alice.markLessonRead(extra.id);
    expect(await footer(extra.id, track.id)).toEqual({
      nextStep: { kind: "plan" },
      secondaryReview: null,
    });
    expect((await alice.listReviews()).upcoming).toMatchObject([
      { topicId: topic.id, dueAt: scheduled!.dueAt, box: scheduled!.box },
    ]);
  });

  test("an open Grill comes before the following Lesson on the dashboard", async () => {
    const track = await alice.createTrack("Events");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lessons = [];
    for (const title of ["Start", "Continue", "Finish"])
      lessons.push((await alice.createLesson({ topicId: topic.id, title }))!);
    const [, current, next] = lessons;
    await alice.startGrill({ trackId: track.id, title: "Recall" });
    expect((await alice.getNextStepState(track.id)).nextStep.kind).toBe("grill");
    expect(await footer(current!.id, track.id)).toMatchObject({
      nextStep: { kind: "study", lessonId: next!.id },
      secondaryReview: null,
    });
  });

  test("standalone navigation stays within the Topic, including its due Review", async () => {
    const other = await alice.upsertTopic({ slug: "other", title: "Other" });
    const track = await alice.createTrack("Queues");
    await alice.attachTopics(track.id, [other.slug]);
    await alice.createLesson({ topicId: other.id, title: "Work" });
    await alice.recordReviewResult(other.id, "weak");
    await db.$client.query("update review_items set due_at=now() where user_id=$1", [owners[0]]);
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    const first = (await alice.createLesson({ topicId: topic.id, title: "Send" }))!;
    const last = (await alice.createLesson({
      topicId: topic.id,
      title: "Receive",
      blocks: [
        {
          type: "quiz",
          questions: [{ prompt: "When?", options: ["Now", "Later"], correctIndex: 1 }],
        },
      ],
    }))!;
    expect(await footer(first.id)).toEqual({
      nextStep: { kind: "study", topicId: topic.id, lessonId: last.id },
      secondaryReview: null,
    });
    await alice.markLessonRead(first.id);
    expect(await footer(last.id)).toMatchObject({
      nextStep: { kind: "plan" },
      secondaryReview: { href: "/reviews/" + topic.id + "/practice" },
    });
  });

  test("the first enrolled read previews a Review before the learner has a same-slug Topic", async () => {
    const track = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Ordering",
      blocks: [
        {
          type: "quiz",
          questions: [{ prompt: "When?", options: ["Now", "Later"], correctIndex: 1 }],
        },
      ],
    }))!;
    await alice.setTrackVisibility(track.id, "public", true);
    await bob.enrollTrack(handle, track.slug);
    expect(await footer(lesson.id, track.id, bob)).toMatchObject({
      nextStep: { kind: "plan" },
      secondaryReview: { title: topic.title, href: null },
    });
    expect(await bob.getTopicBySlug(topic.slug)).toBeUndefined();
    await bob.markLessonRead(lesson.id);
    const anchor = (await bob.getTopicBySlug(topic.slug))!;
    expect(await footer(lesson.id, track.id, bob)).toMatchObject({
      secondaryReview: {
        title: topic.title,
        href: "/reviews/" + anchor.id + "/practice?track=" + track.slug,
      },
    });
  });

  test("Lesson Quiz history returns only the Owner's latest recorded score and answers per Block", async () => {
    const topic = await alice.upsertTopic({ slug: "history", title: "History" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Recall",
      blocks: ["a", "b"].map((id) => ({
        id,
        type: "quiz",
        questions: [
          {
            prompt: "Which?",
            options: [{ text: "A" }, { text: "B" }],
            correctIndex: 0,
            explanation: "First.",
          },
        ],
      })),
    }))!;
    await alice.recordQuizAttempt(lesson.id, "a", [0], "ui");
    await alice.recordQuizAttempt(lesson.id, "b", [0], "ui");
    await alice.recordQuizAttempt(lesson.id, "a", [1], "ui");
    const snapshot = (chosen: string, correct: boolean) => [
      { prompt: "Which?", chosen, correct, unknown: false, hash: expect.any(String) },
    ];
    expect(await alice.latestQuizAttempts(lesson.id)).toEqual([
      {
        lessonId: lesson.id,
        blockId: "a",
        answers: [1],
        correct: 0,
        total: 1,
        questionResults: snapshot("B", false),
      },
      {
        lessonId: lesson.id,
        blockId: "b",
        answers: [0],
        correct: 1,
        total: 1,
        questionResults: snapshot("A", true),
      },
    ]);
    expect(await bob.latestQuizAttempts(lesson.id)).toEqual([]);
  });

  test("the Next Step continues a studied authored Track alongside a due Review from another Track", async () => {
    await alice.updateProfile({ onboardedAt: new Date() });
    const other = await alice.createTrack("React");
    const jsx = await alice.upsertTopic({ slug: "jsx", title: "JSX" });
    const elements = await alice.upsertTopic({ slug: "elements", title: "Elements" });
    await alice.attachTopics(other.id, [elements.slug, jsx.slug]);
    await alice.createLesson({ topicId: elements.id, title: "Rendering" });
    await alice.recordReviewResult(jsx.id, "weak");
    await db.$client.query("update review_items set due_at=now() where user_id=$1", [owners[0]]);
    const current = await alice.createTrack("Node");
    const streams = await alice.upsertTopic({ slug: "streams", title: "Streams" });
    await alice.attachTopics(current.id, [streams.slug]);
    const first = (await alice.createLesson({ topicId: streams.id, title: "Readable" }))!;
    const next = (await alice.createLesson({ topicId: streams.id, title: "Writable" }))!;
    expect(await alice.getDashboard()).toMatchObject({
      continueTrack: null,
      nextStep: { kind: "review", topicId: jsx.id },
      secondaryReview: null,
    });
    await alice.markLessonRead(first.id);
    expect(await alice.getDashboard()).toMatchObject({
      continueTrack: { slug: current.slug, lessonId: next.id },
      nextStep: { kind: "study", topic: { trackId: current.id, firstLessonId: next.id } },
      secondaryReview: { count: 1, href: "/reviews" },
    });
    await alice.markLessonRead(next.id);
    expect(await alice.getDashboard()).toMatchObject({
      continueTrack: null,
      nextStep: { kind: "review", topicId: jsx.id },
      secondaryReview: null,
    });
  });

  test("the Next Step stays with a newly unlocked unwritten Topic ahead of another Track's Review", async () => {
    await alice.updateProfile({ onboardedAt: new Date() });
    const track = await alice.createTrack("Queues");
    const intro = await alice.upsertTopic({ slug: "intro", title: "Introduction" });
    const delivery = await alice.upsertTopic({ slug: "delivery", title: "Delivery" });
    await alice.attachTopics(track.id, [intro.slug, delivery.slug]);
    await alice.addEdge(intro.id, delivery.id);
    const lesson = (await alice.createLesson({ topicId: intro.id, title: "Queue basics" }))!;
    await alice.markLessonRead(lesson.id);

    const other = await alice.createTrack("React");
    const jsx = await alice.upsertTopic({ slug: "jsx", title: "JSX" });
    await alice.attachTopics(other.id, [jsx.slug]);
    await alice.recordReviewResult(jsx.id, "weak");
    await db.$client.query("update review_items set due_at=now() where user_id=$1", [owners[0]]);
    expect(await footer(lesson.id, track.id)).toEqual({
      nextStep: { kind: "awaiting_author", topicId: delivery.id },
      secondaryReview: null,
    });
    expect(await alice.getDashboard()).toMatchObject({
      nextStep: { kind: "awaiting_author", topic: { trackId: track.id, id: delivery.id } },
      continueTrack: null,
      secondaryReview: { count: 1, href: "/reviews" },
    });

    await alice.recordReviewResult(intro.id, "weak");
    await db.$client.query(
      "update review_items set due_at=now() where user_id=$1 and topic_id=$2",
      [owners[0], intro.id],
    );
    expect(await alice.getDashboard()).toMatchObject({
      nextStep: { kind: "review", topicId: intro.id },
      continueTrack: null,
      secondaryReview: { count: 1, href: "/reviews" },
    });

    await alice.addEdge(jsx.id, delivery.id);
    await alice.recordReviewResult(intro.id, "strong");
    expect(await footer(lesson.id, track.id)).toEqual({
      nextStep: { kind: "awaiting_author", topicId: undefined },
      secondaryReview: null,
    });
    expect(await alice.getDashboard()).toMatchObject({
      nextStep: { kind: "awaiting_author", topic: null, track: { id: track.id } },
      continueTrack: null,
      secondaryReview: { count: 1, href: "/reviews" },
    });
  });

  test("the Next Step skips a more recently finished Track and resumes the older active Track", async () => {
    await alice.updateProfile({ onboardedAt: new Date() });
    const active = await alice.createTrack("Queues");
    const queues = await alice.upsertTopic({ slug: "queues", title: "Queues" });
    await alice.attachTopics(active.id, [queues.slug]);
    const first = (await alice.createLesson({ topicId: queues.id, title: "FIFO" }))!;
    const next = (await alice.createLesson({ topicId: queues.id, title: "Delivery" }))!;
    const finished = await alice.createTrack("Timers");
    const timers = await alice.upsertTopic({ slug: "timers", title: "Timers" });
    await alice.attachTopics(finished.id, [timers.slug]);
    const last = (await alice.createLesson({ topicId: timers.id, title: "Delay" }))!;

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
      await alice.markLessonRead(first.id);
      vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
      await alice.markLessonRead(last.id);
      expect(await alice.getDashboard()).toMatchObject({
        continueTrack: { slug: active.slug, lessonId: next.id },
        nextStep: { kind: "study", topic: { trackId: active.id, firstLessonId: next.id } },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  test("the dashboard separates a finished Track, a blocked Track and a Review due today", async () => {
    await alice.updateProfile({ onboardedAt: new Date() });
    const finished = await alice.createTrack("Queues");
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    await alice.attachTopics(finished.id, [topic.slug]);
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Send",
      blocks: [
        {
          type: "quiz",
          id: "when",
          questions: [
            { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
          ],
        },
      ],
    }))!;
    await alice.markLessonRead(lesson.id);
    expect((await alice.getDashboard()).nextStep).toMatchObject({
      kind: "review",
      topicId: topic.id,
    });

    await alice.recordReviewResult(topic.id, "strong");
    const exercise = (await alice.createTrackExercise(finished.id, {
      unlockedBy: [lesson.id],
      body: explanation,
    }))!;
    expect(await alice.getDashboard()).toMatchObject({
      nextStep: {
        kind: "complete",
        practice: { slug: finished.slug, title: finished.title, unsolved: 1 },
      },
    });
    await db.$client.query(
      "insert into track_exercise_outcomes(user_id, exercise_owner_id, exercise_id, outcome) values ($1,$1,$2,'solved')",
      [owners[0], exercise.id],
    );
    expect(await alice.getDashboard()).toMatchObject({
      nextStep: { kind: "complete", practice: null },
    });
    expect((await bob.getDashboard()).nextStep.kind).toBe("first-track");

    await db.$client.query(
      "update review_items set due_at=now() where user_id=$1 and topic_id=$2",
      [owners[0], topic.id],
    );
    expect((await alice.getDashboard()).nextStep).toMatchObject({
      kind: "review",
      topicId: topic.id,
    });

    const blocked = await alice.createTrack("Locks");
    const gate = await alice.upsertTopic({ slug: "gate", title: "Gate" });
    const held = await alice.upsertTopic({ slug: "held", title: "Held" });
    await alice.createLesson({ topicId: gate.id, title: "Closed" });
    await alice.attachTopics(blocked.id, [held.slug]);
    await alice.createLesson({ topicId: held.id, title: "Waiting" });
    await alice.addEdge(gate.id, held.id);
    await alice.recordReviewResult(topic.id, "strong");
    expect((await alice.getDashboard()).nextStep).toEqual({ kind: "plan" });
  });

  test("reading the last Lesson enrolls a level-1 Topic with a Practice Quiz immediately", async () => {
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    const first = (await alice.createLesson({
      topicId: topic.id,
      title: "Ordering",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
          ],
        },
      ],
    }))!;
    const last = (await alice.createLesson({ topicId: topic.id, title: "Delivery" }))!;
    expect((await alice.markLessonRead(first.id))?.mastery).toBe(0);
    expect(await alice.getPractice(topic.id)).toBeUndefined();
    expect(await bob.markLessonRead(last.id)).toBeUndefined();
    const before = Date.now();
    expect((await alice.markLessonRead(last.id))?.mastery).toBe(1);
    expect((await alice.getPractice(topic.id))?.questions).toHaveLength(1);
    const due = await alice.listDueReviews(new Date(), 10);
    expect(due).toMatchObject([{ topicId: topic.id, box: 0, lastResult: null }]);
    expect(due[0]!.dueAt.getTime()).toBeGreaterThanOrEqual(before);
    await alice.markLessonRead(first.id);
    expect(await alice.listDueReviews(new Date(), 10)).toEqual(due);
    expect((await alice.getDashboard()).dueReviewsCount).toBe(1);
    expect(await bob.getPractice(topic.id)).toBeUndefined();
    expect(await bob.listDueReviews(new Date(), 10)).toEqual([]);
  });

  test.each([
    ["Review list", async (owner: typeof alice) => (await owner.listReviews()).due.length],
    [
      "due Reviews",
      async (owner: typeof alice) => (await owner.listDueReviews(new Date(), 10)).length,
    ],
    ["Dashboard", async (owner: typeof alice) => (await owner.getDashboard()).dueReviewsCount],
    ["progress", async (owner: typeof alice) => (await owner.getProgress()).dueReviewsCount],
    ["Next Step", async (owner: typeof alice) => (await owner.getNextStepState()).state.dueReviews],
  ] as const)(
    "%s repairs only this Owner's missing, playable level-1 Reviews",
    async (_, dueCount) => {
      const quiz = {
        type: "quiz",
        questions: [
          { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
        ],
      };
      async function addQuizToReadLesson(owner: typeof alice) {
        const topic = await owner.upsertTopic({ slug: "events", title: "Events" });
        const lesson = (await owner.createLesson({ topicId: topic.id, title: "Ordering" }))!;
        expect((await owner.markLessonRead(lesson.id))?.mastery).toBe(1);
        expect(await owner.listReviews()).toMatchObject({ due: [], upcoming: [] });
        await owner.updateLesson(lesson.id, { blocks: [quiz] });
        return topic.id;
      }
      const foreign = await addQuizToReadLesson(bob);
      const topicId = await addQuizToReadLesson(alice);
      const incomplete = await alice.upsertTopic({ slug: "queues", title: "Queues" });
      await alice.createLesson({ topicId: incomplete.id, title: "Unread", blocks: [quiz] });
      await alice.setMastery(incomplete.id, 1);
      expect(await dueCount(alice)).toBe(1);
      expect(await bob.getPractice(foreign)).toBeUndefined();
      const [item] = await alice.listDueReviews(new Date(), 10);
      expect(item).toMatchObject({ topicId, box: 0, lastReviewedAt: null });
      await dueCount(alice);
      expect(await alice.listDueReviews(new Date(), 10)).toEqual([item]);
    },
  );

  test("assessing a complete Topic at level 1 enrolls it when a Practice Quiz is available", async () => {
    const topic = await alice.upsertTopic({ slug: "jobs", title: "Jobs" });
    const lesson = (await alice.createLesson({ topicId: topic.id, title: "Order" }))!;
    await alice.markLessonRead(lesson.id);
    await alice.setMastery(topic.id, 0);
    await alice.updateLesson(lesson.id, {
      blocks: [
        {
          type: "quiz",
          questions: [
            { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
          ],
        },
      ],
    });
    expect(await alice.listReviews()).toMatchObject({ due: [], upcoming: [] });
    expect(await bob.setMastery(topic.id, 1)).toBeUndefined();
    await alice.setMastery(topic.id, 1);
    expect((await alice.getPractice(topic.id))?.questions).toHaveLength(1);
  });

  test("level-1 Practice retries in 24 hours and a perfect score raises Mastery and advances the Review Box", async () => {
    const topic = await alice.upsertTopic({ slug: "jobs", title: "Jobs" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Ordering",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
            { prompt: "Where?", options: [{ text: "Here" }, { text: "There" }], correctIndex: 0 },
          ],
        },
      ],
    }))!;
    await alice.markLessonRead(lesson.id);
    // An earlier oral Review advanced the Review Box while Mastery stayed at level 1.
    await alice.recordReviewResult(topic.id, "strong");
    async function practice(answers: QuizAnswers, reasks?: QuizReasks) {
      const quiz = (await alice.getPractice(topic.id))!;
      return alice.submitPractice(topic.id, quiz.revision, [
        { lessonId: lesson.id, blockId: "q", answers, reasks },
      ]);
    }
    const before = Date.now();
    const recovered = {
      questionIndex: 1,
      variant: null,
      response: { choice: 0, confidence: "unsure" },
    } as const;
    const partial = await practice([1, 1], [recovered]);
    expect(partial).toMatchObject({
      correct: 1,
      total: 2,
      results: [{ reasks: [{ ...recovered, correct: true }] }],
    });
    const [attempt] = (await alice.getProgress()).recentQuizAttempts;
    expect(attempt?.reasks).toEqual([{ ...recovered, correct: true }]);
    expect((await bob.getProgress()).recentQuizAttempts).toEqual([]);
    await expect(
      db.$client.query(
        "insert into quiz_reasks(user_id,attempt_id,question_index,position,choice,correct) values($1,$2,0,0,0,true)",
        [owners[1], attempt!.id],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    for (const [questionIndex, position, variant, choice, confidence, correct, code] of [
      [1, 1, null, 0, null, true, "23505"],
      [0, 0, null, 0, null, true, "23505"],
      [0, 1, 3, 0, null, true, "23514"],
      [0, 1, null, null, "sure", false, "23514"],
      [0, 1, null, null, null, true, "23514"],
    ]) {
      await expect(
        db.$client.query(
          "insert into quiz_reasks(user_id,attempt_id,question_index,position,variant,choice,confidence,correct) values($1,$2,$3,$4,$5,$6,$7,$8)",
          [owners[0], attempt!.id, questionIndex, position, variant, choice, confidence, correct],
        ),
      ).rejects.toMatchObject({ code });
    }
    expect(partial).toMatchObject({ verdict: "partial", mastery: 1, box: 1 });
    const [retry] = (await alice.listReviews()).upcoming;
    expect(retry!.dueAt.getTime()).toBeGreaterThanOrEqual(before + 86400000);
    expect(retry!.dueAt.getTime()).toBeLessThanOrEqual(Date.now() + 86400000);
    for (const answers of [
      [{ unknown: true }, { unknown: true }],
      [{ choice: 1 }, { unknown: true }],
    ] as const) {
      expect(await practice([...answers])).toMatchObject({
        verdict: "partial",
        box: 1,
        mastery: 1,
        total: 2,
      });
    }
    const [gapReview] = (await alice.listReviews()).upcoming;
    expect(gapReview).toMatchObject({ practiceCorrect: 1, practiceTotal: 2 });
    const passedAt = Date.now();
    expect(await practice([1, 0])).toMatchObject({ verdict: "strong", mastery: 2, box: 2 });
    const [next] = (await alice.listReviews(new Date(Date.now() + 86400000))).upcoming;
    expect(next!.dueAt.getTime()).toBeGreaterThanOrEqual(passedAt + 7 * 86400000);
    expect(next!.dueAt.getTime()).toBeLessThanOrEqual(Date.now() + 7 * 86400000);
    expect((await alice.getMastery(topic.id))?.level).toBe(2);
    expect(await practice([{ unknown: true }, { choice: 1, confidence: "sure" }])).toMatchObject({
      verdict: "weak",
      mastery: 2,
      box: 0,
    });
  });

  test("a passing Quiz Attempt in Practice can raise Mastery with a partial Verdict", async () => {
    const topic = await alice.upsertTopic({ slug: "counting", title: "Counting" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Count to five",
      blocks: [
        {
          type: "quiz",
          id: "count",
          questions: [1, 2, 3, 4, 5].map((n) => ({
            prompt: `What follows ${n}?`,
            options: [{ text: String(n + 1) }, { text: String(n) }],
            correctIndex: 0,
          })),
        },
      ],
    }))!;
    await alice.markLessonRead(lesson.id);
    const practice = (await alice.getPractice(topic.id))!;
    expect(
      await alice.submitPractice(topic.id, practice.revision, [
        { lessonId: lesson.id, blockId: "count", answers: [0, 0, 0, 0, 1] },
      ]),
    ).toMatchObject({ correct: 4, total: 5, mastery: 2, verdict: "partial", box: 0 });
  });

  test("a passed Lesson Quiz starts Practice and one Box 0 review without rescheduling it", async () => {
    const topic = await alice.upsertTopic({ slug: "timers", title: "Timers" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Timers",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
          ],
        },
      ],
    }))!;
    expect(await alice.getPractice(topic.id)).toBeUndefined();
    const before = Date.now();
    await alice.recordQuizAttempt(lesson.id, "q", [1], "ui");
    const reviews = (await alice.listReviews()).upcoming;
    expect(reviews).toMatchObject([{ topicId: topic.id, box: 0, lastResult: null }]);
    expect(reviews[0]!.dueAt.getTime()).toBeGreaterThanOrEqual(before + 86400000 - 10);
    expect(reviews[0]!.dueAt.getTime()).toBeLessThanOrEqual(Date.now() + 86400000);
    expect((await alice.getPractice(topic.id))?.questions).toHaveLength(1);
    await alice.recordReviewResult(topic.id, "strong");
    const scheduled = (await alice.listReviews()).upcoming;
    expect(scheduled).toMatchObject([{ box: 1 }]);
    for (const level of [2, 3, 2] as const) await alice.setMastery(topic.id, level);
    expect((await alice.listReviews()).upcoming).toEqual(scheduled);
  });

  test("Track authoring counts every member and limits empty Topics in membership order", async () => {
    const track = await alice.createTrack({ title: "Runtime" });
    const slugs = ["last", "ready", "first", "middle", "timers", "queues", "tasks"];
    const members = await alice.upsertTopics(slugs.map((slug) => ({ slug, title: slug })));
    await alice.attachTopics(track.id, slugs);
    await alice.createLesson({
      topicId: members.find((t) => t.slug === "ready")!.id,
      title: "Read",
    });
    const next = await alice.nextTopicsToAuthor(track.id);
    expect(next.map((t) => t.slug)).toEqual(["last", "first", "middle", "timers", "queues"]);
    expect(await alice.getTrackAuthoring(track.id, 2)).toEqual({
      track: { id: track.id, slug: track.slug },
      totalTopics: 7,
      emptyTopics: 6,
      next: next.slice(0, 2),
    });
    expect(await bob.getTrackAuthoring(track.id)).toBeUndefined();
  });

  test("two concurrent writers with the same expected revision cannot both commit", async () => {
    const topic = await alice.upsertTopic({ slug: "race", title: "Race" });
    const lesson = (await alice.createLesson({ topicId: topic.id, title: "Original" }))!;
    const guard = { expectedRevision: lesson.revision };
    const block = { type: "theory", markdown: "Written once." };
    const writes = await Promise.allSettled([
      alice.updateLesson(lesson.id, { title: "Revised" }, undefined, guard),
      alice.insertLessonBlock(lesson.id, block, undefined, undefined, guard),
    ]);
    const conflict = `Lesson ${lesson.id} is at revision 2, expected 1`;
    expect(writes.filter((write) => write.status === "fulfilled")).toHaveLength(1);
    expect(writes.find((write) => write.status === "rejected")?.reason).toEqual(
      new RangeError(conflict),
    );
    const winner = await alice.getLesson(lesson.id);
    expect(winner?.revision).toBe(2);
    for (const dryRun of [false, true]) {
      await expect(
        alice.editLessonBlocks(lesson.id, [{ op: "insert", block }], undefined, {
          ...guard,
          dryRun,
        }),
      ).rejects.toThrow(conflict);
      await expect(
        alice.updateLessonBlock(lesson.id, "unknown", block, "ru", { ...guard, dryRun }),
      ).rejects.toThrow(conflict);
    }
    await expect(alice.getLesson(lesson.id)).resolves.toEqual(winner);
    await expect(
      bob.updateLesson(lesson.id, { title: "Foreign" }, undefined, guard),
    ).resolves.toBeUndefined();
  });

  test("literal replacements count matches, preview deltas and roll back the entire batch", async () => {
    const topic = await alice.upsertTopic({ slug: "literal", title: "Literal" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Matching",
      blocks: [
        { id: "sample", type: "code", language: "js", code: "a.b a.b" },
        {
          id: "quiz",
          type: "quiz",
          questions: [
            { prompt: "Choose", options: [{ text: "a.b" }, { text: "axb" }], correctIndex: 0 },
          ],
        },
      ],
    }))!;
    const edits = [
      {
        op: "patch",
        blockId: "quiz",
        replace: { path: "questions[0].options[0].text", find: "a.b", with: "$&" },
      },
      {
        op: "patch",
        blockId: "sample",
        replace: { path: "code", find: "a.b", with: "$&", count: 2 },
      },
    ] as const;
    const preview = await alice.editLessonBlocks(lesson.id, edits, undefined, { dryRun: true });
    expect(preview?.results).toMatchObject([
      { textCharsDelta: -1, codeCharsDelta: 0 },
      { textCharsDelta: 0, codeCharsDelta: -2 },
    ]);
    await expect(
      alice.editLessonBlocks(lesson.id, [
        edits[0],
        {
          ...edits[1],
          replace: { ...edits[1].replace, count: 1 },
        },
      ]),
    ).rejects.toThrow(/Op 1:.*code.*2 occurrences/);
    await expect(
      alice.editLessonBlocks(
        lesson.id,
        [
          {
            ...edits[1],
            replace: { ...edits[1].replace, with: "x".repeat(3000) },
          },
        ],
        undefined,
        { failOnWarning: true },
      ),
    ).rejects.toThrow(/6001 characters of code/);
    await expect(alice.getLesson(lesson.id)).resolves.toEqual(lesson);
    const saved = await alice.editLessonBlocks(lesson.id, edits);
    expect(saved?.blocks).toMatchObject([
      { code: "$& $&" },
      { questions: [{ options: [{ text: "$&" }, { text: "axb" }] }] },
    ]);
  });

  test("a Track programme includes readable Lessons in order and only this learner's progress", async () => {
    const topic = await alice.upsertTopic({ slug: "events", title: "Events" });
    const foreign = await bob.upsertTopic({ slug: "events", title: "Other events" });
    await bob.createLesson({ topicId: foreign.id, title: "Private", blocks: [] });
    const last = (await alice.createLesson({
      topicId: topic.id,
      title: "Second",
      position: 2,
      blocks: [],
    }))!;
    await alice.createLesson({ topicId: topic.id, title: "First", position: 1, blocks: [] });
    await alice.markLessonRead(last.id);
    const rows = await alice.listLessonSummaries([topic.id, foreign.id]);
    expect(rows.map(({ topicId, title, readAt }) => [topicId, title, !!readAt])).toEqual([
      [topic.id, "First", false],
      [topic.id, "Second", true],
    ]);
    expect(await alice.listLessonSummaries([])).toEqual([]);
  });

  test("reading all three Lessons unlocks the next Topic with a 2/3 latest Quiz Attempt", async () => {
    await bob.updateProfile({ onboardedAt: new Date() });
    const source = await alice.createTrack({ title: "Queues", slug: fixtureIdentity("queues") });
    const first = await alice.upsertTopic({ slug: "events", title: "Events" });
    const second = await alice.upsertTopic({ slug: "queues", title: "Queues" });
    await alice.attachTopics(source.id, [first.slug, second.slug]);
    await alice.addEdge(first.id, second.id);
    await alice.createLesson({
      topicId: second.id,
      title: "Delivery",
      blocks: [{ type: "theory", markdown: "Deliver a message." }],
    });
    for (let position = 1; position <= 3; position++) {
      await alice.createLesson({
        topicId: first.id,
        title: "Events " + position,
        position,
        blocks: [
          {
            type: "quiz",
            id: "q",
            questions: ["A", "B", "C"].map((prompt) => ({
              prompt,
              options: [{ text: "True" }, { text: "False" }],
              correctIndex: 0,
            })),
          },
        ],
      });
    }
    await alice.setTrackVisibility(source.id, "public", true);
    const track = (await bob.enrollTrack(handle, source.slug))!;
    const events = first;
    const queues = second;
    const quizzes = await bob.listLessonSummaries(events.id);
    const [next] = await bob.listLessonSummaries(queues.id);
    expect(quizzes).toHaveLength(3);
    for (const [index, lesson] of quizzes.entries()) {
      await bob.recordQuizAttempt(lesson.id, "q", index === 1 ? [0, 0, 1] : [0, 0, 0], "ui");
      await bob.markLessonRead(lesson.id);
    }
    const enrolled = await bob.listLessonSummaries([events.id, queues.id]);
    expect(enrolled.filter((row) => row.readAt).map((row) => row.id)).toEqual(
      quizzes.map((row) => row.id),
    );
    expect(
      (await alice.listLessonSummaries([events.id, queues.id])).every((row) => !row.readAt),
    ).toBe(true);
    const anchor = (await bob.getTopicBySlug(first.slug))!;
    const graph = await bob.getTrackGraph(track.trackId);
    expect(graph?.topics[0]).toMatchObject({ level: 1, readCount: 3 });
    expect(graph?.suggestedNextTopics.map((topic) => topic.id)).toEqual([queues.id]);
    expect(graph?.nextAction).toEqual({ kind: "lesson", lessonId: next!.id, started: true });
    expect(await footer(quizzes.at(-1)!.id, track.trackId, bob)).toMatchObject({
      nextStep: { kind: "study", lessonId: next!.id, topicId: queues.id },
      secondaryReview: { href: "/reviews/" + anchor.id + "/practice?track=" + track.slug },
    });
    expect(await bob.getDashboard()).toMatchObject({
      nextStep: { kind: "review", topicId: anchor.id },
      continueTrack: { completed: 1, total: 2, lessonId: next!.id },
    });
    await bob.recordReviewResult(anchor.id, "strong");
    expect(await bob.getDashboard()).toMatchObject({
      nextStep: { kind: "study", topic: { id: queues.id, firstLessonId: next!.id } },
      tracks: [{ completed: 1 }],
      continueTrack: { completed: 1, total: 2, lessonId: next!.id },
    });
    const authored = await bob.createTrack("Timers");
    const timers = await bob.upsertTopic({ slug: "timers", title: "Timers" });
    await bob.attachTopics(authored.id, [timers.slug]);
    await bob.recordReviewResult(timers.id, "weak");
    await db.$client.query(
      "update review_items set due_at=now() where user_id=$1 and topic_id=$2",
      [owners[1], timers.id],
    );
    expect(await bob.getDashboard()).toMatchObject({
      nextStep: { kind: "study", topic: { trackId: track.trackId, firstLessonId: next!.id } },
      continueTrack: { slug: track.slug, lessonId: next!.id },
      secondaryReview: { count: 1, href: "/reviews" },
    });
    expect(await bob.suggestedTopics(10, track.trackId)).toMatchObject([
      { id: queues.id, firstLessonId: next!.id },
    ]);
    expect((await alice.getTrackGraph(track.trackId))?.topics.every((t) => t.readCount === 0)).toBe(
      true,
    );
  });

  test("the SQL and Track board agree across reading, Quiz and Mastery states", async () => {
    const track = await alice.createTrack("Readiness");
    const dependent = await alice.upsertTopic({ slug: "next", title: "Next" });
    await alice.attachTopics(track.id, [dependent.slug]);
    const next = (await alice.createLesson({ topicId: dependent.id, title: "Next" }))!;
    for (const withQuiz of [false, true]) {
      const source = await alice.upsertTopic({
        slug: withQuiz ? "quiz" : "theory",
        title: "Source",
      });
      const sourceTrack = await alice.createTrack(source.slug);
      await alice.attachTopics(sourceTrack.id, [source.slug]);
      await alice.addEdge(source.id, dependent.id);
      for (const [lessonCount, readCount] of [
        [0, 0],
        [2, 1],
        [2, 2],
      ] as const) {
        if (lessonCount && readCount === 1) {
          const input = {
            topicId: source.id,
            title: "Read",
            blocks: withQuiz
              ? [
                  {
                    type: "quiz" as const,
                    id: "q",
                    questions: [
                      {
                        prompt: "Which?",
                        options: [{ text: "A" }, { text: "B" }],
                        correctIndex: 0,
                      },
                    ],
                  },
                ]
              : [],
          };
          const read = (await alice.createLesson(input))!;
          await alice.createLesson({ ...input, title: "Unread" });
          await alice.markLessonRead(read.id);
        } else if (readCount === 2) {
          const unread = (await alice.listLessonRows(source.id)).find((row) => !row.readAt)!;
          await alice.markLessonRead(unread.lesson.id);
        }
        for (const level of [0, 1, 2, 4] as const) {
          await alice.setMastery(source.id, level);
          const reading = { level, lessonCount, readCount };
          const graph = (await alice.getTrackGraph(track.id))!;
          const ready = graph.suggestedNextTopics.some((t) => t.id === dependent.id);
          expect(ready).toBe(satisfiesPrerequisite(reading));
          expect(ready).toBe(readCount === 2 || level >= 2);
          expect(graph.nextLesson?.id === next.id).toBe(ready);
          const progress = await alice.getProgress();
          expect(progress.perTrack.find((t) => t.trackId === sourceTrack.id)?.completed).toBe(
            Number(isTopicComplete(reading)),
          );
        }
      }
      await alice.removeEdge(source.id, dependent.id);
    }
    expect(await bob.suggestedTopics(10, track.id)).toEqual([]);
  });

  test("Track actions remain available across small DAGs and progress states", async () => {
    for (let mask = 0; mask < 8; mask++) {
      const track = await alice.createTrack("DAG " + mask);
      const topics = await alice.upsertTopics(
        ["a", "b", "c"].map((key) => ({ slug: key + mask, title: key })),
      );
      await alice.attachTopics(
        track.id,
        topics.map((t) => t.slug),
      );
      const edges = [
        [0, 1],
        [1, 2],
        [0, 2],
      ].flatMap(([from, to], i) =>
        mask & (1 << i) ? [{ from: topics[from!]!.slug, to: topics[to!]!.slug }] : [],
      );
      if (edges.length) await alice.addEdges(edges);
      const graph = async () => (await alice.getTrackGraph(track.id))!;
      expect((await graph()).nextAction).toEqual({ kind: "awaiting_author" });
      for (const topic of topics)
        await alice.createLesson({ topicId: topic.id, title: topic.title });
      for (const topic of topics) {
        const [lesson] = await alice.listLessonSummaries(topic.id);
        expect((await graph()).nextAction).toMatchObject({ kind: "lesson", lessonId: lesson!.id });
        await alice.markLessonRead(lesson!.id);
      }
      expect((await graph()).nextAction).toEqual({ kind: "finished" });
    }
  });

  test("both read prerequisites unlock a dependent even with an unassessed Exercise", async () => {
    const track = await alice.createTrack("Prerequisites");
    const [a, b, c] = await alice.upsertTopics(
      ["a", "b", "c"].map((slug) => ({ slug, title: slug })),
    );
    await alice.attachTopics(track.id, ["a", "b", "c"]);
    await alice.addEdges([
      { from: "a", to: "c" },
      { from: "b", to: "c" },
    ]);
    const first = (await alice.createLesson({ topicId: a!.id, title: "Read" }))!;
    const second = (await alice.createLesson({ topicId: b!.id, title: "Try" }))!;
    await sourceExercise(db, alice, track.id, second.id, "ex");
    const last = (await alice.createLesson({ topicId: c!.id, title: "Next" }))!;
    await pastAttempt(db, alice, second.id, "ex", "Two");
    await alice.markLessonRead(first.id);
    expect((await alice.getTrackGraph(track.id))?.suggestedNextTopics.map((t) => t.id)).toEqual([
      b!.id,
    ]);
    await alice.markLessonRead(second.id);
    await alice.setMastery(a!.id, 0);
    expect((await alice.getTrackGraph(track.id))?.nextAction).toEqual({
      kind: "lesson",
      lessonId: last.id,
      started: true,
    });
    await alice.markLessonRead(last.id);
    const finished = await alice.getTrackGraph(track.id);
    expect(finished?.nextAction).toEqual({ kind: "finished" });
    expect(finished?.nextTopicId).toBeUndefined();
  });

  test("Track learning starts and continues with the first unread Lesson in Track order", async () => {
    const track = await alice.createTrack("Runtime");
    const other = await alice.createTrack("Scheduling");
    const queues = await alice.upsertTopic({ slug: "queues", title: "Queues" });
    const clocks = await alice.upsertTopic({ slug: "clocks", title: "Clocks" });
    await alice.attachTopics(track.id, ["queues", "clocks"]);
    await alice.attachTopics(other.id, ["clocks"]);
    const later = (await alice.createLesson({ topicId: queues.id, title: "Drain", position: 20 }))!;
    const first = (await alice.createLesson({ topicId: queues.id, title: "Fill", position: 10 }))!;
    const last = (await alice.createLesson({ topicId: clocks.id, title: "Ticks" }))!;
    const next = async (id: string) => (await alice.getTrackGraph(id))?.nextLesson;

    expect(await next(track.id)).toEqual({ id: first.id, started: false });
    await alice.markLessonRead(first.id);
    expect(await next(track.id)).toEqual({ id: later.id, started: true });
    expect(await next(other.id)).toEqual({ id: last.id, started: false });
    await alice.markLessonRead(later.id);
    expect(await next(track.id)).toEqual({ id: last.id, started: true });
    await alice.markLessonRead(last.id);
    expect(await next(track.id)).toBeNull();
  });

  test("Track learning skips empty and blocked Topics and offers unread Lessons at any Mastery", async () => {
    const track = await alice.createTrack("Scheduling");
    const next = async () => (await alice.getTrackGraph(track.id))?.nextLesson;
    expect(await next()).toBeNull();
    const clocks = await alice.upsertTopic({ slug: "clocks", title: "Clocks" });
    const timers = await alice.upsertTopic({ slug: "timers", title: "Timers" });
    await alice.attachTopics(track.id, ["timers"]);
    expect((await alice.getTrackGraph(track.id))?.nextAction).toEqual({ kind: "awaiting_author" });
    const lesson = (await alice.createLesson({ topicId: timers.id, title: "Timer delay" }))!;
    await alice.addEdge(clocks.id, timers.id);
    expect(await next()).toBeNull();
    await alice.setMastery(clocks.id, 2);
    expect(await next()).toEqual({ id: lesson.id, started: false });
    await alice.setMastery(timers.id, 4);
    expect(await next()).toEqual({ id: lesson.id, started: false });
    await alice.markLessonRead(lesson.id);
    expect(await next()).toBeNull();
  });

  test("an empty prerequisite with earned Mastery permits study but still needs authored Lessons to finish", async () => {
    const track = await alice.createTrack("Queues");
    const prerequisite = await alice.upsertTopic({ slug: "events", title: "Events" });
    const dependent = await alice.upsertTopic({ slug: "queues", title: "Queues" });
    await alice.attachTopics(track.id, [prerequisite.slug, dependent.slug]);
    await alice.addEdge(prerequisite.id, dependent.id);
    const lesson = (await alice.createLesson({ topicId: dependent.id, title: "Delivery" }))!;
    const graph = () => alice.getTrackGraph(track.id);
    expect(await graph()).toMatchObject({
      nextAction: { kind: "awaiting_author" },
      nextTopicId: prerequisite.id,
    });
    await alice.setMastery(prerequisite.id, 2);
    expect(await graph()).toMatchObject({
      nextAction: { kind: "lesson", lessonId: lesson.id, started: false },
      nextTopicId: dependent.id,
    });
    await alice.markLessonRead(lesson.id);
    expect(await graph()).toMatchObject({
      nextAction: { kind: "awaiting_author" },
      nextTopicId: prerequisite.id,
    });
    expect((await alice.getProgress()).perTrack).toMatchObject([{ completed: 1, total: 2 }]);
  });

  test("Lesson navigation ranks memberships, prerequisites and sparse Lesson positions", async () => {
    const first = await alice.createTrack({ title: "Timers", slug: fixtureIdentity("timers") });
    const second = await alice.createTrack("Runtime");
    const timers = await alice.upsertTopic({ slug: "timers", title: "Timers" });
    const tasks = await alice.upsertTopic({ slug: "tasks", title: "Tasks" });
    const lesson = (await alice.createLesson({
      topicId: timers.id,
      title: "Delay",
      blocks: [{ type: "theory", markdown: "Timers wait." }],
      position: 42,
    }))!;
    await alice.createLesson({
      topicId: timers.id,
      title: "Registration",
      blocks: [{ type: "theory", markdown: "Register the timer." }],
      position: 10,
    });
    expect((await alice.getLessonDetails(lesson.id))?.tracks).toEqual([]);
    await alice.attachTopicToTrack(first.id, timers.id, 10);
    await alice.attachTopicToTrack(first.id, tasks.id, 20);
    await alice.attachTopicToTrack(second.id, tasks.id, 8);
    await alice.attachTopicToTrack(second.id, timers.id, 8);
    await alice.addEdges([{ from: "tasks", to: "timers" }]);
    expect((await alice.getLessonDetails(lesson.id))?.tracks).toEqual([
      { id: first.id, slug: first.slug, title: first.title, topicOrdinal: 1 },
      { id: second.id, slug: second.slug, title: second.title, topicOrdinal: 2 },
    ]);
    expect(await bob.getLessonDetails(lesson.id)).toBeUndefined();
    expect(await bob.openTopic(timers.id)).toBeUndefined();
    await alice.createLesson({
      topicId: tasks.id,
      title: "Tasks",
      blocks: [{ type: "theory", markdown: "Queue a task." }],
    });
    await alice.setTrackVisibility(first.id, "public", true);
    const preview = await publicReader(db).lesson(handle, first.slug, lesson.id);
    expect(preview).toMatchObject({ topicTitle: "Timers", topicOrdinal: 2, lessonOrdinal: 2 });
  });

  test("a Lesson reports Track graphs for readiness and remembers one open per Topic", async () => {
    const track = await alice.createTrack("Locks");
    const clocks = await alice.upsertTopic({ slug: "clocks", title: "Clocks" });
    const timers = await alice.upsertTopic({ slug: "timers", title: "Timers" });
    await alice.attachTopics(track.id, ["clocks", "timers"]);
    await alice.addEdge(clocks.id, timers.id);
    const clockLesson = (await alice.createLesson({ topicId: clocks.id, title: "Tick" }))!;
    const lesson = (await alice.createLesson({
      topicId: timers.id,
      title: "Delay",
      blocks: [{ type: "theory", markdown: "Timer delay is not a promise." }],
    }))!;
    const draft = (await alice.createLesson({
      topicId: (await alice.upsertTopic({ slug: "draft", title: "Draft" })).id,
      title: "Notes",
    }))!;
    const blocked = await alice.getLessonDetails(lesson.id);
    expect(blocked?.opened).toBe(false);
    expect(blocked?.graphs).toMatchObject([
      {
        trackId: track.id,
        topics: [
          {
            id: clocks.id,
            title: "Clocks",
            level: 0,
            lessonCount: 1,
            readCount: 0,
            lessonId: clockLesson.id,
          },
          {
            id: timers.id,
            title: "Timers",
            level: 0,
            lessonCount: 1,
            readCount: 0,
            lessonId: lesson.id,
          },
        ],
        edges: [{ from: clocks.id, to: timers.id }],
      },
    ]);
    expect((await alice.getLessonDetails(draft.id))?.graphs).toEqual([]);
    expect(await alice.markLessonRead(lesson.id)).toMatchObject({ mastery: 1 });
    expect((await alice.getLessonDetails(lesson.id))?.opened).toBe(false);
    expect(await bob.openTopic(timers.id)).toBeUndefined();
    expect((await alice.openTopic(timers.id))?.topicId).toBe(timers.id);
    expect((await alice.getLessonDetails(lesson.id))?.opened).toBe(true);
    expect((await alice.openTopic(timers.id))?.topicId).toBe(timers.id);
    expect(await bob.getLessonDetails(clockLesson.id)).toBeUndefined();
  });

  test("Track Slugs transliterate titles and allocate collision suffixes within each Owner", async () => {
    for (const [title, slug] of [
      ["Основы сетей", "osnovy-setey"],
      ["Основы сетей", "osnovy-setey-2"],
      ["Osnovy SETEY", "osnovy-setey-3"],
      ["а".repeat(121), "a".repeat(120)],
      ["а".repeat(121), "a".repeat(118) + "-2"],
    ] as const) {
      expect((await alice.createTrack(title)).slug).toBe(slug);
    }
    expect((await bob.createTrack("Основы сетей")).slug).toBe("osnovy-setey");
  });

  test("Track creation uses the explicit language, then the Owner preference, then the title", async () => {
    expect((await alice.createTrack("SQL")).language).toBe("en");
    expect((await alice.createTrack("SQL • Ї")).language).toBe("ru");
    expect((await alice.createTrack("SQL • ҂")).language).toBe("en");
    await alice.updateProfile({ preferredLanguage: "ru" });
    expect((await alice.createTrack("SQL")).language).toBe("ru");
    await alice.updateProfile({ preferredLanguage: "en" });
    expect((await alice.createTrack("Основы")).language).toBe("en");
    const track = await alice.createTrack({ title: "Основы", language: "pt-br" });
    expect(track.language).toBe("pt-br");
    expect((await alice.updateTrack(track.id, "Новый"))?.language).toBe("pt-br");
    expect((await alice.updateTrack(track.id, { language: "de" }))?.language).toBe("de");
    await expect(alice.updateTrack(track.id, { language: "DE" })).rejects.toThrow();
    await expect(alice.createTrack({ title: "X", language: "" })).rejects.toThrow();
  });

  test("new Track Slugs avoid UUIDs and reserved route segments", async () => {
    const track = await alice.createTrack("Custom slug");
    for (const reserved of ["new", "edit", "enroll", randomUUID()]) {
      expect((await alice.createTrack(reserved)).slug).toBe(reserved + "-2");
      await expect(alice.updateTrack(track.id, { slug: reserved })).rejects.toThrow();
    }
  });

  test("publishing waits for an uncommitted Lesson deletion and rechecks the stored content", async () => {
    const track = await alice.createTrack({ title: "Queues", slug: fixtureIdentity("queues") });
    const topic = await alice.upsertTopic({ slug: "queue", title: "Queue" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Jobs",
      blocks: [{ type: "theory", markdown: "Each job runs in order." }],
    }))!;
    await db.transaction(async (deleting) => {
      await forAuditTestUser(deleting, owners[0]!).deleteLesson(lesson.id);
      await expect(
        db.transaction(async (publishing) => {
          await publishing.execute(sql`set local lock_timeout = '250ms'`);
          await forAuditTestUser(publishing, owners[0]!).setTrackVisibility(
            track.id,
            "public",
            true,
          );
        }),
      ).rejects.toMatchObject({ cause: { code: "55P03" } });
    });
    await expect(alice.setTrackVisibility(track.id, "public", true)).rejects.toThrow(
      "Topic queue has no Lessons",
    );
    expect(await alice.getTrack(track.id)).toMatchObject({ visibility: "private" });
    expect(await alice.termsAcceptance()).toMatchObject({ version: null });
  });

  test("only one Public Track can claim a slug, and unpublishing releases it", async () => {
    const source = await alice.createTrack({
      title: "Shared name",
      slug: fixtureIdentity("shared-name"),
    });
    await alice.setTrackVisibility(source.id, "public", true);
    const copy = await bob.createTrack({ title: "Other published Track", slug: source.slug });
    expect(copy).toMatchObject({ slug: source.slug, visibility: "private" });
    const conflict = `Track slug "${source.slug}" is already used by @${handle}`;
    await expect(bob.setTrackVisibility(copy.id, "public", true)).rejects.toThrow(conflict);
    expect(await bob.getTrack(copy.id)).toMatchObject({ visibility: "private" });
    await bob.updateTrack(copy.id, { slug: fixtureIdentity("different-name") });
    await bob.setTrackVisibility(copy.id, "public", true);
    await expect(bob.updateTrack(copy.id, { slug: source.slug })).rejects.toThrow(conflict);
    await bob.setTrackVisibility(copy.id, "private");
    await bob.updateTrack(copy.id, { slug: source.slug });
    await alice.setTrackVisibility(source.id, "private");
    expect(await bob.setTrackVisibility(copy.id, "public")).toMatchObject({
      slug: source.slug,
      visibility: "public",
    });
  });

  test("simultaneous public slug claims have one winner and the database rejects a duplicate", async () => {
    const slug = fixtureIdentity("claim");
    const [first, second] = await Promise.all([alice.createTrack(slug), bob.createTrack(slug)]);
    const claims = await Promise.allSettled([
      alice.setTrackVisibility(first.id, "public", true),
      bob.setTrackVisibility(second.id, "public", true),
    ]);
    expect(claims.filter((claim) => claim.status === "fulfilled")).toHaveLength(1);
    const aliceWon = claims[0].status === "fulfilled";
    const holder = aliceWon ? handle : await bob.getPublicHandle();
    expect(claims.find((claim) => claim.status === "rejected")?.reason.message).toBe(
      `Track slug "${slug}" is already used by @${holder}`,
    );
    await expect(
      db.$client.query("update tracks set visibility = 'public' where id = $1", [
        aliceWon ? second.id : first.id,
      ]),
    ).rejects.toMatchObject({
      code: "23505",
      constraint: "tracks_shared_slug_unique",
    });
  });

  test("Terms Acceptance belongs to the Owner and is required for each new terms version", async () => {
    const track = await alice.createTrack({
      title: "Visibility",
      slug: fixtureIdentity("visibility"),
    });
    expect(await bob.setTrackVisibility(track.id, "public", true)).toBeUndefined();
    await expect(alice.setTrackVisibility(track.id, "public")).rejects.toThrow("Publishing rules");
    const history = async () =>
      (
        await db.$client.query(
          "select document, version, accepted_at, source from terms_acceptances where user_id=$1 order by id",
          [owners[0]],
        )
      ).rows;
    const publishedVersion = async () =>
      (await db.$client.query("select published_terms_version from tracks where id=$1", [track.id]))
        .rows[0].published_terms_version;
    expect(await history()).toEqual([]);
    expect(await alice.setTrackVisibility(track.id, "public", true)).toMatchObject({
      visibility: "public",
    });
    expect(await publishedVersion()).toBe(LEGAL_TERMS_VERSION);
    const first = {
      document: "terms",
      version: LEGAL_TERMS_VERSION,
      accepted_at: (await alice.termsAcceptance())!.at,
      source: "publish",
    };
    await alice.setTrackVisibility(track.id, "public");
    expect(await history()).toEqual([first]);
    expect(await alice.termsAcceptance()).toEqual({
      version: LEGAL_TERMS_VERSION,
      at: expect.any(Date),
    });
    await db.$client.query("update users set accepted_terms_version='2026-12-09' where id=$1", [
      owners[0],
    ]);
    expect(await alice.setTrackVisibility(track.id, "private")).toMatchObject({
      visibility: "private",
    });
    expect(await publishedVersion()).toBeNull();
    await expect(alice.setTrackVisibility(track.id, "public")).rejects.toThrow("Publishing rules");
    expect(await alice.getTrack(track.id)).toMatchObject({ visibility: "private" });
    expect(await alice.setTrackVisibility(track.id, "public", true)).toMatchObject({
      visibility: "public",
    });
    expect(await alice.termsAcceptance()).toMatchObject({ version: LEGAL_TERMS_VERSION });
    expect(await history()).toEqual([
      first,
      { ...first, accepted_at: (await alice.termsAcceptance())!.at },
    ]);
    expect(await bob.termsAcceptance()).toEqual({ version: null, at: null });
  });

  test("concurrent starts preserve the learner’s Topic and show the author’s Lessons", async () => {
    const track = await alice.createTrack({
      title: "Runtime",
      slug: fixtureIdentity("runtime"),
      language: "pt-br",
    });
    await bob.updateProfile({ preferredLanguage: "ru" });
    const topic = await alice.upsertTopic({ slug: "runtime", title: "Source topic" });
    await alice.attachTopicToTrack(track.id, topic.id, 3);
    await alice.createLesson({
      topicId: topic.id,
      title: "Study",
      blocks: [{ type: "theory", markdown: "Study the runtime." }],
      position: 7,
    });
    await alice.setTrackVisibility(track.id, "public", true);
    const existing = await bob.upsertTopic({ slug: "runtime", title: "My topic" });
    const starts = await Promise.all([
      bob.enrollTrack(handle, track.slug),
      bob.enrollTrack(handle, track.slug),
    ]);
    expect(starts.filter((s) => s?.created)).toHaveLength(1);
    expect(starts[1]?.id).toBe(starts[0]?.id);
    expect(await bob.listTracks()).toHaveLength(1);
    expect(await bob.getTopicBySlug("runtime")).toEqual(existing);
    expect(await bob.listLessonsForTopic(existing.id)).toEqual([]);
    expect(await bob.listLessonsForTopic(topic.id)).toMatchObject([
      { title: "Study", position: 7 },
    ]);
    for (const start of starts)
      expect((await bob.getTrackGraph(start!.trackId))?.topics).toMatchObject([
        { id: topic.id, title: "Source topic", position: 3 },
      ]);
  });

  test("Topic Slugs deduplicate for one Owner and resolve independently for another", async () => {
    const input = { slug: "react/state", title: "State", summary: "State updates" };
    const a = await alice.upsertTopic(input);
    expect(
      await alice.upsertTopic({ ...input, title: "Render state", summary: null }),
    ).toMatchObject({ id: a.id, title: "Render state", summary: null });
    expect(await bob.getTopicBySlug(input.slug)).toBeUndefined();
    const b = await bob.upsertTopic(input);
    expect(b.id).not.toBe(a.id);
    expect(await alice.getTopic(b.id)).toBeUndefined();
    expect(await alice.getTopicBySlug(input.slug)).toMatchObject({ id: a.id });
    expect(await bob.listTopics()).toEqual([b]);
  });

  test("edges and graph membership require both endpoints and the Track to belong to the Owner", async () => {
    const a = await alice.upsertTopic({ slug: "a", title: "A" });
    const next = await alice.upsertTopic({ slug: "b", title: "B" });
    const foreign = await bob.upsertTopic({ slug: "private", title: "Private" });
    const track = await alice.createTrack({
      title: "A",
      description: "Graph",
      sources: { repo: "https://github.com/o/r" },
    });
    const other = await bob.createTrack("B");
    const edge = await alice.addEdge(a.slug, next.id);
    expect(await alice.addEdge(a.id, a.slug)).toBeUndefined();
    expect(await alice.addEdge(a.id, foreign.id)).toBeUndefined();
    expect(await bob.addEdge(foreign.slug, next.id)).toBeUndefined();
    expect(await bob.listEdges()).toEqual([]);
    expect(await bob.removeEdge(a.id, next.id)).toBeUndefined();
    expect(await alice.listEdges([a.id, next.id])).toEqual([edge]);
    expect(await alice.listEdges([a.id])).toEqual([]);
    await alice.attachTopicToTrack(track.id, a.id, 0);
    await bob.attachTopicToTrack(other.id, foreign.id, 0);
    expect(await alice.attachTopicToTrack(track.id, foreign.id, 1)).toBeUndefined();
    expect(await alice.attachTopicToTrack(other.id, a.id, 1)).toBeUndefined();
    expect(await alice.attachTopicToTrack(other.id, foreign.id, 5)).toBeUndefined();
    expect(await alice.detachTopicFromTrack(other.id, foreign.id)).toBeUndefined();
    expect(await alice.getTrackGraph(other.id)).toBeUndefined();
    expect(await alice.getTrackGraph(track.id)).toMatchObject({
      topics: [{ id: a.id, level: 0, lessonCount: 0 }],
      edges: [],
    });
    await alice.attachTopicToTrack(track.id, next.id, 1);
    expect(await alice.getTrackGraph(track.id)).toMatchObject({
      topics: [{ id: a.id }, { id: next.id }],
      edges: [edge],
    });
    expect(await bob.getTrackGraph(other.id)).toMatchObject({
      topics: [{ id: foreign.id, position: 0 }],
    });
    expect(await alice.removeEdge(a.id, next.slug)).toEqual(edge);
    expect(await alice.detachTopicFromTrack(track.id, next.id)).toMatchObject({ topicId: next.id });
    await expect(
      db.$client.query(
        "insert into topic_edges(user_id,from_topic_id,to_topic_id) values ($1,$2,$3)",
        [owners[0], a.id, foreign.id],
      ),
    ).rejects.toMatchObject({ code: "23503" });
  });

  test("addEdges rejects a cycle and writes none of that batch", async () => {
    await alice.upsertTopic({ slug: "event-loop", title: "Event loop" });
    await alice.upsertTopic({ slug: "microtasks", title: "Microtasks" });
    await alice.upsertTopic({ slug: "promises", title: "Promises" });
    await alice.upsertTopic({ slug: "streams", title: "Streams" });
    await alice.addEdges([
      { from: "event-loop", to: "microtasks" },
      { from: "microtasks", to: "promises" },
    ]);
    const cycle = "TopicEdges form a cycle: event-loop → microtasks → promises → event-loop.";
    await expect(
      alice.addEdges([
        { from: "event-loop", to: "streams" },
        { from: "promises", to: "event-loop" },
      ]),
    ).rejects.toThrow(cycle);
    await expect(alice.addEdge("promises", "event-loop")).rejects.toThrow(cycle);
    expect(await alice.listEdges()).toHaveLength(2);
  });

  test("concurrent addEdge and addEdges cannot commit opposite TopicEdges", async () => {
    const a = await alice.upsertTopic({ slug: "a", title: "A" });
    const b = await alice.upsertTopic({ slug: "b", title: "B" });
    const result = await db.transaction(async (batchTx) => {
      const {
        rows: [connection],
      } = await batchTx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
      const { batch } = await db.transaction(async (singleTx) => {
        await forAuditTestUser(singleTx, owners[0]!).addEdge(a.id, b.id);
        let finished = false;
        const batch = Promise.allSettled([
          forAuditTestUser(batchTx, owners[0]!).addEdges([{ from: "b", to: "a" }]),
        ]).finally(() => {
          finished = true;
        });

        // Hold the first edge uncommitted until the other connection finishes or waits for it.
        await vi.waitFor(async () => {
          const {
            rows: [state],
          } = await singleTx.execute<{ waiting: boolean }>(
            sql`select pg_backend_pid() = any(pg_blocking_pids(${connection!.pid})) as waiting`,
          );
          expect(finished || state?.waiting).toBe(true);
        });
        return { batch };
      });
      return batch;
    });
    expect(await alice.listEdges()).toMatchObject([{ fromTopicId: a.id, toTopicId: b.id }]);
    expect(result[0]).toMatchObject({
      status: "rejected",
      reason: new RangeError("TopicEdges form a cycle: a → b → a."),
    });
  });

  test("a repeatable-read edge writer must retry if another write committed after its snapshot", async () => {
    const a = await alice.upsertTopic({ slug: "a", title: "A" });
    const b = await alice.upsertTopic({ slug: "b", title: "B" });
    await expect(
      db.transaction(
        async (tx) => {
          const catalog = forAuditTestUser(tx, owners[0]!);
          expect(await catalog.listEdges()).toEqual([]);
          await alice.addEdge(a.id, b.id);
          await catalog.addEdges([{ from: "b", to: "a" }]);
        },
        { isolationLevel: "repeatable read" },
      ),
    ).rejects.toMatchObject({ cause: { code: "40001" } });
    await expect(alice.addEdges([{ from: "b", to: "a" }])).rejects.toThrow("a → b → a");
    expect(await alice.listEdges()).toMatchObject([{ fromTopicId: a.id, toTopicId: b.id }]);
  });

  test("questionnaire and Track updates preserve earlier fields and validate sources", async () => {
    const patch = {
      stack: ["Rust"],
      experience: "senior",
      yearsOfExperience: 9,
      goals: ["Learn"],
      notes: "Evenings",
      onboardedAt: new Date(),
    } satisfies ProfileQuestionnaire;
    const updated = await alice.updateProfile(patch);
    expect(updated).toMatchObject(patch);
    expect(await alice.updateProfile(["New goal"])).toMatchObject({
      ...patch,
      goals: ["New goal"],
    });
    expect(await bob.getProfile()).toMatchObject({ stack: [], onboardedAt: null });
    const track = await alice.createTrack("Test");
    await alice.updateTrack(track.id, {
      sources: { docs: ["https://example.org"] },
      description: "Read docs",
    });
    expect(await alice.updateTrack(track.id, "New")).toMatchObject({
      title: "New",
      sources: { docs: ["https://example.org"] },
      description: "Read docs",
    });
    await expect(
      alice.updateTrack(track.id, { sources: { repo: "http://example.org" } }),
    ).rejects.toThrow();
  });

  test("Lessons, read receipts and scored Quiz attempts are shared across the Owner's Tracks only", async () => {
    const topic = await alice.upsertTopic({ slug: "sql", title: "SQL" });
    const blocks: LessonBlocks = [
      { id: "intro", type: "theory", markdown: "A query reads rows." },
      {
        id: "check",
        type: "quiz",
        questions: [
          { prompt: "Pick", options: [{ text: "one" }, { text: "two" }], correctIndex: 1 },
        ],
      },
    ];
    const input = { topicId: topic.id, title: "Queries", position: 1, blocks };
    const lesson = (await alice.createLesson(input))!;
    expect(await bob.createLesson(input)).toBeUndefined();
    expect(await bob.getLesson(lesson.id)).toBeUndefined();
    expect(await bob.listLessonsForTopic(topic.id)).toBeUndefined();
    expect(await bob.updateLesson(lesson.id, { title: "changed" })).toBeUndefined();
    expect(await bob.markLessonRead(lesson.id)).toBeUndefined();
    expect(await bob.recordQuizAttempt(lesson.id, "check", [1], "mcp")).toBeUndefined();
    expect(await alice.listLessonsForTopic(topic.id)).toEqual([lesson]);
    expect(await alice.updateLesson(lesson.id, { summary: "Intro", position: 0 })).toMatchObject({
      summary: "Intro",
      blocks,
    });
    await expect(
      alice.updateLesson(lesson.id, { blocks: [...blocks, ...blocks] }),
    ).rejects.toThrow();
    await expect(
      alice.createLesson({ ...input, blocks: [...blocks, ...blocks] }),
    ).rejects.toThrow();
    const read = await alice.markLessonRead(lesson.id);
    expect(read).toMatchObject({ mastery: 1 });
    expect(await alice.markLessonRead(lesson.id)).toMatchObject({ id: read!.id });
    expect(await alice.recordQuizAttempt(lesson.id, "absent", [1], "ui")).toBeUndefined();
    expect(await alice.recordQuizAttempt(lesson.id, "intro", [0], "ui")).toBeUndefined();
    for (const answers of [[], [2], [-1], [0.5], [1, 1]])
      await expect(alice.recordQuizAttempt(lesson.id, "check", answers, "ui")).rejects.toThrow();
    for (const answers of [
      [{}],
      [{ choice: 0, unknown: true }],
      [{ unknown: true, confidence: "sure" }],
      [{ choice: 2 }],
      [{ choice: 0, reasoning: "A guess" }],
    ] as const)
      await expect(
        // @ts-expect-error Exercise runtime validation of malformed Quiz responses.
        alice.recordQuizAttempt(lesson.id, "check", [...answers], "ui"),
      ).rejects.toThrow();
    await alice.setMastery(topic.id, 1, "Read the example");
    const gap = await alice.recordQuizAttempt(lesson.id, "check", [{ unknown: true }], "ui");
    expect(gap).toMatchObject({
      answers: [null],
      correct: 0,
      total: 1,
      mastery: 1,
      perQuestion: [null],
      questionResults: [{ unknown: true, chosen: null, correct: null }],
    });
    expect(gap!.questionResults[0]).not.toHaveProperty("confidence");
    expect((await alice.getProgress()).recentQuizAttempts[0]).toMatchObject({
      answers: [null],
      questionResults: gap!.questionResults,
    });
    const wrong = await alice.recordQuizAttempt(
      lesson.id,
      "check",
      [{ choice: 0, confidence: "sure" }],
      "ui",
    );
    expect(wrong).toMatchObject({
      mastery: 1,
      questionResults: [{ chosen: "one", correct: false, unknown: false, confidence: "sure" }],
    });
    expect(wrong!.questionResults[0]).not.toHaveProperty("reasoning");
    expect(
      await alice.recordQuizAttempt(
        lesson.id,
        "check",
        [{ choice: 1, confidence: "unsure" }],
        "ui",
      ),
    ).toMatchObject({ mastery: 2, correct: 1 });
    expect(await alice.getMastery(topic.id)).toMatchObject({
      level: 2,
      evidence: null,
    });
    expect(await alice.recordQuizAttempt(lesson.id, "check", [1], "mcp")).toMatchObject({
      correct: 1,
      total: 1,
      source: "mcp",
    });
    expect(await alice.recordQuizAttempt(lesson.id, "check", [0], "ui")).toMatchObject({
      correct: 0,
      total: 1,
      source: "ui",
    });
    for (const title of ["First", "Second"]) {
      const track = await alice.createTrack(title);
      await alice.attachTopicToTrack(track.id, topic.id, 0);
      await alice.setMastery(topic.id, 3, "Explained");
      await alice.recordQuizAttempt(lesson.id, "check", [{ unknown: true }], "ui");
      expect(await alice.getMastery(topic.id)).toMatchObject({ level: 3, evidence: "Explained" });
      expect(await alice.getTrackGraph(track.id)).toMatchObject({
        topics: [{ id: topic.id, lessonCount: 1, level: 3 }],
      });
    }
  });

  test("Block edits keep the other Blocks, read time and Quiz Attempts, and stay inside the Owner", async () => {
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops" });
    const quiz = {
      type: "quiz" as const,
      id: "q",
      questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 }],
    };
    const code = { type: "code" as const, id: "sample", language: "js", code: "1" };
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Turns",
      blocks: [{ type: "theory", markdown: "Hello" }, code, quiz],
    }))!;
    const introId = lesson.blocks[0]!.id;
    expect(introId).toMatch(/^[0-9a-f-]{36}$/);
    expect(lesson.blocks[1]).toEqual(code);
    const read = await alice.markLessonRead(lesson.id);
    expect(await alice.recordQuizAttempt(lesson.id, "q", [1], "ui")).toMatchObject({
      mastery: 2,
      blockId: "q",
    });
    const revised = {
      type: "theory" as const,
      markdown: "Hello, fixed.",
    };
    const updated = (await alice.updateLessonBlock(lesson.id, introId, revised))!;
    expect(updated.blocks.map(({ id, type }) => [id, type])).toEqual([
      [introId, "theory"],
      ["sample", "code"],
      ["q", "quiz"],
    ]);
    expect(updated.blocks[0]).toMatchObject(revised);
    expect(updated.blocks[1]).toEqual(code);
    expect(updated.blocks[2]).toEqual(quiz);
    const inserted = (await alice.insertLessonBlock(
      lesson.id,
      { type: "callout", variant: "tip", markdown: "One pass." },
      "sample",
    ))!;
    expect(inserted.blocks.map((block) => block.id)).toEqual([
      introId,
      "sample",
      inserted.blocks[2]!.id,
      "q",
    ]);
    expect(inserted.blocks[1]).toEqual(code);
    expect(inserted.blocks[3]).toEqual(quiz);
    const moved = (await alice.moveLessonBlock(lesson.id, "q"))!;
    expect(moved.blocks.map((block) => block.id)).toEqual([
      "q",
      introId,
      "sample",
      inserted.blocks[2]!.id,
    ]);
    expect(moved.blocks[0]).toEqual(quiz);
    const after = (await alice.moveLessonBlock(lesson.id, introId, "sample"))!;
    expect(after.blocks.map((block) => block.id)).toEqual([
      "q",
      "sample",
      introId,
      inserted.blocks[2]!.id,
    ]);
    expect(await alice.moveLessonBlock(lesson.id, "q", "q")).toMatchObject({
      blocks: after.blocks,
    });
    const deleted = (await alice.deleteLessonBlock(lesson.id, inserted.blocks[2]!.id))!;
    expect(deleted.blocks).toEqual([quiz, code, { ...revised, id: introId }]);
    expect(await alice.markLessonRead(lesson.id)).toMatchObject({ id: read!.id, mastery: 2 });
    const stored = await db.$client.query<{ block_id: string }>(
      "select block_id from quiz_attempts where lesson_id = $1",
      [lesson.id],
    );
    expect(stored.rows).toEqual([{ block_id: "q" }]);
    expect(await alice.updateLessonBlock(lesson.id, "missing", revised)).toBeUndefined();
    expect(await alice.insertLessonBlock(lesson.id, revised, "missing")).toBeUndefined();
    expect(await alice.deleteLessonBlock(lesson.id, "missing")).toBeUndefined();
    expect(await alice.moveLessonBlock(lesson.id, "missing")).toBeUndefined();
    for (const foreign of [
      bob.updateLessonBlock(lesson.id, introId, revised),
      bob.insertLessonBlock(lesson.id, revised),
      bob.deleteLessonBlock(lesson.id, introId),
      bob.moveLessonBlock(lesson.id, "q", introId),
    ])
      expect(await foreign).toBeUndefined();
    expect(await alice.getLesson(lesson.id)).toMatchObject({ blocks: deleted.blocks });
    await expect(
      alice.updateLessonBlock(lesson.id, introId, { ...revised, id: "other" }),
    ).rejects.toThrow(/blockId/);
    await expect(alice.insertLessonBlock(lesson.id, code)).rejects.toThrow(/unique/i);
    const replaced = (await alice.updateLesson(lesson.id, {
      blocks: [{ type: "theory", markdown: "Fresh" }, quiz],
    }))!;
    expect(replaced.blocks[1]).toEqual(quiz);
    expect(replaced.blocks[0]!.id).not.toBe(introId);
    expect(await alice.deleteLessonBlock(lesson.id, "q")).toMatchObject({
      blocks: [replaced.blocks[0]],
    });
    expect(
      (
        await db.$client.query("select block_id from quiz_attempts where lesson_id = $1", [
          lesson.id,
        ])
      ).rows,
    ).toEqual([{ block_id: "q" }]);
    expect(await alice.markLessonRead(lesson.id)).toMatchObject({ id: read!.id, mastery: 2 });
    expect(await alice.getMastery(topic.id)).toMatchObject({ level: 2 });
  });

  test("Lessons can be inserted between others and reordered without changing ids or progress", async () => {
    const topic = await alice.upsertTopic({ slug: "order", title: "Order" });
    const other = await alice.upsertTopic({ slug: "other", title: "Other" });
    const quiz = {
      id: "q",
      type: "quiz" as const,
      questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
    };
    const first = (await alice.createLesson({
      topicId: topic.id,
      title: "First",
      blocks: [quiz],
    }))!;
    const third = (await alice.createLesson({ topicId: topic.id, title: "Third", blocks: [] }))!;
    const second = (await alice.createLesson({
      topicId: topic.id,
      title: "Second",
      blocks: [],
      afterLessonId: first.id,
    }))!;
    expect(second.id).not.toBe(first.id);
    expect(await alice.listLessonSummaries(topic.id)).toMatchObject([
      { id: first.id, position: 0, title: "First" },
      { id: second.id, position: 1, title: "Second" },
      { id: third.id, position: 2, title: "Third" },
    ]);
    const appended = (await alice.createLesson({
      topicId: topic.id,
      title: "Fourth",
      blocks: [],
      afterLessonId: null,
    }))!;
    expect(await alice.listLessonSummaries(topic.id)).toMatchObject([
      { id: first.id, position: 0 },
      { id: second.id, position: 1 },
      { id: third.id, position: 2 },
      { id: appended.id, position: 3 },
    ]);
    const before = await alice.listLessonSummaries(topic.id);
    expect(
      await alice.createLesson({
        topicId: topic.id,
        title: "Missing",
        blocks: [],
        afterLessonId: randomUUID(),
      }),
    ).toBeUndefined();
    const elsewhere = (await alice.createLesson({
      topicId: other.id,
      title: "Elsewhere",
      blocks: [],
    }))!;
    expect(
      await alice.createLesson({
        topicId: topic.id,
        title: "Cross",
        blocks: [],
        afterLessonId: elsewhere.id,
      }),
    ).toBeUndefined();
    expect(await bob.moveLesson(first.id, second.id)).toBeUndefined();
    expect(await alice.listLessonSummaries(topic.id)).toEqual(before);

    const read = await alice.markLessonRead(first.id);
    expect(await alice.recordQuizAttempt(first.id, "q", [0], "ui")).toMatchObject({
      lessonId: first.id,
      blockId: "q",
    });
    const movedDown = (await alice.moveLesson(second.id, third.id))!;
    expect(movedDown.id).toBe(second.id);
    expect(movedDown.updatedAt).toEqual((await alice.getLesson(second.id))?.updatedAt);
    expect(await alice.listLessonSummaries(topic.id)).toMatchObject([
      { id: first.id, position: 0 },
      { id: third.id, position: 1 },
      { id: second.id, position: 2 },
      { id: appended.id, position: 3 },
    ]);
    const movedUp = (await alice.moveLesson(second.id, first.id))!;
    expect(movedUp.id).toBe(second.id);
    expect(await alice.listLessonSummaries(topic.id)).toMatchObject([
      { id: first.id, position: 0 },
      { id: second.id, position: 1 },
      { id: third.id, position: 2 },
      { id: appended.id, position: 3 },
    ]);
    expect(await alice.moveLesson(appended.id)).toMatchObject({ id: appended.id, position: 0 });
    expect(await alice.listLessonSummaries(topic.id)).toMatchObject([
      { id: appended.id, position: 0 },
      { id: first.id, position: 1 },
      { id: second.id, position: 2 },
      { id: third.id, position: 3 },
    ]);
    expect(await alice.moveLesson(appended.id, appended.id)).toMatchObject({
      id: appended.id,
      position: 0,
    });
    expect(await alice.listLessonSummaries(topic.id)).toMatchObject([
      { id: appended.id, position: 0 },
      { id: first.id, position: 1 },
      { id: second.id, position: 2 },
      { id: third.id, position: 3 },
    ]);
    expect(await alice.moveLesson(first.id, randomUUID())).toBeUndefined();
    expect(await alice.moveLesson(first.id, elsewhere.id)).toBeUndefined();
    expect(await bob.moveLesson(first.id)).toBeUndefined();
    expect(await alice.listLessonSummaries(topic.id)).toMatchObject([
      { id: appended.id, position: 0 },
      { id: first.id, position: 1 },
      { id: second.id, position: 2 },
      { id: third.id, position: 3 },
    ]);
    expect(await alice.markLessonRead(first.id)).toMatchObject({ id: read!.id });
    expect(
      (
        await db.$client.query(
          "select lesson_id, block_id from quiz_attempts where lesson_id = $1",
          [first.id],
        )
      ).rows,
    ).toEqual([{ lesson_id: first.id, block_id: "q" }]);
    expect((await alice.getLesson(first.id))?.blocks).toEqual([quiz]);
  });

  test("editLessonBlocks applies every op or writes nothing", async () => {
    const topic = await alice.upsertTopic({ slug: "batch", title: "Batch" });
    const quiz = {
      id: "q",
      type: "quiz" as const,
      questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 }],
    };
    const code = { type: "code" as const, id: "sample", language: "js", code: "1" };
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Turns",
      blocks: [{ type: "theory", markdown: "Hello" }, code, quiz],
    }))!;
    const introId = lesson.blocks[0]!.id;
    const read = await alice.markLessonRead(lesson.id);
    await alice.recordQuizAttempt(lesson.id, "q", [1], "ui");
    await expect(
      alice.editLessonBlocks(lesson.id, [
        { op: "update", blockId: introId, block: { type: "theory", markdown: "Changed" } },
        { op: "delete", blockId: "missing" },
        { op: "insert", block: { type: "theory", markdown: "Nope" } },
      ]),
    ).rejects.toThrow(/Op 1: Not found/);
    expect(await alice.getLesson(lesson.id)).toMatchObject({ blocks: lesson.blocks });
    const edited = (await alice.editLessonBlocks(lesson.id, [
      { op: "update", blockId: introId, block: { type: "theory", markdown: "Changed" } },
      {
        op: "insert",
        block: { type: "callout", id: "note", variant: "tip", markdown: "One pass." },
        afterBlockId: "sample",
      },
      { op: "insert", block: { type: "theory", id: "fresh", markdown: "New" } },
      { op: "update", blockId: "fresh", block: { type: "theory", markdown: "New, fixed." } },
      { op: "move", blockId: "q" },
      { op: "delete", blockId: "note" },
    ]))!;
    expect(edited.id).toBe(lesson.id);
    expect(edited.blocks.map((block) => block.id)).toEqual(["q", "fresh", introId, "sample"]);
    expect(edited.blocks[0]).toEqual(quiz);
    expect(edited.blocks[1]).toMatchObject({ markdown: "New, fixed." });
    expect(edited.blocks[2]).toMatchObject({ id: introId, markdown: "Changed" });
    expect(edited.blocks[3]).toEqual(code);
    await expect(
      alice.editLessonBlocks(lesson.id, [
        { op: "move", blockId: "q", afterBlockId: "sample" },
        {
          op: "update",
          blockId: introId,
          block: { type: "theory", markdown: "Again", id: "other" },
        },
      ]),
    ).rejects.toThrow(/Op 1: Block id "other" does not match blockId /);
    expect(await alice.getLesson(lesson.id)).toMatchObject({ blocks: edited.blocks });
    expect(await bob.editLessonBlocks(lesson.id, [{ op: "delete", blockId: "q" }])).toBeUndefined();
    expect(await alice.markLessonRead(lesson.id)).toMatchObject({ id: read!.id });
    expect(
      (
        await db.$client.query(
          "select lesson_id, block_id from quiz_attempts where lesson_id = $1",
          [lesson.id],
        )
      ).rows,
    ).toEqual([{ lesson_id: lesson.id, block_id: "q" }]);
  });

  test("a dry run rolls back Lesson edits and failOnWarning rejects a limit", async () => {
    const topic = await alice.upsertTopic({ slug: "limits", title: "Limits", language: "en" });
    const exercise = {
      type: "code" as const,
      language: "js",
      id: "try",
      title: "Change the score.",
      code: "let score = 1",
    };
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Size",
      blocks: [exercise],
    }))!;
    const before = (await alice.getLesson(lesson.id))!;
    const preview = (await alice.editLessonBlocks(
      lesson.id,
      [
        { op: "update", blockId: "try", block: { ...exercise, code: "let score = 20" } },
        { op: "insert", block: { type: "code", id: "c1", language: "js", code: "const a = 1" } },
      ],
      undefined,
      { dryRun: true },
    ))!;
    expect(preview.revision).toBe(before.revision);
    expect(preview.updatedAt).toEqual(before.updatedAt);
    expect(preview.blocks.map((block) => block.id)).toEqual(["c1", "try"]);
    const nextSolution = "let score = 20";
    const inserted = { type: "code" as const, id: "c1", language: "js", code: "const a = 1" };
    expect(preview.results).toEqual([
      {
        index: 0,
        op: "update",
        blockId: "try",
        ...lessonCharChange(
          lessonCharCounts([exercise]),
          lessonCharCounts([{ ...exercise, code: nextSolution }]),
        ),
      },
      {
        index: 1,
        op: "insert",
        blockId: "c1",
        ...lessonCharChange(undefined, lessonCharCounts([inserted])),
      },
    ]);
    expect(preview.textCharsBefore).toBe(lessonCharCounts([exercise]).textChars);
    expect(preview.codeCharsBefore).toBe(exercise.code.length);
    expect(lessonCharCounts(preview.blocks)).toEqual({
      textChars: lessonCharCounts([{ ...exercise, code: nextSolution }]).textChars,
      codeChars: nextSolution.length + inserted.code.length,
    });
    expect(await alice.getLesson(lesson.id)).toEqual(before);
    await alice.updateLessonBlock(lesson.id, "try", { ...exercise, title: "Измените счёт." }, "ru");
    expect((await alice.presentLesson((await alice.getLesson(lesson.id))!, "ru")).translation).toBe(
      "up_to_date",
    );
    const stored = await db.$client.query(
      "select blocks, source_revision, updated_at from lesson_translations where lesson_id = $1",
      [lesson.id],
    );
    const original = (await alice.editLessonBlocks(
      lesson.id,
      [{ op: "update", blockId: "try", block: { ...exercise, title: "Changed prompt." } }],
      undefined,
      { dryRun: true },
    ))!;
    expect(original.revision).toBe(before.revision);
    expect(original.updatedAt).toEqual(before.updatedAt);
    expect((await alice.presentLesson((await alice.getLesson(lesson.id))!, "ru")).translation).toBe(
      "up_to_date",
    );
    const translated = (await alice.updateLessonBlock(
      lesson.id,
      "try",
      { ...exercise, title: "ПРЕВЬЮ" },
      "ru",
      { dryRun: true },
    ))!;
    expect(translated.blocks[0]).toMatchObject({ title: "ПРЕВЬЮ", code: "let score = 1" });
    expect(
      (
        await db.$client.query(
          "select blocks, source_revision, updated_at from lesson_translations where lesson_id = $1",
          [lesson.id],
        )
      ).rows,
    ).toEqual(stored.rows);
    expect((await alice.getLesson(lesson.id))?.blocks).toEqual(before.blocks);
    const inserts = Array.from({ length: MAX_LESSON_BLOCKS }, (_, index) => ({
      op: "insert" as const,
      block: { type: "theory", id: "t" + index, markdown: "Idea." },
    }));
    for (const dryRun of [true, false]) {
      await expect(
        alice.editLessonBlocks(lesson.id, inserts, undefined, { dryRun, failOnWarning: true }),
      ).rejects.toThrow(`${MAX_LESSON_BLOCKS + 1} Blocks`);
      expect(await alice.getLesson(lesson.id)).toEqual(before);
    }
    await expect(
      alice.insertLessonBlock(
        lesson.id,
        { type: "theory", markdown: "y".repeat(MAX_LESSON_TEXT_LENGTH + 1) },
        undefined,
        undefined,
        { failOnWarning: true },
      ),
    ).rejects.toThrow(/characters/);
    expect(await alice.getLesson(lesson.id)).toMatchObject({
      revision: before.revision,
      blocks: before.blocks,
    });
    const commented = `// keep\n${"x".repeat(MAX_LESSON_CODE_LENGTH)}`;
    await expect(
      alice.insertLessonBlock(
        lesson.id,
        { type: "code", language: "js", code: commented },
        undefined,
        undefined,
        { failOnWarning: true },
      ),
    ).rejects.toThrow(/characters of code/);
    expect(await alice.getLesson(lesson.id)).toMatchObject({
      revision: before.revision,
      blocks: before.blocks,
    });
  });

  test("guarded Block edits allow an existing excess and roll back further growth", async () => {
    const topic = await alice.upsertTopic({ slug: "limits", title: "Limits" });
    const markdown = "x".repeat(MAX_LESSON_TEXT_LENGTH + 2);
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Size",
      blocks: [{ type: "theory", id: "intro", markdown }],
    }))!;
    const patch = (text: string, dryRun: boolean) =>
      alice.editLessonBlocks(
        lesson.id,
        [{ op: "patch", blockId: "intro", set: { markdown: text } }],
        undefined,
        { failOnWarning: true, dryRun },
      );
    const shorter = markdown.slice(1);
    const blocks = [{ type: "theory", id: "intro", markdown: shorter }];
    expect(await patch(shorter, true)).toMatchObject({ blocks, revision: lesson.revision });
    expect(await alice.getLesson(lesson.id)).toEqual(lesson);
    expect(await patch(shorter, false)).toMatchObject({ blocks, revision: lesson.revision + 1 });
    const saved = await alice.getLesson(lesson.id);
    for (const dryRun of [true, false]) {
      await expect(patch(markdown, dryRun)).rejects.toThrow(
        `${markdown.length} characters of text`,
      );
      expect(await alice.getLesson(lesson.id)).toEqual(saved);
    }
  });

  test.each(["patch", "update"] as const)(
    "a guarded Translation %s compares with the text already shown in that language",
    async (op) => {
      const topic = await alice.upsertTopic({ slug: "limits", title: "Limits", language: "en" });
      const block = { type: "theory", id: "intro", markdown: "Original." };
      const lesson = (await alice.createLesson({
        topicId: topic.id,
        title: "Size",
        blocks: [block],
      }))!;
      const long = "x".repeat(MAX_LESSON_TEXT_LENGTH + 2);
      await alice.updateLessonBlock(lesson.id, block.id, { ...block, markdown: long }, "ru");
      const edit = (markdown: string, dryRun: boolean) => {
        const options = { failOnWarning: true, dryRun };
        if (op === "update")
          return alice.updateLessonBlock(
            lesson.id,
            block.id,
            { ...block, markdown },
            "ru",
            options,
          );
        return alice.editLessonBlocks(
          lesson.id,
          [{ op, blockId: block.id, set: { markdown } }],
          "ru",
          options,
        );
      };
      const shorter = long.slice(1);
      const translated = async () => (await alice.presentLesson(lesson, "ru")).blocks;
      for (const dryRun of [true, false]) {
        expect(await edit(shorter, dryRun)).toMatchObject({
          blocks: [{ ...block, markdown: shorter }],
        });
        expect(await translated()).toEqual([{ ...block, markdown: dryRun ? long : shorter }]);
      }
      for (const dryRun of [true, false]) {
        await expect(edit(long, dryRun)).rejects.toThrow(`${long.length} characters of text`);
        expect(await translated()).toEqual([{ ...block, markdown: shorter }]);
      }
    },
  );

  test("patch changes one path and a dry run reports that Block's char delta", async () => {
    const topic = await alice.upsertTopic({ slug: "patch", title: "Patch", language: "en" });
    const quiz = {
      type: "quiz" as const,
      id: "q",
      questions: [
        { prompt: "Now?", options: [{ text: "Yes" }, { text: "No" }], correctIndex: 0 },
        {
          prompt: "Later?",
          options: [{ text: "Queue" }, { text: "Stack" }, { text: "Heap" }],
          correctIndex: 0,
        },
      ],
    };
    const code = {
      type: "code" as const,
      id: "sample",
      language: "js",
      code: "const n = 1",
      explanation: "One binding.",
    };
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "One field",
      blocks: [code, quiz],
    }))!;
    const before = (await alice.getLesson(lesson.id))!;
    await expect(
      alice.editLessonBlocks(lesson.id, [
        { op: "patch", blockId: "q", set: { "questions[1].options[9]": "Later" } },
      ]),
    ).rejects.toThrow(/Op 0: Patch path "questions\[1\]\.options\[9\]" does not exist/);
    expect(await alice.getLesson(lesson.id)).toEqual(before);
    expect(
      await bob.editLessonBlocks(lesson.id, [
        { op: "patch", blockId: "q", set: { "questions[1].options[2].text": "Later" } },
      ]),
    ).toBeUndefined();
    const preview = (await alice.editLessonBlocks(
      lesson.id,
      [
        { op: "patch", blockId: "q", set: { "questions[1].options[2].text": "Later" } },
        { op: "patch", blockId: "sample", set: { code: "// note\nconst n = 1" } },
        { op: "move", blockId: "q" },
      ],
      undefined,
      { dryRun: true },
    ))!;
    expect(preview.revision).toBe(before.revision);
    expect(preview.results?.[0]).toMatchObject({
      index: 0,
      op: "patch",
      blockId: "q",
      textCharsDelta: "Later".length - "Heap".length,
      codeCharsDelta: 0,
    });
    expect(preview.results?.[1]).toMatchObject({
      index: 1,
      op: "patch",
      blockId: "sample",
      textCharsDelta: 0,
      codeCharsDelta: "// note\n".length,
    });
    expect(preview.results?.[2]).toMatchObject({
      index: 2,
      op: "move",
      blockId: "q",
      textCharsDelta: 0,
      codeCharsDelta: 0,
    });
    expect(lessonCharCounts(preview.blocks).codeChars).toBe("// note\nconst n = 1".length);
    expect(await alice.getLesson(lesson.id)).toEqual(before);
    const edited = (await alice.editLessonBlocks(lesson.id, [
      { op: "patch", blockId: "q", set: { "questions[1].options[2].text": "Later" } },
    ]))!;
    expect(edited.results).toEqual([{ index: 0, op: "patch", blockId: "q" }]);
    expect(edited.blocks[1]).toMatchObject({
      questions: [
        quiz.questions[0],
        {
          ...quiz.questions[1],
          options: [{ text: "Queue" }, { text: "Stack" }, { text: "Later" }],
        },
      ],
    });
    expect(edited.blocks[0]).toEqual(code);
    const translated = (await alice.editLessonBlocks(
      lesson.id,
      [{ op: "patch", blockId: "q", set: { "questions[1].prompt": "Позже?" } }],
      "ru",
    ))!;
    expect(translated.blocks[1]).toMatchObject({
      questions: [
        quiz.questions[0],
        {
          prompt: "Позже?",
          options: [{ text: "Queue" }, { text: "Stack" }, { text: "Later" }],
          correctIndex: 0,
        },
      ],
    });
    expect(translated.blocks[0]).toEqual(code);
    await expect(
      alice.editLessonBlocks(
        lesson.id,
        [{ op: "patch", blockId: "sample", set: { code: "const n = 2" } }],
        "ru",
      ),
    ).rejects.toThrow(/cannot change code/);
    expect((await alice.getLesson(lesson.id))?.blocks[0]).toEqual(code);
  });

  test("Practice checks and grades the same revision of the Reading Language", async () => {
    const topic = await alice.upsertTopic({ slug: "count", title: "Count", language: "en" });
    const question = {
      prompt: "How many wheels?",
      options: [{ text: "One" }, { text: "Two" }],
      correctIndex: 1,
      explanation: "A bicycle has two wheels.",
      variants: [{ prompt: "Count the wheels on this bicycle." }],
    };
    const block = { id: "q", type: "quiz", questions: [question] };
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Bicycles",
      blocks: [block],
    }))!;
    const translate = (prompt: string, explanation = "У велосипеда два колеса.") =>
      alice.updateLesson(
        lesson.id,
        {
          blocks: [
            {
              ...block,
              questions: [
                {
                  ...question,
                  prompt: "Сколько колёс?",
                  options: [{ text: "Одно" }, { text: "Два" }],
                  explanation,
                  variants: [{ prompt }],
                },
              ],
            },
          ],
        },
        "ru",
      );
    await translate("Посчитайте колёса велосипеда.");
    await alice.markLessonRead(lesson.id);
    const practice = (await alice.getPractice(topic.id, "ru"))!;
    expect(practice.questions[0]).toMatchObject({ prompt: "Сколько колёс?" });
    const input = {
      revision: practice.revision,
      lessonId: lesson.id,
      blockId: "q",
      questionIndex: 0,
      response: { unknown: true } as const,
    };
    expect(await alice.checkPracticeAnswer(topic.id, input, "ru")).toMatchObject({
      correct: null,
      correctIndex: 1,
      explanation: "У велосипеда два колеса.",
      variant: { index: 0, prompt: "Посчитайте колёса велосипеда." },
    });
    await translate("Сколько колёс у этого велосипеда?");
    const answers = [{ lessonId: lesson.id, blockId: "q", answers: [1] }];
    expect(await alice.checkPracticeAnswer(topic.id, input, "ru")).toBe("stale");
    expect(await alice.submitPractice(topic.id, practice.revision, answers, "ru")).toBe("stale");
    expect((await alice.getProgress()).recentQuizAttempts).toEqual([]);
    const current = (await alice.getPractice(topic.id, "ru"))!;
    const delivery = { id: crypto.randomUUID() };
    const submit = () =>
      alice.submitPractice(topic.id, current.revision, answers, "ru", undefined, delivery);
    const original = await submit();
    expect(original).toMatchObject({
      correct: 1,
      results: [
        {
          questionResults: [{ prompt: question.prompt, chosen: "Two" }],
          feedback: [{ explanation: "У велосипеда два колеса." }],
        },
      ],
    });
    await translate("Посчитай колёса.", "Переднее и заднее колесо.");
    expect(await submit()).toEqual(original);
    expect(
      await alice.submitPractice(topic.id, current.revision, answers, "en", undefined, delivery),
    ).toBe("stale");
  });
  test("a screenshot seed repeats the Practice Quiz order across reads", async () => {
    const topic = await alice.upsertTopic({ slug: "queues", title: "Queues" });
    const questions = Array.from({ length: 8 }, (_, i) => ({
      prompt: "Question " + i,
      options: [{ text: "A" }, { text: "B" }],
      correctIndex: 0,
    }));
    await alice.createLesson({
      topicId: topic.id,
      title: "Delivery",
      blocks: [{ type: "quiz", id: "order", questions }],
    });
    await alice.recordReviewResult(topic.id, "weak");
    const order = async () => (await alice.getPractice(topic.id))!.questions.map((q) => q.prompt);
    try {
      vi.stubEnv("SCREENSHOT_SEED", "first");
      const first = await order();
      expect(first.toSorted()).toEqual(questions.map((q) => q.prompt));
      vi.stubEnv("SCREENSHOT_SEED", "second");
      expect(await order()).not.toEqual(first);
      vi.stubEnv("SCREENSHOT_SEED", "first");
      expect(await order()).toEqual(first);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test.each(["sure", "unsure"] as const)(
    "only complete Topic evidence auto-raises Mastery, using the latest Quiz Attempt at %s Confidence",
    async (confidence) => {
      const topic = await alice.upsertTopic({ slug: "queues", title: "Queues" });
      const blocks = (count: number): LessonBlocks => [
        {
          type: "quiz",
          id: "check",
          questions: Array.from({ length: count }, (_, i) => ({
            prompt: `What follows ${i}?`,
            options: [{ text: String(i + 1) }, { text: String(i) }],
            correctIndex: 0,
          })),
        },
      ];
      const first = (await alice.createLesson({
        topicId: topic.id,
        title: "First",
        blocks: blocks(4),
      }))!;
      const second = (await alice.createLesson({
        topicId: topic.id,
        title: "Second",
        blocks: blocks(8),
      }))!;
      const reads = await Promise.all([
        alice.markLessonRead(first.id),
        alice.markLessonRead(second.id),
      ]);
      expect(reads.map((r) => r?.mastery)).toEqual(expect.arrayContaining([0, 1]));
      const attempt = (id: string, answers: QuizAnswers) =>
        alice.recordQuizAttempt(id, "check", answers, "ui");
      const allFour = [0, 0, 0, 0];
      expect(await attempt(first.id, allFour)).toMatchObject({ mastery: 1 });
      await alice.setMastery(topic.id, 1, "Read both Lessons");
      expect(
        await attempt(first.id, [{ choice: 0 }, { choice: 0 }, { choice: 0 }, { unknown: true }]),
      ).toMatchObject({ correct: 3, total: 4, mastery: 1 });
      const answers: QuizAnswers = [
        ...Array.from({ length: 7 }, () => ({ choice: 0, confidence })),
        { unknown: true },
      ];
      expect(await attempt(second.id, answers)).toMatchObject({ correct: 7, total: 8, mastery: 1 });
      expect(await alice.getMastery(topic.id)).toMatchObject({ evidence: "Read both Lessons" });
      expect(await attempt(first.id, allFour)).toMatchObject({ mastery: 2 });
      expect(await alice.getMastery(topic.id)).toMatchObject({ evidence: null });
      expect(await attempt(first.id, [0, 0, 0, 1])).toMatchObject({
        correct: 3,
        total: 4,
        mastery: 2,
      });
      for (const level of [3, 4] as const) {
        await alice.setMastery(topic.id, level, "Explained");
        expect(await alice.markLessonRead(first.id)).toMatchObject({ mastery: level });
        expect(await attempt(first.id, allFour)).toMatchObject({ mastery: level });
        expect(await alice.getMastery(topic.id)).toMatchObject({ level, evidence: "Explained" });
      }
    },
  );

  test("Mastery and review scheduling isolate foreign Topics and serialize concurrent results", async () => {
    const topic = await bob.upsertTopic({ slug: "rust", title: "Rust" });
    expect(await bob.setMastery(topic.id, 2, "Applied")).toMatchObject({
      level: 2,
      evidence: "Applied",
    });
    for (const id of [topic.id, randomUUID()]) {
      expect(await alice.setMastery(id, 4)).toBeUndefined();
      expect(await alice.getMastery(id)).toBeUndefined();
      expect(await alice.recordReviewResult(id, "weak")).toBeUndefined();
    }
    expect(await bob.getMastery(topic.id)).toMatchObject({ level: 2 });
    await Promise.all([
      bob.recordReviewResult(topic.id, "strong"),
      bob.recordReviewResult(topic.id, "strong"),
    ]);
    const future = new Date("2200-01-01");
    expect(await alice.listDueReviews(future, 10)).toEqual([]);
    expect(await bob.listDueReviews(new Date(), 10)).toEqual([]);
    expect(await bob.listDueReviews(future, 10)).toMatchObject([{ topicId: topic.id, box: 2 }]);
  });

  test("Progress counts scheduled reviews and judgments independently of the latest 30 activities", async () => {
    const topic = await bob.upsertTopic({ slug: "locks", title: "Locks" });
    await expect(
      db.$client.query(
        "insert into review_results(user_id,topic_id,verdict) values ($1,$2,'strong')",
        [owners[0], topic.id],
      ),
    ).rejects.toMatchObject({ code: "23503" });
    await bob.recordReviewResult(topic.id, "strong");
    const grill = (await bob.startGrill({ title: "Locking" }))!;
    const question = (await bob.addGrillQuestion(grill.id, {
      topicId: topic.id,
      prompt: "Why lock a row?",
    }))!;
    await bob.answerGrillQuestion(question.id, "To serialize writers", "ui");
    await bob.judgeGrillQuestion(question.id, "partial");
    const old = (await bob.addGrillQuestion(grill.id, { prompt: "What is a deadlock?" }))!;
    await bob.answerGrillQuestion(old.id, "A cycle", "mcp");
    await bob.judgeGrillQuestion(old.id, "strong");
    await db.$client.query(
      "update grill_questions set judged_at=now()-interval '31 days' where user_id=$1 and id=$2",
      [owners[1], old.id],
    );
    await bob.recordReviewResult(topic.id, "partial");
    await db.$client.query(
      "update review_items set due_at=now()-interval '2 days' where user_id=$1",
      [owners[1]],
    );
    const latest = await bob.recordReviewResult(topic.id, "weak");
    await db.$client.query(
      "update review_results set created_at=now()-interval '31 days' where user_id=$1 and scheduled_for is null",
      [owners[1]],
    );
    const extraTopics = await bob.upsertTopics(
      Array.from({ length: 32 }, (_, i) => ({ slug: "topic-" + i, title: "Topic " + i })),
    );
    for (const extra of extraTopics) await bob.setMastery(extra.id, 1);
    const overview = await bob.getProgressOverview();
    expect(overview.activity).toHaveLength(30);
    expect(overview).toMatchObject({
      grill: { answers: 2, strong: 1, partial: 1, weak: 0 },
      recentVerdicts: { strong: 0, partial: 2, weak: 1 },
      reviews: { onTime: 1, scheduled: 2 },
    });
    expect(overview.perTopic.find((t) => t.id === topic.id)?.nextReview).toEqual(latest!.dueAt);
    expect(await alice.getProgressOverview()).toMatchObject({
      grill: { answers: 0 },
      recentVerdicts: { strong: 0, partial: 0, weak: 0 },
      reviews: { onTime: 0, scheduled: 0 },
      perTopic: [],
    });
  });

  test("only the Owner can rename an open or finished GrillSession", async () => {
    const session = (await bob.startGrill({ title: "Original" }))!;
    const question = (await bob.addGrillQuestion(session.id, { prompt: "Explain locks" }))!;
    for (const id of [session.id, randomUUID()])
      expect(await alice.updateGrill(id, "Foreign")).toBeUndefined();
    expect((await bob.getGrill(session.id))?.title).toBe("Original");
    expect(await bob.updateGrill(session.id, "Row locks")).toMatchObject({
      id: session.id,
      title: "Row locks",
      status: "open",
    });
    const finished = await bob.finishGrill(session.id);
    await bob.updateGrill(session.id, "Lock contention");
    expect(await bob.getGrill(session.id)).toMatchObject({
      title: "Lock contention",
      status: "finished",
      finishedAt: finished?.finishedAt,
      questions: [question],
    });
  });

  test("only the Owner can add, answer, judge and finish Grill Questions and sessions", async () => {
    const topic = await bob.upsertTopic({ slug: "sql", title: "SQL" });
    const track = await bob.createTrack("Storage");
    expect(await alice.startGrill({ trackId: track.id, title: "Foreign" })).toBeUndefined();
    const session = (await bob.startGrill({ trackId: track.id, title: "SQL" }))!;
    const other = (await alice.startGrill({ title: "Unscoped", targetSize: 2 }))!;
    expect(session).toMatchObject({ targetSize: 15, status: "open" });
    expect(
      await alice.addGrillQuestion(other.id, { topicId: topic.id, prompt: "Foreign" }),
    ).toBeUndefined();
    for (const id of [session.id, randomUUID()]) {
      expect(await alice.addGrillQuestion(id, { prompt: "Foreign" })).toBeUndefined();
      expect(await alice.getGrill(id)).toBeUndefined();
      expect(await alice.finishGrill(id)).toBeUndefined();
    }
    expect(await alice.listGrills()).toEqual([other]);
    const questions = await Promise.all(
      ["Locks?", "Indexes?"].map((prompt) =>
        bob.addGrillQuestion(session.id, { topicId: topic.id, prompt }),
      ),
    );
    const [q1, q2] = questions.map((q) => q!);
    expect((await bob.getGrill(session.id))?.questions.map((q) => q.position)).toEqual([0, 1]);
    for (const id of [q1.id, randomUUID()]) {
      expect(await alice.answerGrillQuestion(id, "Foreign", "ui")).toBeUndefined();
    }
    expect(await bob.answerGrillQuestion(q1.id, "Row lock", "ui")).toMatchObject({
      answerSource: "ui",
      answeredAt: expect.any(Date),
    });
    for (const id of [q1.id, randomUUID()])
      expect(await alice.judgeGrillQuestion(id, "strong")).toBeUndefined();
    expect(await bob.judgeGrillQuestion(q1.id, "weak", "Practice locks")).toMatchObject({
      verdict: "weak",
      judgedAt: expect.any(Date),
    });
    const [review] = await bob.listDueReviews(new Date("2200-01-01"), 10);
    await bob.answerGrillQuestion(q2.id, "B-tree", "mcp");
    await bob.judgeGrillQuestion(q2.id, "partial", "Practice indexes");
    expect(await bob.listDueReviews(new Date("2200-01-01"), 10)).toMatchObject([
      { id: review.id, box: 0, lastResult: "partial", reason: "Practice indexes" },
    ]);
    const unjudged = (await bob.addGrillQuestion(session.id, { prompt: "What else?" }))!;
    await bob.answerGrillQuestion(unjudged.id, "Read replica", "ui");
    expect(await bob.finishGrill(session.id)).toMatchObject({
      status: "finished",
      finishedAt: expect.any(Date),
    });
    expect(await bob.addGrillQuestion(session.id, { prompt: "Late" })).toBeUndefined();
    expect(await bob.answerGrillQuestion(q2.id, "Changed", "ui")).toBeUndefined();
    expect(await bob.judgeGrillQuestion(unjudged.id, "strong")).toMatchObject({
      verdict: "strong",
    });
    expect(await bob.getGrill(session.id)).toMatchObject({
      status: "finished",
      questions: expect.arrayContaining([
        expect.objectContaining({ id: q2.id, answerSource: "mcp", feedback: "Practice indexes" }),
      ]),
    });
  });

  test("deleteTrack waits for an in-flight Enrollment and counts it before deleting", async () => {
    const track = await alice.createTrack("Enrollment in progress");
    await alice.setTrackVisibility(track.id, "public", true);
    const { pending } = await db.transaction(async (tx) => {
      expect(await forAuditTestUser(tx, owners[1]!).enrollTrack(handle, track.slug)).toBeDefined();
      const pending = Promise.allSettled([alice.deleteTrack(track.id)]);
      await waitForAuthorLock(tx);
      return { pending };
    });
    expect(await pending).toMatchObject([
      {
        status: "rejected",
        reason: {
          name: "RangeError",
          message: expect.stringContaining("1 learner (Enrollments: 1)"),
        },
      },
    ]);
    expect(await alice.getTrack(track.id)).toBeDefined();
  });

  test("deleting a Track keeps the Owner's GrillSession and Topic Catalog", async () => {
    const track = await alice.createTrack("Temporary");
    const topic = await alice.upsertTopic({ slug: "sql", title: "SQL" });
    await alice.attachTopicToTrack(track.id, topic.id, 1);
    const grill = (await alice.startGrill({ trackId: track.id, title: "SQL" }))!;
    await alice.addGrillQuestion(grill.id, { prompt: "What is a join?", topicId: topic.id });
    expect(await bob.deleteTrack(track.id)).toBeUndefined();
    expect(await alice.getGrill(grill.id)).toMatchObject({ trackId: track.id });
    await alice.deleteTrack(track.id);
    expect(await alice.getGrill(grill.id)).toMatchObject({
      trackId: null,
      questions: [{ topicId: topic.id }],
    });
    expect(await alice.getTopic(topic.id)).toEqual(topic);
  });

  test("candidates put overdue Topics first, then sort by Mastery within the requested Track", async () => {
    const track = await alice.createTrack("Catalog");
    const members = await Promise.all(
      ["a", "b", "c", "d", "outside"].map((slug) => alice.upsertTopic({ slug, title: slug })),
    );
    const [a, b, c, d, outside] = members;
    for (const [i, t] of members.slice(0, 4).entries())
      await alice.attachTopicToTrack(track.id, t.id, i);
    await alice.setMastery(a.id, 4);
    await alice.setMastery(b.id, 2);
    await alice.setMastery(c.id, 3);
    for (const t of [a, b, outside]) await alice.recordReviewResult(t.id, "weak");
    await db.$client.query(
      "update review_items set due_at = case when topic_id = $2 then '2020-01-01'::timestamptz else '2021-01-01'::timestamptz end where user_id = $1 and last_reviewed_at is not null",
      [owners[0], b.id],
    );
    expect((await alice.listDueReviews(new Date(), 1)).map((r) => r.topicId)).toEqual([b.id]);
    expect(
      (await alice.grillCandidates({ trackId: track.id, limit: 6 }))?.map((t) => t.topicId),
    ).toEqual([b.id, a.id, d.id, c.id]);
    expect((await alice.grillCandidates({ limit: 2 }))?.[0].topicId).toBe(b.id);
    expect(await bob.grillCandidates({ limit: 10 })).toEqual([]);
    expect(await bob.grillCandidates({ trackId: track.id, limit: 10 })).toBeUndefined();
  });

  test("deleteLesson removes one Lesson and moveLesson keeps its id in another Topic", async () => {
    const quiz = (id: string) => ({
      type: "quiz" as const,
      id,
      questions: [{ prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 }],
    });
    const source = await alice.upsertTopic({ slug: "source", title: "Source", language: "en" });
    const target = await alice.upsertTopic({ slug: "target", title: "Target", language: "en" });
    const russian = await alice.upsertTopic({ slug: "russian", title: "Тема", language: "ru" });
    const passed = (await alice.createLesson({
      topicId: source.id,
      title: "Passed",
      blocks: [quiz("pass")],
    }))!;
    const moving = (await alice.createLesson({
      topicId: source.id,
      title: "Moving",
      blocks: [{ type: "theory", id: "note", markdown: "Keep this text." }],
    }))!;
    const missed = (await alice.createLesson({
      topicId: source.id,
      title: "Missed",
      blocks: [quiz("miss")],
    }))!;
    await alice.markLessonRead(passed.id);
    await alice.markLessonRead(moving.id);
    await alice.markLessonRead(missed.id);
    await alice.recordQuizAttempt(passed.id, "pass", [0], "mcp");
    expect(await alice.getMastery(source.id)).toMatchObject({ level: 1 });
    await alice.updateLesson(moving.id, { title: "Перенос" }, "ru");
    const revision = (await alice.getLesson(moving.id))!.revision;
    expect((await alice.presentLesson((await alice.getLesson(moving.id))!, "ru")).translation).toBe(
      "up_to_date",
    );
    const anchor = (await alice.createLesson({
      topicId: target.id,
      title: "Anchor",
      blocks: [],
    }))!;
    expect(await alice.moveLesson(moving.id, passed.id, undefined, target.id)).toBeUndefined();
    expect((await alice.getLesson(moving.id))?.topicId).toBe(source.id);
    const native = (await alice.createLesson({
      topicId: russian.id,
      title: "Родной",
      blocks: [],
    }))!;
    await expect(alice.moveLesson(native.id, undefined, undefined, target.id)).rejects.toThrow(
      "Lesson original language ru does not match Topic original language en",
    );
    expect((await alice.getLesson(native.id))?.topicId).toBe(russian.id);
    const borrowed = (await alice.createLesson({
      topicId: russian.id,
      title: "Borrowed",
      language: "en",
      blocks: [],
    }))!;
    expect(await alice.moveLesson(borrowed.id, anchor.id, undefined, target.id)).toMatchObject({
      id: borrowed.id,
      topicId: target.id,
      position: 1,
      revision: 1,
    });
    const moved = (await alice.moveLesson(moving.id, undefined, undefined, target.id))!;
    expect(moved).toMatchObject({ id: moving.id, topicId: target.id, position: 0, revision });
    expect(moved.blocks).toEqual([{ type: "theory", id: "note", markdown: "Keep this text." }]);
    expect((await alice.presentLesson(moved, "ru")).translation).toBe("up_to_date");
    expect(await alice.listLessonSummaries(source.id)).toMatchObject([
      { id: passed.id, position: 0 },
      { id: missed.id, position: 1 },
    ]);
    expect(await alice.listLessonSummaries(target.id)).toMatchObject([
      { id: moving.id, position: 0 },
      { id: anchor.id, position: 1 },
      { id: borrowed.id, position: 2 },
    ]);
    expect(await bob.moveLesson(moving.id, undefined, undefined, target.id)).toBeUndefined();
    expect(await bob.deleteLesson(passed.id)).toBeUndefined();
    await expect(alice.deleteLesson(missed.id)).rejects.toThrow("1 learner (Lesson Progress: 1)");
    const removed = await alice.deleteLesson(missed.id, {
      expectedRevision: missed.revision,
      confirmDeleteProgress: true,
    });
    expect(removed).toMatchObject({ id: missed.id, topicSlug: "source", title: "Missed" });
    expect(await alice.getMastery(source.id)).toMatchObject({ level: 2 });
    expect(await alice.listLessonSummaries(source.id)).toMatchObject([
      { id: passed.id, position: 0 },
    ]);
    const counts = async (lessonId: string) =>
      Promise.all(
        ["lesson_translations", "lesson_progress", "quiz_attempts"].map(async (table) =>
          Number(
            (
              await db.$client.query(`select count(*) from ${table} where lesson_id = $1`, [
                lessonId,
              ])
            ).rows[0].count,
          ),
        ),
      );
    expect(await counts(missed.id)).toEqual([0, 0, 0]);
    expect(await counts(moving.id)).toEqual([1, 1, 0]);
    expect(await counts(passed.id)).toEqual([0, 1, 1]);
    await alice.deleteLesson(passed.id, {
      expectedRevision: passed.revision,
      confirmDeleteProgress: true,
    });
    expect(await alice.getMastery(source.id)).toMatchObject({ level: 2 });
    expect(await alice.listLessonSummaries(source.id)).toEqual([]);
    const grill = (await alice.startGrill({ title: "Recall" }))!;
    await alice.addGrillQuestion(grill.id, { prompt: "What moved?", topicId: target.id });
    await alice.openTopic(target.id);
    await alice.deleteLesson(anchor.id);
    expect(await alice.getGrill(grill.id)).toMatchObject({
      questions: [{ topicId: target.id }],
    });
    expect((await alice.getLessonDetails(moving.id))?.opened).toBe(true);
  });

  test("a Lesson moved into a blocked Topic stays behind that Topic's soft-lock", async () => {
    const track = await alice.createTrack("Readiness");
    const clocks = await alice.upsertTopic({ slug: "clocks", title: "Clocks" });
    const timers = await alice.upsertTopic({ slug: "timers", title: "Timers" });
    const queues = await alice.upsertTopic({ slug: "queues", title: "Queues" });
    await alice.attachTopics(track.id, ["queues", "timers"]);
    await alice.addEdge(clocks.id, timers.id);
    const lesson = (await alice.createLesson({
      topicId: queues.id,
      title: "Fill",
      blocks: [{ type: "theory", markdown: "A queue holds work." }],
    }))!;
    const revision = lesson.revision;
    await alice.openTopic(timers.id);
    expect((await alice.getTrackGraph(track.id))?.nextLesson).toEqual({
      id: lesson.id,
      started: false,
    });
    const moved = (await alice.moveLesson(lesson.id, undefined, undefined, timers.id))!;
    expect(moved).toMatchObject({ id: lesson.id, topicId: timers.id, position: 0, revision });
    expect((await alice.getTrackGraph(track.id))?.nextLesson).toBeNull();
    expect((await alice.getLessonDetails(lesson.id))?.opened).toBe(true);
    expect((await alice.getLessonDetails(lesson.id))?.topic.id).toBe(timers.id);
    const opens = () =>
      db.$client.query("select topic_id from topic_opens where user_id = $1", [owners[0]]);
    expect((await opens()).rows).toEqual([{ topic_id: timers.id }]);
    const returned = (await alice.moveLesson(lesson.id, undefined, undefined, queues.id))!;
    expect(returned.topicId).toBe(queues.id);
    expect(returned.revision).toBe(revision);
    expect((await alice.getTrackGraph(track.id))?.nextLesson).toEqual({
      id: lesson.id,
      started: false,
    });
    expect((await alice.getLessonDetails(lesson.id))?.opened).toBe(false);
    expect((await opens()).rows).toEqual([{ topic_id: timers.id }]);
    await alice.setMastery(clocks.id, 2);
    await alice.moveLesson(lesson.id, undefined, undefined, timers.id);
    expect((await alice.getTrackGraph(track.id))?.nextAction).toEqual({ kind: "awaiting_author" });
    await alice.attachTopics(track.id, ["timers", "queues"]);
    expect((await alice.getTrackGraph(track.id))?.nextLesson).toEqual({
      id: lesson.id,
      started: false,
    });
  });
});
