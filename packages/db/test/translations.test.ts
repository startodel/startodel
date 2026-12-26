import { forAuditTestUser } from "./audit-fixture.ts";
import { randomInt } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@startodel/db/schema";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi, onTestFinished } from "vite-plus/test";
import {
  codeExperimentsWritable,
  createDatabase,
  publicReader,
  signInWithGitHub,
} from "@startodel/db";
import { lessonTranslations, users } from "@startodel/db/schema";
import { fixtureIdentity } from "./fixture-identity.ts";

const url = process.env.DATABASE_URL_TEST;
const code = {
  type: "code" as const,
  id: "sample",
  title: "Loop",
  language: "js",
  code: "for (;;) {}",
  explanation: "Runs until stopped.",
};
const quiz = {
  type: "quiz" as const,
  id: "check",
  questions: [
    {
      prompt: "Which stops?",
      options: [{ text: "break" }, { text: "continue" }],
      correctIndex: 0,
      explanation: "break leaves the loop.",
    },
  ],
};

describe.skipIf(!url)("translations", () => {
  let db: ReturnType<typeof createDatabase>;
  let alice: ReturnType<typeof forAuditTestUser>;
  let bob: typeof alice;
  let owners: string[];
  let handle: string;

  beforeEach(async () => {
    db = createDatabase(url!);
    const identity = {
      githubId: BigInt(-randomInt(1, 2 ** 46)) * 2n,
      login: fixtureIdentity("translate"),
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
    try {
      await db.delete(users).where(inArray(users.id, owners));
    } finally {
      await db.$client.end();
    }
  });

  test("guarded pedagogy edits preserve omitted fields, replace translated lists and fall back per field", async () => {
    const track = await alice.createTrack({
      title: "Plans",
      audience: " For analysts. ",
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await alice.upsertTopic({
      slug: "cost",
      title: "Cost",
      objectives: [" Read cost "],
    });
    expect(track.audience).toBe("For analysts.");
    expect(topic.objectives).toEqual(["Read cost"]);
    const patch = (audience: string | null, revision: number, dryRun = false) =>
      alice.updateTrackDetails(track.id, { audience }, { expectedRevision: revision, dryRun });
    const localize = (translation: { audience?: string | null; title?: string }, dryRun = false) =>
      alice.updateTrackDetails(
        track.id,
        { translation: { language: "ru", ...translation } },
        { expectedRevision: 1, dryRun },
      );
    expect((await localize({ title: "Планы" }))?.track.audience).toBe("For analysts.");
    expect((await localize({ audience: "Для аналитиков." }, true))?.track.audience).toBe(
      "Для аналитиков.",
    );
    expect((await alice.presentTrack(track, "ru")).audience).toBe("For analysts.");
    await localize({ audience: "Для аналитиков." });
    expect((await patch("", 1, true))?.track).toMatchObject({ audience: null, revision: 1 });
    expect((await alice.getTrack(track.id))?.audience).toBe("For analysts.");
    expect((await patch(null, 1))?.track).toMatchObject({ audience: null, revision: 2 });
    await expect(patch("For students.", 1)).rejects.toThrow(/revision/);
    const changed = (await alice.getTrack(track.id))!;
    expect(await alice.presentTrack(changed, "ru")).toMatchObject({
      audience: "Для аналитиков.",
      translation: "stale",
    });
    await expect(
      alice.updateTrack(track.id, { language: "ru", translation: { language: "ru", title: null } }),
    ).rejects.toThrow(/original language/);
    expect((await alice.getTrack(track.id))?.language).toBe("en");
    expect(
      await alice.updateTrack(track.id, {
        language: "ru",
        translation: { language: "ru", title: null, audience: null },
      }),
    ).toMatchObject({ language: "ru" });
    const original = { slug: topic.slug, title: topic.title };
    expect((await alice.upsertTopic(original)).revision).toBe(1);
    expect(
      (await alice.updateTopic(topic.id, { language: "ru", title: "Стоимость" }))?.objectives,
    ).toEqual(["Read cost"]);
    await alice.updateTopic(topic.id, { language: "ru", objectives: ["Сравнить планы"] });
    expect(
      await alice.updateTopic(topic.id, { objectives: [] }, { dryRun: true, expectedRevision: 1 }),
    ).toMatchObject({ objectives: [], revision: 1 });
    expect(
      await alice.updateTopic(
        topic.id,
        { language: "ru", objectives: [] },
        { dryRun: true, expectedRevision: 1 },
      ),
    ).toMatchObject({ objectives: [] });
    expect((await alice.getTopic(topic.id))?.objectives).toEqual(["Read cost"]);
    const updated = await alice.upsertTopic({
      ...original,
      objectives: ["Locate cost", "Compare plans"],
    });
    expect(updated.revision).toBe(2);
    expect(await alice.presentTopic(updated, "ru")).toMatchObject({
      objectives: ["Сравнить планы"],
      translation: "stale",
    });
    await expect(
      alice.updateTopic(topic.id, { language: "ru", objectives: [] }, { expectedRevision: 1 }),
    ).rejects.toThrow(/revision/);
    expect(await alice.updateTopic(topic.id, { language: "ru", objectives: [] })).toMatchObject({
      objectives: [],
    });
    expect(await alice.updateTopic(topic.id, { language: "ru", objectives: null })).toMatchObject({
      objectives: updated.objectives,
    });
    expect(await alice.updateTopic(topic.id, { objectives: [] })).toMatchObject({
      objectives: [],
      revision: 3,
    });
  });

  test("Public Tracks and Enrollments read translated pedagogy with original field fallback", async () => {
    const track = await alice.createTrack({
      title: "Elevation",
      language: "en",
      availableLanguages: ["ru", "en"],
      audience: "For walkers.",
    });
    const topic = await alice.upsertTopic({
      title: "Contours",
      slug: "contours",
      language: "en",
      summary: "Each contour joins points at the same elevation.",
      objectives: ["Read a contour"],
    });
    await alice.attachTopics(track.id, [topic.slug]);
    await alice.createLesson({
      title: "Find the ridge",
      topicId: topic.id,
      blocks: [{ type: "theory", markdown: "Trace the contour." }],
    });
    await alice.updateTrack(track.id, {
      translation: { language: "ru", title: "Высота", description: "Читаем карту." },
    });
    await alice.updateTopic(topic.id, { language: "ru", title: "Горизонтали" });
    await alice.setTrackVisibility(track.id, "public", true);
    const read = () => publicReader(db).track(handle, track.slug, "ru");
    expect(await read()).toMatchObject({
      audience: "For walkers.",
      topics: [
        { title: "Горизонтали", summary: "Each contour joins points at the same elevation." },
      ],
    });
    await alice.updateTrack(track.id, {
      translation: { language: "ru", audience: "Для туристов." },
    });
    await alice.updateTopic(topic.id, {
      language: "ru",
      summary: "Горизонталь соединяет точки одной высоты.",
      objectives: [],
    });
    expect(await read()).toMatchObject({
      audience: "Для туристов.",
      topics: [{ summary: "Горизонталь соединяет точки одной высоты." }],
    });
    await bob.enrollTrack(handle, track.slug);
    const graph = (await bob.getTrackGraph(track.id))!;
    expect(await bob.presentTrack(graph.track, "ru")).toMatchObject({ audience: "Для туристов." });
    expect(await bob.presentTopics(graph.topics, "ru")).toMatchObject([{ objectives: [] }]);
  });

  test("new Topics and Lessons take the explicit language, then the Track, preference, or title", async () => {
    const track = await alice.createTrack({ title: "SQL", language: "pt-br" });
    expect(track).toMatchObject({
      language: "pt-br",
      availableLanguages: ["pt-br"],
      revision: 1,
      readingLanguage: null,
    });
    const fromTitle = await alice.upsertTopic({ slug: "queues", title: "Очереди" });
    expect(fromTitle).toMatchObject({ language: "ru", revision: 1 });
    await alice.updateProfile({ preferredLanguage: "en" });
    const fromPreference = await alice.upsertTopic({ slug: "locks", title: "Очереди" });
    expect(fromPreference.language).toBe("en");
    const fromTrack = await alice.upsertTopics([{ slug: "plans", title: "Plans" }], {
      trackLanguage: track.language,
    });
    expect(fromTrack[0]).toMatchObject({ language: "pt-br" });
    const lesson = (await alice.createLesson({ topicId: fromTitle.id, title: "Stop" }))!;
    expect(lesson).toMatchObject({ language: "ru", revision: 1 });
    const explicit = (await alice.createLesson({
      topicId: fromTitle.id,
      title: "Plans",
      language: "en",
      position: 1,
    }))!;
    expect(explicit.language).toBe("en");
  });

  const experiment = {
    instructions: "Change the delay from 60 to 0.",
    interpretation: "A zero delay still schedules a callback.",
  };
  const localized = {
    instructions: "Измените задержку с 60 на 0.",
    interpretation: "При нулевой задержке обработчик всё равно выполнится позже.",
  };
  const timer = {
    ...code,
    code: 'setTimeout(() => console.log("done"), 60)',
    expectedOutput: "done\n",
    explanation: "Follow the callback.",
    runnable: true,
    runtime: "node-26",
    mode: "edit-code",
  };
  const demo = { ...timer, experiment };
  const translated = {
    type: "code",
    id: "sample",
    language: "js",
    title: "Таймер",
    experiment: localized,
  };
  const setWrites = (value: boolean) =>
    vi.stubEnv("TEST_CODE_EXPERIMENT_WRITES", value ? "1" : "0");

  test("the reader release blocks experiment changes and cascading deletes under the content locks", async () => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    expect(codeExperimentsWritable()).toBe(true);
    setWrites(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(codeExperimentsWritable()).toBe(true);
    vi.stubEnv("NODE_ENV", "test");
    expect(codeExperimentsWritable()).toBe(false);
    const topic = await alice.upsertTopic({ slug: "delay", title: "Delay", language: "en" });
    const input = { topicId: topic.id, title: "Timer", blocks: [demo] };
    const disabled = /experiment writes are disabled/;
    await expect(alice.createLesson(input)).rejects.toThrow(disabled);
    const plain = (await alice.createLesson({ ...input, blocks: [timer] }))!;
    for (const write of [
      () => alice.updateLesson(plain.id, { blocks: [demo] }),
      () => alice.updateLessonBlock(plain.id, timer.id, demo),
      () => alice.insertLessonBlock(plain.id, { ...demo, id: "copy" }),
      () =>
        alice.editLessonBlocks(plain.id, [{ op: "patch", blockId: timer.id, set: { experiment } }]),
    ])
      await expect(write()).rejects.toThrow(disabled);
    expect(await alice.getLesson(plain.id)).toEqual(plain);
    setWrites(true);
    const { id } = (await alice.createLesson({ ...input, blocks: [demo, quiz] }))!;
    setWrites(false);
    await expect(alice.updateLessonBlock(id, demo.id, translated, "ru")).rejects.toThrow(disabled);
    setWrites(true);
    await alice.updateLessonBlock(id, demo.id, translated, "ru");
    setWrites(false);
    const read = () => alice.getPresentedLesson(id, "ru");
    const before = await read();
    const original = await alice.getLesson(id);
    const changed = { ...demo, experiment: { ...experiment, interpretation: "Different." } };
    const change = {
      op: "patch",
      blockId: timer.id,
      set: { "experiment.instructions": "Replace it." },
    } as const;
    for (const write of [
      () => alice.updateLesson(id, { blocks: [timer, quiz] }),
      () => alice.updateLessonBlock(id, timer.id, changed, "en"),
      () => alice.updateLessonBlock(id, timer.id, { ...demo, code: "console.log(1)" }),
      () => alice.deleteLessonBlock(id, timer.id),
      () => alice.editLessonBlocks(id, [{ op: "delete", blockId: quiz.id }, change]),
      () =>
        alice.editLessonBlocks(id, [{ op: "patch", blockId: timer.id, set: { experiment: null } }]),
      () => alice.editLessonBlocks(id, [change], "ru"),
      () => alice.updateLesson(id, { blocks: [] }, "ru"),
      () => alice.updateLessonBlock(id, timer.id, { ...translated, experiment }, "ru"),
      () => alice.deleteLesson(id),
      () => alice.deleteTopic(topic.id),
    ])
      await expect(write()).rejects.toThrow(disabled);
    expect(await read()).toEqual(before);
    expect(await alice.getLesson(id)).toEqual(original);
    await alice.updateLesson(id, { title: "Delay" });
    await alice.moveLessonBlock(id, demo.id, quiz.id);
    await alice.editLessonBlocks(
      id,
      [{ op: "patch", blockId: demo.id, set: { title: "Задержка" } }],
      "ru",
    );
    expect((await read())?.blocks[1]).toMatchObject({ title: "Задержка", experiment: localized });
    expect((await alice.getLesson(id))?.blocks[1]).toEqual(demo);
  });

  test("public readings apply a signed experiment before stripping Expected Output and never bless stale fallback text", async () => {
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    setWrites(true);
    const track = await alice.createTrack({
      title: "Timer",
      slug: fixtureIdentity("timer"),
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await alice.upsertTopic({ slug: "timers", title: "Timers", language: "en" });
    await alice.attachTopics(track.id, [topic.slug]);
    const { id } = (await alice.createLesson({
      topicId: topic.id,
      title: "Timer",
      blocks: [demo],
    }))!;
    await alice.updateLesson(id, { title: "Таймер", blocks: [translated] }, "ru");
    await alice.setTrackVisibility(track.id, "public", true);
    const preview = async () =>
      (await publicReader(db).lesson(handle, track.slug, id, "ru"))!.blocks[0];
    expect(await preview()).toMatchObject({ experiment: localized });
    expect(await preview()).not.toHaveProperty("expectedOutput");
    await expect(alice.updateLessonBlock(id, timer.id, timer)).rejects.toThrow(/Reread/);
    await expect(alice.updateLesson(id, { blocks: [timer] })).rejects.toThrow(/Reread/);
    await expect(
      alice.updateLessonBlock(id, timer.id, { type: "code", title: "Таймер" }, "ru"),
    ).rejects.toThrow(/Reread/);
    const code = timer.code.replace("60", "30");
    await expect(
      alice.editLessonBlocks(id, [{ op: "patch", blockId: timer.id, set: { code } }]),
    ).rejects.toThrow(/Revise/);
    const updated = { ...experiment, instructions: "Change the delay from 30 to 0." };
    await alice.editLessonBlocks(id, [
      { op: "patch", blockId: timer.id, set: { code, experiment: updated } },
    ]);
    await alice.editLessonBlocks(
      id,
      [{ op: "patch", blockId: timer.id, set: { title: "Задержка" } }],
      "ru",
    );
    expect(await preview()).toMatchObject({ experiment: updated, title: "Задержка" });
    await expect(
      alice.editLessonBlocks(
        id,
        [
          {
            op: "patch",
            blockId: timer.id,
            set: { "experiment.instructions": "Только действие." },
          },
        ],
        "ru",
      ),
    ).rejects.toThrow(/Refresh/);
    await alice.editLessonBlocks(id, [
      { op: "patch", blockId: timer.id, set: { experiment: null } },
    ]);
    expect((await alice.getLesson(id))?.blocks[0]).not.toHaveProperty("experiment");
    expect(await preview()).not.toHaveProperty("experiment");
    setWrites(false);
    // The Translation still holds the old pair even after an explicit original clear.
    await expect(alice.deleteLesson(id)).rejects.toThrow(/experiment writes are disabled/);
  });

  test("an original Lesson write makes an earlier Translation stale, and a Block falls back", async () => {
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops", language: "ru" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Остановка",
      summary: "Исходное",
      blocks: [code, quiz],
    }))!;
    await alice.updateLessonBlock(
      lesson.id,
      "sample",
      { ...code, explanation: "Keeps running until stopped." },
      "en",
    );
    const current = (await alice.getLesson(lesson.id))!;
    const viewed = await alice.presentLesson(current, "en");
    expect(viewed).toMatchObject({
      translation: "up_to_date",
      revision: 1,
      blocks: [{ ...code, explanation: "Keeps running until stopped." }, quiz],
    });
    const revised = (await alice.updateLesson(lesson.id, { summary: "Обновлено" }))!;
    expect(revised.revision).toBe(2);
    expect((await alice.presentLesson(revised, "en")).translation).toBe("stale");
    expect((await alice.presentLesson(revised, "en")).blocks[1]).toEqual(quiz);
    const [stored] = await db
      .select({ blocks: lessonTranslations.blocks })
      .from(lessonTranslations)
      .where(inArray(lessonTranslations.lessonId, [lesson.id]));
    expect(stored?.blocks.sample).toEqual({
      type: "code",
      title: "Loop",
      explanation: "Keeps running until stopped.",
    });
    expect(stored?.blocks.sample).not.toHaveProperty("code");
  });

  test("an unrelated Translation write preserves a stale unsigned Quiz fallback in the Lesson, public preview and learner reader", async () => {
    const track = await alice.createTrack({
      title: "Runtime",
      slug: fixtureIdentity("runtime"),
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops", language: "en" });
    await alice.attachTopics(track.id, [topic.slug]);
    const lesson = (await alice.createLesson({
      title: "Stop",
      topicId: topic.id,
      blocks: [quiz],
    }))!;
    const text = {
      prompt: "Что остановит цикл?",
      options: [{ text: "break" }, { text: "continue" }],
      explanation: "break прерывает цикл.",
    };
    await db.insert(lessonTranslations).values({
      userId: owners[0]!,
      lessonId: lesson.id,
      language: "ru",
      sourceRevision: lesson.revision,
      blocks: { check: { type: "quiz", questions: [text] } },
    });
    await alice.setTrackVisibility(track.id, "public", true);
    const preview = async () =>
      (await publicReader(db).lesson(handle, track.slug, lesson.id, "ru"))!.blocks[0];
    const visible = (
      prompt: string,
      options: { text: string }[],
      lang: string,
      title?: string,
    ) => ({
      type: "quiz",
      id: quiz.id,
      title,
      questions: [{ prompt, options: options.map((o) => o.text), lang }],
    });
    expect(await preview()).toEqual(visible(text.prompt, text.options, "ru"));
    const reordered = {
      ...quiz.questions[0]!,
      options: [{ text: "continue" }, { text: "break" }],
      correctIndex: 1,
    };
    const current = (await alice.updateLessonBlock(lesson.id, quiz.id, {
      ...quiz,
      questions: [reordered],
    }))!;
    expect(await preview()).toEqual(visible(reordered.prompt, reordered.options, "en"));
    const partial = await alice.updateLesson(lesson.id, { title: "Остановка" }, "ru");
    expect(partial).toMatchObject({
      translation: "up_to_date",
      quizTranslationFallbacks: [{ blockId: quiz.id, questionIndex: 0 }],
      blocks: [{ questions: [reordered] }],
    });
    await alice.editLessonBlocks(
      lesson.id,
      [{ op: "patch", blockId: quiz.id, set: { title: "Проверка" } }],
      "ru",
    );
    expect((await alice.checkTrack(track.id))!.issues).toContainEqual(
      expect.objectContaining({
        code: "translation_stale",
        language: "ru",
        lessonId: lesson.id,
        blockId: quiz.id,
        questionIndex: 0,
        patchPath: "questions[0]",
      }),
    );
    expect(await preview()).toEqual(visible(reordered.prompt, reordered.options, "en", "Проверка"));
    await bob.enrollTrack(handle, track.slug);
    const [shared] = (await bob.listLessonsForTopic(topic.id))!;
    expect(shared!.revision).toBe(current.revision);
    const { exercises, ...coverage } = (await alice.getTranslationStatus(track.id))!;
    expect(exercises).toEqual([]);
    expect(await bob.getTranslationStatus(track.id)).toEqual(coverage);
    expect(await bob.presentLesson(shared!, "ru")).toMatchObject({
      quizTranslationFallbacks: [{ blockId: quiz.id, questionIndex: 0 }],
      blocks: [{ questions: [reordered] }],
    });
    await alice.editLessonBlocks(
      lesson.id,
      [
        {
          op: "update",
          blockId: quiz.id,
          block: { questions: [{ ...text, options: reordered.options }] },
        },
      ],
      "ru",
    );
    expect(await preview()).toEqual(visible(text.prompt, reordered.options, "ru"));
    expect(await bob.presentLesson(shared!, "ru")).toMatchObject({
      blocks: [{ questions: [{ prompt: text.prompt, options: reordered.options }] }],
    });
    const changedKey = { ...reordered, correctIndex: 0 };
    await alice.updateLessonBlock(lesson.id, quiz.id, { ...quiz, questions: [changedKey] });
    expect(await preview()).toEqual(visible(reordered.prompt, reordered.options, "en"));
  });

  test("a broken Quiz translation or unknown Block id writes nothing", async () => {
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops", language: "ru" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Stop",
      blocks: [quiz],
    }))!;
    await expect(
      alice.updateLessonBlock(
        lesson.id,
        "check",
        { ...quiz, questions: [{ ...quiz.questions[0], options: [{ text: "break" }] }] },
        "en",
      ),
    ).rejects.toThrow(/must keep 2 options/);
    await expect(
      alice.updateLessonBlock(lesson.id, "missing", { ...code, id: "missing" }, "en"),
    ).rejects.toThrow(/not in the original Lesson/);
    expect(await alice.getLesson(lesson.id)).toMatchObject({ revision: 1, blocks: [quiz] });
    expect(
      await db
        .select({ lessonId: lessonTranslations.lessonId })
        .from(lessonTranslations)
        .where(inArray(lessonTranslations.lessonId, [lesson.id])),
    ).toEqual([]);
  });

  test("structural Lesson tools reject a Translation language and leave the Lesson unchanged", async () => {
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops", language: "ru" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Stop",
      blocks: [code],
    }))!;
    const before = await alice.getLesson(lesson.id);
    await expect(
      alice.insertLessonBlock(lesson.id, { type: "theory", markdown: "Hi" }, undefined, "en"),
    ).rejects.toThrow(/original language ru/);
    await expect(alice.deleteLessonBlock(lesson.id, "sample", "en")).rejects.toThrow(
      /original language/,
    );
    await expect(alice.moveLessonBlock(lesson.id, "sample", undefined, "en")).rejects.toThrow(
      /original language/,
    );
    await expect(alice.moveLesson(lesson.id, undefined, "en")).rejects.toThrow(/original language/);
    await expect(
      alice.editLessonBlocks(lesson.id, [{ op: "delete", blockId: "sample" }], "en"),
    ).rejects.toThrow(/Op 0: Lesson structure can only change in the original language ru/);
    expect(await alice.getLesson(lesson.id)).toEqual(before);
  });

  test("Quiz Attempts, Lesson Progress, Mastery and soft-lock opens ignore language", async () => {
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops", language: "ru" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Stop",
      blocks: [quiz],
    }))!;
    const attempt = await alice.recordQuizAttempt(lesson.id, "check", [0], "ui");
    const read = await alice.markLessonRead(lesson.id);
    await alice.setMastery(topic.id, 2, "showed the trace");
    const opened = await alice.openTopic(topic.id);
    await alice.updateLessonBlock(
      lesson.id,
      "check",
      {
        ...quiz,
        questions: [
          {
            ...quiz.questions[0],
            prompt: "What stops?",
            options: [{ text: "break" }, { text: "continue" }],
          },
        ],
      },
      "en",
    );
    const again = await alice.recordQuizAttempt(lesson.id, "check", [1], "mcp");
    expect(attempt).toMatchObject({ blockId: "check", answers: [0], correct: 1, total: 1 });
    expect(again).toMatchObject({ blockId: "check", answers: [1], correct: 0, total: 1 });
    const details = await alice.getLessonDetails(lesson.id);
    expect(details?.readAt).toEqual(read?.readAt);
    expect(await alice.getMastery(topic.id)).toMatchObject({
      level: 2,
      evidence: "showed the trace",
    });
    expect(opened).toMatchObject({ topicId: topic.id });
    const counts = await db.$client.query(
      `select
         (select count(*) from quiz_attempts where user_id = $1 and lesson_id = $2) as attempts,
         (select count(*) from lesson_progress where user_id = $1 and lesson_id = $2) as progress,
         (select count(*) from topic_opens where user_id = $1 and topic_id = $3) as opens`,
      [owners[0], lesson.id, topic.id],
    );
    expect(counts.rows[0]).toEqual({ attempts: "2", progress: "1", opens: "1" });
    expect(await alice.getLesson(lesson.id)).toMatchObject({ blocks: [quiz] });
  });

  test("translation rows stay inside the Owner who wrote them", async () => {
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops", language: "ru" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Stop",
      blocks: [code],
    }))!;
    await alice.updateLessonBlock(lesson.id, "sample", { ...code, title: "Loop" }, "en");
    expect(await bob.getLesson(lesson.id)).toBeUndefined();
    expect(await bob.updateLessonBlock(lesson.id, "sample", code, "en")).toBeUndefined();
    const rows = await db
      .select({ userId: lessonTranslations.userId })
      .from(lessonTranslations)
      .where(inArray(lessonTranslations.lessonId, [lesson.id]));
    expect(rows).toEqual([{ userId: owners[0] }]);
  });

  test("translation reports and sitemap group shared Lessons by entity and Track availability", async () => {
    const topic = await alice.upsertTopic({ slug: "shared", title: "Shared", language: "en" });
    const translated = (await alice.createLesson({
      topicId: topic.id,
      title: "First",
      blocks: [quiz],
    }))!;
    const original = (await alice.createLesson({
      topicId: topic.id,
      title: "Second",
      blocks: [code],
    }))!;
    await alice.updateLesson(translated.id, { title: "Первый" }, "ru");
    const tracks = [];
    for (const languages of [["en", "ru"], ["en"]]) {
      const track = await alice.createTrack({
        title: "Shared course",
        slug: fixtureIdentity("shared-course"),
        language: "en",
        availableLanguages: languages,
      });
      await alice.attachTopics(track.id, [topic.slug]);
      await alice.setTrackVisibility(track.id, "public", true);
      tracks.push(track);
    }
    const report = await alice.getTranslationStatus(tracks[0]!.id, "ru");
    expect(report?.lessons).toMatchObject([
      { id: translated.id, languages: [{ status: "up_to_date" }] },
      { id: original.id, languages: [{ status: "missing" }] },
    ]);
    const entry = (await publicReader(db).sitemap()).find((profile) => profile.login === handle);
    for (const track of tracks) {
      expect(entry?.tracks.find((row) => row.slug === track.slug)?.lessons).toMatchObject([
        {
          id: translated.id,
          translationLanguages: track.availableLanguages.includes("ru") ? ["ru"] : [],
        },
        { id: original.id, translationLanguages: [] },
      ]);
    }
  });

  test("a Practice answer reads one Quiz while the revision still covers every Lesson and visible Translation", async () => {
    const topic = await alice.upsertTopic({
      slug: "practice-projection",
      title: "Loops",
      language: "en",
    });
    const lessons = [];
    const blocks = (i: number, translated: boolean) => [
      { type: "theory", id: "read", markdown: "NO_TRANSFER_" + String(i).repeat(3000) },
      ...[0, 1].map((j) => ({
        ...quiz,
        id: "q-" + j,
        questions: [
          {
            ...quiz.questions[0]!,
            prompt: (translated ? "Какой? " : "Which? ") + i + "/" + j,
            explanation: (translated ? "Перевод " : "Original ") + i + "/" + j,
          },
        ],
      })),
    ];
    for (let i = 0; i < 6; i++) {
      const lesson = (await alice.createLesson({
        topicId: topic.id,
        title: "Lesson " + i,
        blocks: blocks(i, false),
      }))!;
      lessons.push(lesson);
      await alice.updateLesson(lesson.id, { blocks: blocks(i, true) }, "ru");
    }
    await alice.recordReviewResult(topic.id, "weak");
    const statements: { text: string; values: unknown[] }[] = [];
    const observed = forAuditTestUser(
      drizzle({
        client: db.$client,
        schema,
        logger: {
          logQuery: (text, values) => {
            if (/^select /i.test(text)) statements.push({ text, values });
          },
        },
      }),
      owners[0]!,
    );
    // Compare the actual projected rows of the two readers on the same PostgreSQL fixture.
    async function selectedRows() {
      const rows = [];
      for (const q of statements.splice(0)) {
        rows.push(...(await db.$client.query({ ...q, rowMode: "array" })).rows);
      }
      return JSON.stringify(rows);
    }
    const practice = (await observed.getPractice(topic.id, "ru"))!;
    expect(practice.questions).toHaveLength(12);
    const all = await selectedRows();
    expect(all).toContain("NO_TRANSFER_");
    const answer = {
      lessonId: lessons[0]!.id,
      blockId: "q-1",
      questionIndex: 0,
      revision: practice.revision,
      response: { unknown: true } as const,
    };
    expect(await observed.checkPracticeAnswer(topic.id, answer, "ru")).toMatchObject({
      explanation: "Перевод 0/1",
    });
    const one = await selectedRows();
    expect(one).not.toContain("NO_TRANSFER_");
    expect(one).not.toContain("Перевод 0/0");
    expect(one).not.toContain("Original 5/1");
    expect(Buffer.byteLength(one)).toBeLessThan(Buffer.byteLength(all) / 5);
    expect(
      await observed.checkPracticeAnswer(topic.id, { ...answer, blockId: "read" }, "ru"),
    ).toBeUndefined();
    expect(await selectedRows()).not.toContain("NO_TRANSFER_");
    await alice.updateLesson(lessons[5]!.id, { summary: "Changed other Lesson" });
    expect(await observed.checkPracticeAnswer(topic.id, answer, "ru")).toBe("stale");
    expect(
      await observed.checkPracticeAnswer(topic.id, { ...answer, blockId: "missing" }, "ru"),
    ).toBe("stale");
    const fresh = (await observed.getPractice(topic.id, "ru"))!;
    await alice.updateLesson(lessons[5]!.id, { title: "Новый заголовок" }, "ru");
    expect(
      await observed.checkPracticeAnswer(topic.id, { ...answer, revision: fresh.revision }, "ru"),
    ).toBe("stale");
    const changed = {
      ...quiz,
      id: "q-1",
      questions: [
        {
          ...quiz.questions[0]!,
          prompt: "A different question?",
          explanation: "Changed in English.",
        },
      ],
    };
    await alice.updateLessonBlock(lessons[0]!.id, "q-1", changed);
    for (const language of ["ru", "de"]) {
      // The RU overlay is now incompatible; there is no DE overlay.
      const current = (await observed.getPractice(topic.id, language))!;
      expect(
        await observed.checkPracticeAnswer(
          topic.id,
          { ...answer, revision: current.revision },
          language,
        ),
      ).toMatchObject({ explanation: "Changed in English." });
    }
    const empty = await alice.upsertTopic({ slug: "no-quiz", title: "Reading" });
    await alice.createLesson({
      topicId: empty.id,
      title: "Read",
      blocks: [{ type: "theory", markdown: "Text." }],
    });
    await alice.recordReviewResult(empty.id, "weak");
    expect(await observed.checkPracticeAnswer(empty.id, answer, "ru")).toBeUndefined();
    expect(await bob.checkPracticeAnswer(topic.id, answer, "ru")).toBeUndefined();
  });

  test("the public cover reads one Lesson without reloading the syllabus or leaking Quiz keys", async () => {
    const topic = await alice.upsertTopic({ slug: "loops", title: "Циклы", language: "ru" });
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Цикл",
      blocks: [quiz],
    }))!;
    const track = await alice.createTrack({
      title: "Циклы",
      language: "ru",
      availableLanguages: ["ru", "en"],
    });
    await alice.attachTopics(track.id, [topic.slug]);
    await alice.updateLesson(
      lesson.id,
      {
        title: "Loop",
        blocks: [
          { ...quiz, questions: [{ ...quiz.questions[0]!, prompt: "Which ends the loop?" }] },
        ],
      },
      "en",
    );
    await alice.setTrackVisibility(track.id, "public", true);
    const selects: string[] = [];
    const reader = publicReader(
      drizzle({
        client: db.$client,
        schema,
        logger: {
          logQuery(query) {
            if (/^select /i.test(query)) selects.push(query);
          },
        },
      }),
    );
    const assertPreview = async (locale: "ru" | "en", lang: string, title: string) => {
      const full = (await reader.lesson(undefined, track.slug, lesson.id, locale))!;
      selects.length = 0;
      const preview = await reader.lessonPreview(track.slug, lesson.id, locale);
      expect(selects).toHaveLength(1);
      expect(selects[0]).not.toMatch(/track_translations|topic_translations|topic_edges/);
      expect(preview).toEqual({ id: lesson.id, title, lang, blocks: full.blocks });
      expect(JSON.stringify(preview)).not.toMatch(/correctIndex|sourceHash|break leaves the loop/);
    };
    await assertPreview("ru", "ru", "Цикл");
    await assertPreview("en", "en", "Loop");
    await alice.updateLesson(lesson.id, { summary: "Новое описание" });
    await assertPreview("en", "en", "Loop"); // A stale but compatible Translation is still shown.
    await alice.updateTrack(track.id, { availableLanguages: ["ru"] });
    await assertPreview("en", "ru", "Цикл"); // A stored but unpublished Translation is not shown.
  });

  test("Lesson summaries select only text metadata and keep the Track's language permissions", async () => {
    const topic = await alice.upsertTopic({ slug: "outline", title: "Тема", language: "ru" });
    const translatedTrack = await alice.createTrack({
      title: "Обзор",
      language: "ru",
      availableLanguages: ["ru", "en"],
    });
    const originalTrack = await alice.createTrack({ title: "Только русский", language: "ru" });
    async function lesson(position: number, title: string) {
      return (await alice.createLesson({
        topicId: topic.id,
        title,
        summary: "Исходное описание",
        blocks: [{ id: "opening", type: "theory", markdown: "Источники." }],
        position,
      }))!;
    }
    const current = await lesson(1, "Актуальный");
    const stale = await lesson(2, "Устаревший");
    const missing = await lesson(3, "Без перевода");
    await alice.updateLesson(
      current.id,
      {
        title: "Current",
        blocks: [{ id: "opening", type: "theory", markdown: "Translated content." }],
      },
      "en",
    );
    await alice.updateLesson(stale.id, { summary: "Earlier translation." }, "en");
    await alice.updateLesson(stale.id, { title: "Обновлённый" });

    for (const track of [translatedTrack, originalTrack]) {
      await alice.attachTopics(track.id, [topic.slug]);
      await alice.setTrackVisibility(track.id, "public", true);
    }

    const selects: string[] = [];
    const reader = forAuditTestUser(
      drizzle({
        client: db.$client,
        schema,
        logger: { logQuery: (sql) => selects.push(sql) },
      }),
      owners[1]!,
    );
    const authorRows = await alice.listLessonSummaries(topic.id);
    // Without an Enrollment the learner has no access to the Topic.
    expect(await reader.listLessonSummaries(topic.id)).toEqual([]);
    await reader.enrollTrack(handle, translatedTrack.slug);
    await reader.enrollTrack(handle, originalTrack.slug);
    const read = await reader.markLessonRead(current.id);
    const rows = await reader.listLessonSummaries(topic.id);
    expect(rows.map((row) => row.id)).toEqual([current.id, stale.id, missing.id]);

    selects.length = 0;
    expect(await reader.presentLessonSummaries(rows, "ru", translatedTrack.id)).toEqual(
      rows.map((row) => ({ ...row, translation: "original" })),
    );
    expect(selects).toEqual([]);

    const localized = await reader.presentLessonSummaries(rows, "en", translatedTrack.id);
    expect(localized).toEqual([
      { ...rows[0], title: "Current", readAt: read?.readAt, translation: "up_to_date" },
      { ...rows[1], summary: "Earlier translation.", translation: "stale" },
      { ...rows[2], translation: "missing" },
    ]);
    expect(selects).toHaveLength(1);
    expect(selects[0]).toContain('from "lesson_translations"');
    expect(selects[0]).not.toMatch(/"(blocks|terms|created_at|updated_at)"|xmin/);

    expect(await reader.presentLessonSummaries(rows, "en", originalTrack.id)).toEqual(
      rows.map((row) => ({ ...row, translation: "missing" })),
    );
    // The author's preview is allowed to see their Translation even on the original-only Track.
    expect(await alice.presentLessonSummaries(authorRows, "en", originalTrack.id)).toEqual(
      localized.map((row) => ({ ...row, readAt: null })),
    );

    const full = (await reader.getLesson(current.id))!;
    expect((await reader.lessonReading(full, "en", translatedTrack.id)).lesson.blocks).toEqual([
      { id: "opening", type: "theory", markdown: "Translated content." },
    ]);
  });

  test("the Reading Language is remembered per Track and leaves the learning record alone", async () => {
    const track = await alice.createTrack({
      title: "Loops",
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await alice.upsertTopic({ slug: "loops", title: "Loops", language: "en" });
    await alice.attachTopics(track.id, ["loops"]);
    const lesson = (await alice.createLesson({
      topicId: topic.id,
      title: "Stop",
      blocks: [quiz],
    }))!;
    const attempt = await alice.recordQuizAttempt(lesson.id, "check", [0], "ui");
    const read = await alice.markLessonRead(lesson.id);
    await alice.setMastery(topic.id, 2, "showed the trace");
    const before = await alice.getTrack(track.id);
    expect(before?.revision).toBe(1);
    expect(before?.readingLanguage).toBeNull();

    const remembered = await alice.setReadingLanguage(track.id, "ru");
    expect(remembered).toMatchObject({ id: track.id, readingLanguage: "ru", revision: 1 });
    expect(await alice.setReadingLanguage({ slug: track.slug }, "en")).toMatchObject({
      readingLanguage: "en",
      revision: 1,
    });
    await expect(alice.setReadingLanguage(track.id, "pt-br")).rejects.toThrow(/Available Language/);
    await expect(alice.setReadingLanguage(track.id, "nope")).rejects.toThrow(/Available Language/);
    expect(await bob.setReadingLanguage(track.id, "ru")).toBeUndefined();
    expect(await alice.getTrack(track.id)).toMatchObject({ readingLanguage: "en", revision: 1 });

    expect(attempt?.correct).toBe(1);
    expect(read?.readAt).toBeInstanceOf(Date);
    expect(await alice.getMastery(topic.id)).toMatchObject({ level: 2 });
    expect((await alice.getLessonDetails(lesson.id))?.readAt).toEqual(read?.readAt);
    const counts = await db.$client.query(
      `select
         (select count(*) from quiz_attempts where user_id = $1 and lesson_id = $2) as attempts,
         (select count(*) from lesson_progress where user_id = $1 and lesson_id = $2) as progress`,
      [owners[0], lesson.id],
    );
    expect(counts.rows[0]).toEqual({ attempts: "1", progress: "1" });
    expect((await alice.trackForTopic(topic.id))?.id).toBe(track.id);
    expect((await bob.trackForTopic(topic.id))?.id).toBeUndefined();
  });

  test("an unchanged Track title or description leaves the revision and its Translation current", async () => {
    const track = await alice.createTrack({
      title: "Plans",
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    await alice.updateTrack(track.id, { translation: { language: "ru", title: "Планы" } });
    const stored = () => alice.getTrack(track.id);
    const viewed = async () => alice.presentTrack((await stored())!, "ru");
    expect(await stored()).toMatchObject({ title: "Plans", description: null, revision: 1 });
    expect(await viewed()).toMatchObject({ title: "Планы", translation: "up_to_date" });

    expect(await alice.updateTrack(track.id, { title: "Plans" })).toMatchObject({ revision: 1 });
    expect(await alice.updateTrack(track.id, { description: null })).toMatchObject({
      description: null,
      revision: 1,
    });
    expect(await alice.updateTrack(track.id, { title: "Plans", description: null })).toMatchObject({
      revision: 1,
    });
    expect(await viewed()).toMatchObject({ translation: "up_to_date" });
    expect(
      (await alice.updateTrackDetails(track.id, { title: "Plans" }, { expectedRevision: 1 }))
        ?.track,
    ).toMatchObject({ revision: 1 });

    const described = (await alice.updateTrack(track.id, { description: "A weekly plan." }))!;
    expect(described).toMatchObject({ description: "A weekly plan.", revision: 2 });
    expect(await alice.presentTrack(described, "ru")).toMatchObject({ translation: "stale" });
    await expect(
      alice.updateTrackDetails(track.id, { title: "Roadmap" }, { expectedRevision: 1 }),
    ).rejects.toThrow(/revision/);

    await alice.updateTrack(track.id, {
      translation: { language: "ru", description: "Недельный план." },
    });
    expect(await viewed()).toMatchObject({ translation: "up_to_date" });
    expect(await alice.updateTrack(track.id, { description: "A weekly plan." })).toMatchObject({
      revision: 2,
    });
    expect(await viewed()).toMatchObject({ translation: "up_to_date" });

    const cleared = (await alice.updateTrack(track.id, { description: null }))!;
    expect(cleared).toMatchObject({ description: null, revision: 3 });
    expect(await alice.presentTrack(cleared, "ru")).toMatchObject({ translation: "stale" });

    await alice.updateTrack(track.id, { translation: { language: "ru", description: null } });
    expect(await viewed()).toMatchObject({ description: null, translation: "up_to_date" });
    const retitled = (await alice.updateTrack(track.id, { title: "Schedules" }))!;
    expect(retitled).toMatchObject({ title: "Schedules", revision: 4 });
    expect(await alice.presentTrack(retitled, "ru")).toMatchObject({
      title: "Планы",
      translation: "stale",
    });
  });
});
