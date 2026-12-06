import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { forUser } from "@startodel/db";
import { tracks } from "@startodel/db/schema";

export async function checkAuthorAnalytics({
  db,
  page,
  signIn,
  visit,
  request,
  origin,
  directory,
}) {
  await mkdir(directory, { recursive: true });
  async function account(login) {
    await signIn(login);
    const me = await (await request.get(origin + "/api/me")).json();
    return { own: forUser(db, me.user.id), me };
  }
  const { own: author, me } = await account("analytics-author");
  await author.updateProfile({ onboardedAt: new Date() });
  const [track] = await db
    .insert(tracks)
    .values({
      userId: me.user.id,
      title: "Reading query plans",
      slug: "reading-plans-" + crypto.randomUUID(),
      language: "en",
      availableLanguages: ["en"],
      public: true,
    })
    .returning();
  const programme = [
    ["scan-cost", "Scan cost", "Compare two scans"],
    ["estimates", "Cardinality estimates", "Read a row estimate"],
    ["join-strategy", "Join strategies", "Choose a join algorithm"],
  ];
  const question = {
    prompt: "What does a plan’s cost estimate?",
    options: ["Elapsed milliseconds", "Relative work", "Number of rows"],
    correctIndex: 1,
    variants: [{ prompt: "Two plans have different costs. Which quantity is being compared?" }],
  };
  const quiz = { type: "quiz", id: "cost", questions: [question] };
  const exercise = {
    type: "exercise",
    kind: "explain",
    id: "scans",
    prompt: "Why might a sequential scan cost less?",
    solution: "Reading most pages in order can be cheaper than looking them up separately.",
  };
  for (const [slug, title, lesson] of programme) {
    const topic = await author.upsertTopic({ slug, title });
    await author.createLesson({
      topicId: topic.id,
      title: lesson,
      blocks:
        slug === "scan-cost"
          ? [quiz, exercise]
          : [
              {
                id: "read",
                type: "theory",
                markdown: "Compare the estimate with the rows observed in EXPLAIN ANALYZE.",
              },
            ],
    });
  }
  await author.attachTopics(
    track.id,
    programme.map(([slug]) => slug),
  );
  let detailed;
  for (const [i, name] of ["mira", "lev", "vera", "tim"].entries()) {
    const { own } = await account(name);
    const fork = await own.forkTrack(me.handle, track.slug);
    for (const [slug] of programme.slice(0, 3 - i)) {
      const t = await own.getTopicBySlug(slug);
      const [lesson] = await own.listLessonSummaries(t.id);
      await own.markLessonRead(lesson.id);
      if (slug !== "scan-cost") continue;
      const first = [
        {
          choice: 0,
          confidence: "sure",
        },
        { choice: 1, confidence: "unsure" },
        { unknown: true },
      ];
      await own.recordQuizAttempt(lesson.id, quiz.id, [first[i]], "ui");
      if (i !== 0) continue;
      detailed = { id: fork.id, handle: await own.getPublicHandle() };
      const practice = await own.getPractice(t.id);
      await own.submitPractice(t.id, practice.revision, [
        {
          lessonId: lesson.id,
          blockId: quiz.id,
          answers: [0],
          reasks: [{ questionIndex: 0, variant: 0, response: { choice: 1 } }],
        },
      ]);
      await own.recordQuizAttempt(lesson.id, quiz.id, [1], "ui");
      const attempt = await own.saveExerciseAttempt(
        lesson.id,
        exercise.id,
        "Reading the whole table in order avoids repeated index lookups.",
        fork.id,
      );
      await own.assessExerciseAttempt(lesson.id, exercise.id, attempt.id, "got-it");
      const grill = await own.startGrill({ title: "Choosing a scan", trackId: fork.id });
      const prompt = await own.addGrillQuestion(grill.id, {
        topicId: t.id,
        prompt: "When is a sequential scan cheaper?",
      });
      await own.answerGrillQuestion(prompt.id, "When most rows must be visited.", "ui");
      await own.judgeGrillQuestion(prompt.id, "strong");
      await own.updateLesson(lesson.id, {
        blocks: [
          {
            ...quiz,
            questions: [{ ...question, prompt: "Which quantity does the planner compare?" }],
          },
          exercise,
        ],
      });
      await own.recordQuizAttempt(lesson.id, quiz.id, [{ unknown: true }], "ui");
    }
  }
  await signIn("analytics-author");
  await page.setViewportSize({ width: 1440, height: 1000 });
  async function capture(name) {
    const section = page.locator("#author-analytics");
    await section.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const clip = await section.evaluate((el) => {
      el.scrollIntoView({ block: "start", behavior: "instant" });
      const r = el.getBoundingClientRect();
      return { x: 0, y: Math.floor(scrollY), width: innerWidth, height: Math.ceil(r.bottom) };
    });
    await page.screenshot({
      path: join(directory, name + ".png"),
      clip,
      fullPage: true,
      animations: "disabled",
    });
  }
  for (const locale of ["en", "ru"]) {
    await visit((locale === "ru" ? "/ru" : "") + "/tracks/" + track.slug + "#author-analytics");
    const table = page.locator(".s-learner-table");
    assert.equal(await table.locator("tbody tr").count(), 4);
    await page
      .locator("#author-analytics")
      .getByRole("cell", { name: "33%", exact: true })
      .waitFor();
    await page.getByRole("cell", { name: "1 / 1 (100%)", exact: true }).waitFor();
    await capture("analytics-reask-overview-" + locale + "-1440");
    await capture("analytics-signals-overview-" + locale + "-1440");
    await capture("overview-" + locale + "-1440");
    await table.getByRole("link", { name: "@" + detailed.handle, exact: true }).click();
    const diff = page.locator("#author-analytics .s-diff");
    await diff.waitFor();
    assert.equal(await diff.getByText("json", { exact: true }).count(), 1);
    const highlightedChange = diff.locator('.is-added .s-diff__text span[style*="color"]').first();
    assert.match(
      await highlightedChange.evaluate((el) => getComputedStyle(el).fontFamily),
      /monospace/,
    );
    assert.equal(await diff.locator("pre").count(), 2);
    assert.equal(
      await page.locator("#author-analytics table").filter({ hasText: "Relative work" }).count(),
      1,
    );
    const messages = locale === "ru" ? ru : en;
    const recovered = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: messages.analytics.practice, exact: true }) })
      .filter({ has: page.getByRole("cell", { name: "Elapsed milliseconds", exact: true }) });
    await recovered.getByRole("cell", { name: messages.quiz.wrong, exact: true }).waitFor();
    await recovered.getByRole("cell", { name: messages.quiz.right, exact: true }).waitFor();
    await capture("analytics-signals-learner-" + locale + "-1440");
    await capture("learner-" + locale + "-1440");
    await diff.locator(".s-diff__switch button").last().click();
    await highlightedChange.waitFor();
    assert.equal(await diff.locator("pre").count(), 1);
  }
}
