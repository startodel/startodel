import { randomInt } from "node:crypto";
import { inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { createDatabase, forUser, publicReader, signInWithGitHub } from "@startodel/db";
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
  let alice: ReturnType<typeof forUser>;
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
    alice = forUser(db, a.id);
    bob = forUser(db, b.id);
    handle = (await alice.getPublicHandle())!;
  });
  afterEach(async () => {
    try {
      await db.delete(users).where(inArray(users.id, owners));
    } finally {
      await db.$client.end();
    }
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
    expect(await bob.getTranslationStatus(track.id)).toEqual(
      await alice.getTranslationStatus(track.id),
    );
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
});
