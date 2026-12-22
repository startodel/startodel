import { pastAttempt, sourceExercise } from "../../../packages/db/test/exercise-lesson.ts";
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
  deterministic,
  sessionSecret,
}) {
  await mkdir(directory, { recursive: true });
  async function account(login) {
    await signIn(login);
    const me = await (await request.get(origin + "/api/me")).json();
    return { own: forUser(db, me.user.id, undefined, undefined, sessionSecret), me };
  }
  const { own: author, me } = await account("analytics-author");
  await author.updateProfile({ onboardedAt: new Date() });
  const [track] = await db
    .insert(tracks)
    .values({
      userId: me.user.id,
      title: "Reading query plans",
      description: "Follow a query plan from the first scan to the final join.",
      sources: { docs: ["https://example.org/workshop/query-plan-notes"] },
      slug: deterministic ? "reading-query-plans" : "reading-plans-" + crypto.randomUUID(),
      language: "en",
      availableLanguages: ["en"],
      visibility: "invite",
    })
    .returning();
  const programme = [
    ["scan-cost", "Scan cost", "Compare two scans"],
    ["estimates", "Cardinality estimates", "Read a row estimate"],
    ["join-strategy", "Join strategies", "Choose a join algorithm"],
  ];
  const question = {
    prompt: "What does a plan’s cost estimate?",
    options: [
      { text: "Elapsed milliseconds" },
      { text: "Relative work" },
      { text: "Number of rows" },
    ],
    correctIndex: 1,
    variants: [{ prompt: "Two plans have different costs. Which quantity is being compared?" }],
  };
  const quiz = { type: "quiz", id: "cost", questions: [question] };
  let firstLesson;
  for (const [slug, title, lesson] of programme) {
    const topic = await author.upsertTopic({
      slug,
      title,
      summary: slug === "scan-cost" ? "Read a scan in a query plan." : null,
    });
    const item = await author.createLesson({
      topicId: topic.id,
      title: lesson,
      ...(slug === "scan-cost" && {
        summary: "Compare plan costs.",
        terms: [{ id: "cost", term: "Cost", definition: "Time in milliseconds." }],
      }),
      blocks:
        slug === "scan-cost"
          ? [
              quiz,
              {
                id: "cost-factors",
                type: "theory",
                markdown:
                  "The planner compares relative work, including pages read and rows examined.",
              },
            ]
          : [
              {
                id: "read",
                type: "theory",
                markdown: "Compare the estimate with the rows observed in EXPLAIN ANALYZE.",
              },
            ],
    });
    if (slug === "scan-cost") firstLesson = item.id;
  }
  await author.attachTopics(
    track.id,
    programme.map(([slug]) => slug),
  );
  await sourceExercise(db, author, track.id, firstLesson, "scans");
  await author.addEdges([
    { from: "scan-cost", to: "estimates" },
    { from: "estimates", to: "join-strategy" },
  ]);
  const codes = await author.issueInviteCodes(track.id, { count: 6, label: "Query plan workshop" });
  await author.revokeInviteCode(track.id, codes[5].id);
  let detailed;
  for (const [i, name] of ["mira", "lev", "vera", "tim"].entries()) {
    const { own } = await account(name);
    const enrollment = await own.enrollTrack(me.handle, track.slug, codes[i].code);
    for (const [slug] of programme.slice(0, 3 - i)) {
      const sourceTopic = await author.getTopicBySlug(slug);
      const [lesson] = await own.listLessonSummaries(sourceTopic.id);
      await own.markLessonRead(lesson.id);
      const t = await own.getTopicBySlug(slug);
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
      detailed = { id: enrollment.id, handle: await own.getPublicHandle() };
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
      await pastAttempt(
        db,
        own,
        lesson.id,
        "scans",
        "Reading the whole table in order avoids repeated index lookups.",
        track.id,
        { assessment: "got-it" },
      );
      const grill = await own.startGrill({ title: "Choosing a scan", trackId: track.id });
      const prompt = await own.addGrillQuestion(grill.id, {
        topicId: t.id,
        prompt: "When is a sequential scan cheaper?",
      });
      await own.answerGrillQuestion(prompt.id, "When most rows must be visited.", "ui");
      await own.judgeGrillQuestion(prompt.id, "strong");
      await own.recordQuizAttempt(lesson.id, quiz.id, [{ unknown: true }], "ui");
    }
  }
  const audit = await author.getTrackAudit(track.id);
  const run = await author.startAuditRun(track.id);
  const findings = [
    { level: "green" },
    { level: "yellow", category: "gaps", comment: "Explain how table size changes the scan cost." },
    { level: "red", category: "facts", comment: "Distinguish estimated and observed row counts." },
  ];
  const blocks = audit.lessons.flatMap((lesson) =>
    lesson.blocks.map(({ blockId, hash }) => ({ lessonId: lesson.id, blockId, hash })),
  );
  // One green, one yellow, one red and one unchecked Lesson Block.
  // The migrated Track Exercise must not contribute another Block.
  assert.equal(blocks.length, 4);
  await author.recordBlockAudits(
    run.id,
    findings.map((finding, i) => ({ ...blocks[i], ...finding })),
  );
  const { lessonId, terms } = audit.subjects.lessons[0];
  const correction = "Define cost in planner units.";
  await author.recordSubjectAudits(run.id, [
    {
      kind: "lesson_term",
      lessonId,
      termId: terms[0].termId,
      hash: terms[0].currentHash,
      level: "red",
      category: "facts",
      comment: correction,
    },
  ]);
  const evidence = {
    blockId: "cost",
    nextBlockId: "cost-factors",
    distinction: "Cost estimates work, not elapsed time.",
    changedCase: "If cost halves, predict less work without promising half the time.",
  };
  const comment = "Explain relative work before asking learners to compare plans.";
  const entry = (lesson, evidence) => ({
    lessonId: lesson.id,
    revision: lesson.revision,
    hash: lesson.rubric.currentHash,
    rubric: {
      accuracy: 4,
      clarity: 3,
      practice: 4,
      pacing: 4,
      style: 5,
      evidence,
      findings: {
        accuracy: {
          blockId: evidence.nextBlockId ?? evidence.blockId,
          comment: "The planner compares estimated work.",
        },
        practice: { blockId: evidence.blockId, comment: "The Quiz separates work from time." },
        pacing: { blockId: evidence.blockId, comment: "The first question introduces one unit." },
        style: { blockId: evidence.blockId, comment: "The prompt names the plan directly." },
        clarity: {
          blockId: evidence.blockId,
          comment: "Cost is undefined at this point.",
          correction: comment,
        },
      },
    },
  });
  await author.recordLessonRubrics(run.id, [
    entry(audit.lessons[0], evidence),
    entry(audit.lessons[1], { ...evidence, blockId: "read", nextBlockId: undefined }),
  ]);
  await author.finishAuditRun(run.id);
  await author.updateLesson(audit.lessons[1].id, { title: "Read the row estimate" });
  if (deterministic) {
    await db.$client.query(
      "update audit_runs set created_at='2026-12-01 10:00Z', finished_at='2026-12-01 10:12Z' where id=$1",
      [run.id],
    );
    // The table shows only the tail, redemption date and revocation date.
    for (const [i, code] of codes.entries()) {
      await db.$client.query(
        "update invite_codes set code_tail=$2, created_at=$3, redeemed_at=case when redeemed_at is not null then $3::timestamptz end, revoked_at=case when revoked_at is not null then $3::timestamptz end where id=$1",
        [
          code.id,
          ["7ab1", "3ca8", "a7e4", "197e", "c4f1", "231a"][i],
          new Date(Date.UTC(2026, 11, 1, 10, i)),
        ],
      );
    }
  }
  await signIn("analytics-author");
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    assert.ok(
      await page
        .locator(".s-table")
        .evaluateAll((tables) => tables.every((table) => table.scrollWidth <= table.clientWidth)),
      name + " clips table columns",
    );
    await page.screenshot({
      path: join(directory, name + ".png"),
      fullPage: true,
      animations: "disabled",
      // Keep mobile navigation at the document edge in a full-page capture.
      style: ".s-root .s-shell .s-shell__tabs { position: static; }",
    });
  }
  for (const locale of ["en", "ru"]) {
    const base = (locale === "ru" ? "/ru" : "") + "/tracks/" + track.slug;
    const messages = locale === "ru" ? ru : en;
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      for (const theme of ["light", "dark"]) {
        await page.context().addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
        for (const section of ["track", "audit", "codes"]) {
          await visit(base + (section === "track" ? "" : "/" + section));
          const nav = page.getByRole("navigation", { name: messages.trackPages.label });
          await nav
            .getByRole("link", { name: messages.trackPages[section], exact: true })
            .and(page.locator('[aria-current="page"]'))
            .waitFor();
          if (section === "track") {
            const summary = page.locator(".s-track-summary summary");
            await summary.click();
            const card = page.getByRole("link", { name: messages.audit.title, exact: true });
            await card.getByText("1 / 4").waitFor();
            for (const label of [
              messages.audit.redBlocks,
              messages.audit.yellowBlocks,
              messages.audit.uncheckedBlocks,
            ]) {
              assert.equal(
                await card
                  .getByText(label, { exact: true })
                  .locator("..")
                  .locator("dd")
                  .innerText(),
                "1",
              );
            }
            await card.getByText(messages.audit.inviteNotReady).waitFor();
            await summary.click();
            await page.evaluate(() => scrollTo(0, 0));
          }
          if (section === "audit") {
            await page.getByText(messages.audit.editorial, { exact: true }).waitFor();
            const rubric = page.locator("#audit-" + lessonId);
            await rubric.getByText(messages.audit.current, { exact: true }).waitFor();
            for (const [axis, score] of Object.entries({
              accuracy: 4,
              clarity: 3,
              practice: 4,
              pacing: 4,
              style: 5,
            })) {
              await rubric
                .getByText(messages.audit.axes[axis] + " " + score + "/5", { exact: true })
                .waitFor();
            }
            await rubric.getByText("cost → cost-factors").waitFor();
            for (const text of [comment, evidence.distinction, evidence.changedCase])
              assert.ok((await rubric.innerText()).includes(text));
            assert.equal(await page.getByText(comment, { exact: false }).count(), 1);
            await page.getByText(messages.audit.gradeHelp, { exact: true }).waitFor();
            const why = rubric.getByText(messages.audit.rationale, { exact: true });
            await why.click();
            for (const finding of Object.values(entry(audit.lessons[0], evidence).rubric.findings))
              assert.ok((await rubric.innerText()).includes(finding.comment));
            assert.ok(await rubric.evaluate((el) => el.scrollWidth <= el.clientWidth));
            await why.click();
            await page.getByText(messages.audit.stale, { exact: true }).waitFor();
            await page.getByText(messages.audit.missing, { exact: true }).waitFor();
            assert.ok(await rubric.evaluate((el) => el.scrollWidth <= el.clientWidth));
            const termRow = page
              .getByRole("row")
              .filter({ hasText: messages.audit.term.replace("{term}", "Cost") });
            await termRow.getByText(messages.audit.level.red, { exact: true }).waitFor();
            await termRow.getByText(correction, { exact: false }).waitFor();
            for (const label of [
              messages.audit.trackText,
              messages.audit.trackFlow,
              messages.audit.topicSummary.replace("{title}", "Scan cost"),
              messages.audit.topicFlow.replace("{title}", "Scan cost"),
              messages.audit.lessonSummary,
            ]) {
              await page
                .getByRole("row")
                .filter({ hasText: label })
                .getByText(messages.audit.level.unchecked, { exact: true })
                .waitFor();
            }
          }
          if (section === "codes" && width === 390) {
            const batch = page.getByRole("region", { name: "Query plan workshop" });
            await batch
              .getByRole("columnheader", { name: messages.invite.redeemer })
              .waitFor({ state: "hidden" });
            assert.ok(
              await batch.evaluate((el) => el.scrollWidth <= el.clientWidth),
              "Code status and revoke actions fit on mobile",
            );
          }
          await capture(`owner-${section}-${locale}-${width}-${theme}`);
        }
      }
    }
    await page.context().addCookies([{ name: "startodel-theme", value: "light", url: origin }]);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await visit(base + "/analytics");
    const table = page.locator(".s-learner-table");
    assert.equal(await table.locator("tbody tr").count(), 4);
    await page.getByRole("cell", { name: "33%", exact: true }).waitFor();
    await page.getByRole("cell", { name: "1 / 1 (100%)", exact: true }).waitFor();
    await capture("analytics-reask-overview-" + locale + "-1440");
    await capture("analytics-signals-overview-" + locale + "-1440");
    await capture("overview-" + locale + "-1440");
    await table.getByRole("link", { name: "@" + detailed.handle, exact: true }).click();
    await page.getByRole("table").filter({ hasText: "Relative work" }).waitFor();
    assert.equal(await page.getByRole("table").filter({ hasText: "Relative work" }).count(), 1);
    assert.equal(new URL(page.url()).searchParams.get("learner"), detailed.id);
    assert.equal(new URL(page.url()).pathname, base + "/analytics");
    const recovered = page
      .getByRole("row")
      .filter({ has: page.getByRole("cell", { name: messages.analytics.practice, exact: true }) })
      .filter({ has: page.getByRole("cell", { name: "Elapsed milliseconds", exact: true }) });
    await recovered.getByRole("cell", { name: messages.quiz.wrong, exact: true }).waitFor();
    await recovered.getByRole("cell", { name: messages.quiz.right, exact: true }).waitFor();
    await capture("analytics-signals-learner-" + locale + "-1440");
    await capture("learner-" + locale + "-1440");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().addCookies([{ name: "startodel-theme", value: "dark", url: origin }]);
    await visit(base + "/analytics?learner=" + detailed.id);
    await capture("learner-" + locale + "-390-dark");
    await page.getByRole("link", { name: messages.analytics.cohort, exact: true }).click();
    await table.waitFor();
    await capture("overview-" + locale + "-390-dark");
  }
}
