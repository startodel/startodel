import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { eq, inArray } from "drizzle-orm";
import { createDatabase, forUser } from "@startodel/db";
import { forkLessonSources, profiles, tracks, users } from "@startodel/db/schema";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("Author Analytics", () => {
  let db: ReturnType<typeof createDatabase>;
  let members: (typeof users.$inferSelect)[];
  let author: ReturnType<typeof forUser>, learner: typeof author, other: typeof author;
  let source: typeof tracks.$inferSelect;
  beforeEach(async () => {
    db = createDatabase(url!);
    members = await db
      .insert(users)
      .values(["author", "learner", "other"].map((login) => ({ login, handle: randomUUID() })))
      .returning();
    await db.insert(profiles).values(members.map((m) => ({ userId: m.id })));
    [author, learner, other] = members.map((m) => forUser(db, m.id)) as [
      typeof author,
      typeof author,
      typeof author,
    ];
    [source] = (await db
      .insert(tracks)
      .values({
        userId: members[0]!.id,
        slug: "analytics-" + randomUUID(),
        title: "Query plans",
        language: "en",
        availableLanguages: ["en"],
        public: true,
      })
      .returning()) as [typeof source];
  });
  afterEach(async () => {
    try {
      await db.delete(users).where(
        inArray(
          users.id,
          members.map((m) => m.id),
        ),
      );
    } finally {
      await db.$client.end();
    }
  });

  test("a Public Fork cannot grant another learner a Fork", async () => {
    const fork = (await learner.forkTrack(members[0]!.handle, source.slug))!;
    await db
      .update(tracks)
      .set({ public: true, slug: "copy-" + fork.id })
      .where(eq(tracks.id, fork.id));
    await expect(other.forkTrack(members[1]!.handle, "copy-" + fork.id)).rejects.toThrow(
      "A Fork cannot be forked",
    );
    await author.deleteTrack(source.id);
    expect(await learner.getTrackAnalytics(fork.id)).toBeUndefined();
    await expect(other.forkTrack(members[1]!.handle, "copy-" + fork.id)).rejects.toThrow(
      "A Fork cannot be forked",
    );
  });

  test("the original Owner sees direct private Forks, excluding their own progress and second-generation Forks", async () => {
    const fork = (await learner.forkTrack(members[0]!.handle, source.slug))!;
    await other.createTrack(
      { title: "Old nested copy" },
      { id: fork.id, login: members[1]!.handle, slug: fork.slug },
    );
    const result = await author.getTrackAnalytics(source.id);
    expect(result?.counts).toEqual({ forks: 1, started: 0, active7: 0, active30: 0, completed: 0 });
    expect(result?.learners.map((row) => row.handle)).toEqual([members[1]!.handle]);
    expect(await other.getTrackAnalytics(source.id)).toBeUndefined();
    expect(await learner.getTrackAnalytics(source.id)).toBeUndefined();
    expect(await learner.getTrackAnalytics(fork.id)).toBeUndefined();
    expect(await other.getLearnerAnalytics(source.id, fork.id)).toBeUndefined();
    expect(await author.getLearnerAnalytics(source.id, randomUUID())).toBeUndefined();
  });

  test("first answers, practice, outdated versions, progress and Lesson edits follow the copied Lesson", async () => {
    const topic = await author.upsertTopic({ slug: "plans", title: "Query plans" });
    await author.attachTopics(source.id, [topic.slug]);
    const q = {
      prompt: "What does cost estimate?",
      options: ["Milliseconds", "Work"],
      correctIndex: 1,
    };
    const quiz = { type: "quiz" as const, id: "cost", questions: [q] };
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Costs",
      blocks: [quiz],
    }))!;
    await author.markLessonRead(lesson.id);
    const fork = (await learner.forkTrack(members[0]!.handle, source.slug))!;
    const copiedTopic = (await learner.getTopicBySlug(topic.slug))!;
    const [copy] = await learner.listLessonSummaries(copiedTopic.id);
    expect((await author.getTrackAnalytics(source.id))?.counts.started).toBe(0);
    await learner.markLessonRead(copy!.id);
    await learner.recordQuizAttempt(copy!.id, quiz.id, [0], "ui");
    await learner.recordQuizAttempt(copy!.id, quiz.id, [1], "ui");
    const practice = (await learner.getPractice(copiedTopic.id))!;
    await learner.submitPractice(copiedTopic.id, practice.revision, [
      { lessonId: copy!.id, blockId: quiz.id, answers: [1] },
    ]);
    await learner.updateLesson(copy!.id, {
      blocks: [{ ...quiz, questions: [{ ...q, prompt: "Which unit is estimated?" }] }],
    });
    await learner.recordQuizAttempt(copy!.id, quiz.id, [1], "ui");
    const result = (await author.getTrackAnalytics(source.id))!;
    expect(result.counts).toEqual({ forks: 1, started: 1, completed: 1, active7: 1, active30: 1 });
    expect(result.topics[0]).toMatchObject({ learners: 1, quizAccuracy: 0 });
    expect(result.questions[0]).toMatchObject({
      firstAttempts: 1,
      correct: 0,
      wrongOption: "Milliseconds",
      outdated: 1,
    });
    expect(result.outdated).toBe(1);
    const added = (await learner.createLesson({
      topicId: copiedTopic.id,
      title: "My example",
      blocks: [],
    }))!;
    const detail = (await author.getLearnerAnalytics(source.id, fork.id))!;
    expect(detail.answers.map((a) => [a.chosen, a.correct, a.context, a.outdated])).toEqual([
      ["Milliseconds", false, "lesson", false],
      ["Work", true, "lesson", false],
      ["Work", true, "practice", false],
      ["Work", true, "lesson", true],
    ]);
    expect(detail.reviews).toMatchObject([
      { verdict: "strong", practiceCorrect: 1, practiceTotal: 1 },
    ]);
    expect(detail.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: copy!.id,
          added: false,
          before: expect.stringContaining(q.prompt),
          after: expect.stringContaining("Which unit"),
        }),
        expect.objectContaining({ id: added.id, added: true, before: "" }),
      ]),
    );
    expect((await author.getTrackAnalytics(source.id))?.counts.completed).toBe(0);
    await db.delete(forkLessonSources).where(eq(forkLessonSources.trackId, fork.id));
    const legacy = (await author.getTrackAnalytics(source.id))!;
    expect(legacy.counts.started).toBe(1);
    expect(legacy.topics[0]).toMatchObject({ learners: 1, counts: [0, 0, 0, 0, 0] });
    expect(legacy.questions).toEqual([]);
    expect(await author.getLearnerAnalytics(source.id, fork.id)).toMatchObject({
      changes: [],
      answers: [],
      reviews: [],
    });
  });
  test("variant edits keep recovery under one question and changed originals exclude it", async () => {
    const topic = await author.upsertTopic({ slug: "count", title: "Count" });
    await author.attachTopics(source.id, [topic.slug]);
    const q = {
      prompt: "How many?",
      options: ["One", "Two"],
      correctIndex: 1,
      variants: [{ prompt: "Count the pair." }],
    };
    const quiz = { type: "quiz", id: "q", questions: [q] };
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Pairs",
      blocks: [quiz],
    }))!;
    const fork = (await learner.forkTrack(members[0]!.handle, source.slug))!;
    const copy = (
      await learner.listLessonSummaries((await learner.getTopicBySlug(topic.slug))!.id)
    )[0]!;
    const repeat = { questionIndex: 0, variant: 0, response: { choice: 1 } };
    await learner.recordQuizAttempt(copy.id, quiz.id, [{ choice: 0, confidence: "sure" }], "mcp", [
      repeat,
    ]);
    await learner.recordQuizAttempt(copy.id, quiz.id, [{ unknown: true }], "mcp", [
      { ...repeat, variant: null, response: { unknown: true } },
    ]);
    await author.updateLesson(lesson.id, {
      blocks: [{ ...quiz, questions: [{ ...q, variants: [] }] }],
    });
    expect((await author.getTrackAnalytics(source.id))?.questions).toMatchObject([
      {
        firstAttempts: 1,
        correct: 0,
        accuracy: 0,
        confidentWrongRate: 1,
        dontKnowRate: 0,
        reasks: 2,
        recovered: 1,
        recoveredRate: 0.5,
        outdated: 0,
      },
    ]);
    expect((await author.getLearnerAnalytics(source.id, fork.id))?.answers).toMatchObject([
      { reaskCorrect: true },
      { reaskCorrect: false },
    ]);
    await author.updateLesson(lesson.id, {
      blocks: [{ ...quiz, questions: [{ ...q, prompt: "Which count?" }] }],
    });
    expect((await author.getTrackAnalytics(source.id))?.questions).toMatchObject([
      { firstAttempts: 0, reasks: 0, recovered: 0, recoveredRate: null, outdated: 2 },
    ]);
  });
  test("the original author sees only results for this Fork and no account or Profile fields", async () => {
    const topic = await author.upsertTopic({ slug: "estimates", title: "Estimates" });
    const task = {
      type: "exercise" as const,
      id: "explain",
      prompt: "What can skew an estimate?",
      solution: "Skewed data.",
    };
    await author.createLesson({ topicId: topic.id, title: "Cardinality", blocks: [task] });
    await author.attachTopics(source.id, [topic.slug]);
    const fork = (await learner.forkTrack(members[0]!.handle, source.slug))!;
    const forkTopic = (await learner.getTopicBySlug(topic.slug))!;
    const [copy] = await learner.listLessonSummaries(forkTopic.id);
    const unrelated = await learner.createTrack({ title: "Other work" });
    await learner.attachTopics(unrelated.id, [forkTopic.slug]);
    const answer = (await learner.saveExerciseAttempt(
      copy!.id,
      task.id,
      "Uneven distribution",
      fork.id,
    ))!;
    await learner.assessExerciseAttempt(copy!.id, task.id, answer.id, "partly");
    await learner.saveExerciseAttempt(copy!.id, task.id, "Unrelated exercise answer", unrelated.id);
    for (const [trackId, prompt] of [
      [fork.id, "How did the estimate differ?"],
      [unrelated.id, "Unrelated Grill prompt"],
    ] as const) {
      const grill = (await learner.startGrill({ trackId, title: "Estimates" }))!;
      const question = (await learner.addGrillQuestion(grill.id, {
        topicId: forkTopic.id,
        prompt,
      }))!;
      await learner.answerGrillQuestion(question.id, "Too low", "ui");
      await learner.judgeGrillQuestion(question.id, "strong");
    }
    await learner.updateProfile({ notes: "Personal note", goals: ["Private questionnaire"] });
    await learner.recordReviewResult(forkTopic.id, "partial", "Private review note");
    const detail = (await author.getLearnerAnalytics(source.id, fork.id))!;
    expect(detail.exercises).toMatchObject([
      { answer: "Uneven distribution", assessment: "partly" },
    ]);
    expect(detail.grills).toMatchObject([
      { prompt: "How did the estimate differ?", verdict: "strong" },
    ]);
    expect(detail.reviews).toMatchObject([{ verdict: "partial" }]);
    expect(detail.changes).toEqual([]);
    const json = JSON.stringify(detail);
    expect(json).not.toMatch(
      /Personal note|Private questionnaire|Private review note|Unrelated|"login"|"email"|"userId"/,
    );
    const foreign = (await other.forkTrack(members[0]!.handle, source.slug))!;
    expect(await author.getLearnerAnalytics(unrelated.id, foreign.id)).toBeUndefined();
    const another = await author.createTrack({ title: "Another original" });
    expect(await author.getLearnerAnalytics(another.id, fork.id)).toBeUndefined();
  });

  test("changing the source version never promotes a later matching retry to first attempt", async () => {
    const topic = await author.upsertTopic({ slug: "sort", title: "Sorting" });
    await author.attachTopics(source.id, [topic.slug]);
    const quiz = {
      id: "compare",
      type: "quiz" as const,
      questions: [
        {
          prompt: "Which value comes first?",
          options: ["X", "Y"],
          correctIndex: 0,
          code: { language: "text", source: "X < Y" },
        },
      ],
    };
    const sourceLesson = (await author.createLesson({
      topicId: topic.id,
      title: "Comparators",
      blocks: [quiz],
    }))!;
    await learner.forkTrack(members[0]!.handle, source.slug);
    const localTopic = (await learner.getTopicBySlug(topic.slug))!;
    const [copy] = await learner.listLessonSummaries(localTopic.id);
    await learner.recordQuizAttempt(copy!.id, quiz.id, [{ unknown: true }], "ui");
    const newQuiz = {
      ...quiz,
      questions: [
        { ...quiz.questions[0]!, code: { language: "text", source: "Y < X" }, correctIndex: 1 },
      ],
    };
    await author.updateLesson(sourceLesson.id, { blocks: [newQuiz] });
    await learner.updateLesson(copy!.id, { blocks: [newQuiz] });
    await learner.recordQuizAttempt(copy!.id, quiz.id, [1], "ui");
    expect((await author.getTrackAnalytics(source.id))?.questions).toMatchObject([
      {
        firstAttempts: 0,
        correct: 0,
        outdated: 1,
        wrongOption: null,
        dontKnowRate: null,
        confidentWrongRate: null,
      },
    ]);
    await author.updateLesson(sourceLesson.id, { blocks: [] });
    expect(await author.getTrackAnalytics(source.id)).toMatchObject({ questions: [], outdated: 2 });
  });
  test("wrong-option frequency uses first answers per learner, including Practice as the first answer", async () => {
    const [third] = await db
      .insert(users)
      .values({ login: "reader", handle: randomUUID() })
      .returning();
    members.push(third!);
    const topic = await author.upsertTopic({ slug: "estimates", title: "Estimates" });
    const q = {
      prompt: "What does cost estimate?",
      options: ["Rows", "Time", "Work"],
      correctIndex: 2,
    };
    await author.createLesson({
      topicId: topic.id,
      title: "Costs",
      blocks: [
        {
          type: "quiz",
          id: "cost",
          questions: [q, { ...q, prompt: "Which estimate changes with page cost?" }],
        },
      ],
    });
    await author.attachTopics(source.id, [topic.slug]);
    const copies = [learner, other, forUser(db, third!.id)];
    for (const [i, own] of copies.entries()) {
      await own.forkTrack(members[0]!.handle, source.slug);
      const t = (await own.getTopicBySlug(topic.slug))!;
      const [l] = await own.listLessonSummaries(t.id);
      if (i === 2) {
        await own.markLessonRead(l!.id);
        const practice = (await own.getPractice(t.id))!;
        await own.submitPractice(t.id, practice.revision, [
          {
            lessonId: l!.id,
            blockId: "cost",
            answers: [{ choice: 1 }, { choice: 0, confidence: "sure" }],
          },
        ]);
      } else
        await own.recordQuizAttempt(
          l!.id,
          "cost",
          [{ choice: i }, i === 0 ? { unknown: true } : { choice: 2, confidence: "unsure" }],
          "ui",
        );
      await own.recordQuizAttempt(l!.id, "cost", [0, 0], "ui");
      await own.recordQuizAttempt(l!.id, "cost", [2, 2], "ui");
    }
    const overview = (await author.getTrackAnalytics(source.id))!;
    expect(overview.quizTotals).toMatchObject({
      firstAttempts: 6,
      chosenAttempts: 5,
      correct: 1,
      unknown: 1,
      confidentWrong: 1,
      dontKnowRate: 1 / 6,
      confidentWrongRate: 1 / 5,
    });
    expect(overview.topics[0]!.quizAccuracy).toBe(1 / 5);
    expect(overview.questions).toMatchObject([
      { firstAttempts: 3, correct: 0, wrongOption: "Time", outdated: 0 },
      {
        firstAttempts: 3,
        chosenAttempts: 2,
        correct: 1,
        accuracy: 0.5,
        wrongOption: "Rows",
        unknown: 1,
        confidentWrong: 1,
        dontKnowRate: 1 / 3,
        confidentWrongRate: 0.5,
      },
    ]);
    const fork = overview.learners.find((row) => row.handle === members[1]!.handle)!;
    const detail = await author.getLearnerAnalytics(source.id, fork.id);
    expect(detail?.answers[1]).toMatchObject({
      choice: null,
      chosen: null,
      unknown: true,
      correct: null,
      outdated: false,
    });
  });
});
