import assert from "node:assert/strict";
import { join } from "node:path";
import { tracks } from "@startodel/db/schema";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { checkCascade } from "./cascade.mjs";

async function sampleTrack(db, owner, userId, language, { board, lesson, quiz }) {
  // Start with a synthetic Public Track in the screenshot database.
  const [track] = await db
    .insert(tracks)
    .values({
      userId,
      title: board.title,
      slug: `streams-${language}-${userId}`,
      language,
      availableLanguages: [language],
      visibility: "public",
    })
    .returning();
  const topic = await owner.upsertTopic({
    slug: "backpressure-" + language,
    title: board.pressure,
    language,
  });
  await owner.attachTopics(track.id, [topic.slug]);
  await owner.createLesson({
    topicId: topic.id,
    title: lesson.sample,
    language,
    blocks: [
      { type: "theory", markdown: lesson.caption },
      {
        type: "quiz",
        questions: [
          {
            prompt: quiz.prompt,
            options: [{ text: quiz.again }, { text: quiz.wait }, { text: quiz.close }],
            correctIndex: 1,
            explanation: quiz.feedback,
          },
        ],
      },
    ],
  });
  return track.slug;
}

export async function checkEasyStart({
  browser,
  context,
  origin,
  db,
  owner,
  userId,
  signIn,
  directory,
  cascade,
}) {
  for (const [language, messages, logins] of [
    ["en", en, ["reader", "sidebar"]],
    ["ru", ru, ["practice", "guide"]],
  ]) {
    const prefix = language === "ru" ? "/ru" : "";
    const slug = await sampleTrack(db, owner, userId, language, messages.home);
    for (const [index, width] of [390, 1280].entries()) {
      await signIn(logins[index]);
      const device = await browser.newContext({
        storageState: await context.storageState(),
        viewport: { width, height: width === 390 ? 844 : 900 },
        deviceScaleFactor: width === 390 ? 2 : 1,
        reducedMotion: "reduce",
      });
      try {
        await device.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
        );
        const page = await device.newPage();
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        async function visit(path) {
          await page.goto(origin + prefix + path);
          await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
        }
        async function measure() {
          await page.evaluate(() => document.fonts.ready);
          assert.equal(
            await page.evaluate(() => document.documentElement.scrollWidth),
            width,
            page.url(),
          );
        }
        async function capture(name) {
          if (cascade && width === 390 && language === "en") await checkCascade(page);
          for (const theme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme: theme });
            await measure();
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
            await page.screenshot({
              path: join(directory, [name, language, width, theme].join("-") + ".png"),
              fullPage: true,
              animations: "disabled",
            });
          }
        }
        // A non-Track destination still offers the full questionnaire.
        await visit("/onboarding?returnTo=%2Fsettings");
        await page.getByRole("heading", { name: messages.onboarding.goal, exact: true }).waitFor();
        await measure();
        async function accept() {
          await page.getByRole("checkbox", { name: new RegExp(messages.legal.terms, "i") }).check();
          await page
            .getByRole("checkbox", { name: new RegExp(messages.legal.privacy, "i") })
            .check();
        }
        await accept();
        await page.getByRole("button", { name: messages.onboarding.forward, exact: true }).click();
        for (const label of [
          messages.onboarding.needGoal,
          messages.onboarding.needStack,
          messages.onboarding.needGrade,
        ])
          await page.getByRole("link", { name: label }).waitFor();

        await visit("/t/" + slug + "?start=1");
        await page
          .getByRole("heading", { name: messages.public.startTrack, exact: true })
          .waitFor();
        await capture("start");
        const optional = page.getByRole("button", { name: messages.onboarding.optionalQuestions });
        await optional.press("Enter");
        await capture("start-expanded");
        if (width === 1280)
          await page.getByText(messages.skill.typescript, { exact: true }).click();
        await optional.press("Enter");
        await accept();
        await page.getByRole("button", { name: messages.public.startTrack, exact: true }).click();
        await page.waitForURL((url) => url.pathname.startsWith(prefix + "/lessons/"));
        await page
          .getByRole("heading", { name: messages.home.lesson.sample, exact: true })
          .waitFor();
        assert.equal(new URL(page.url()).searchParams.get("track"), slug);
        const account = await (await device.request.get(origin + "/api/me")).json();
        assert.deepEqual(account.profile.stack, width === 1280 ? [messages.skill.typescript] : []);
        assert.deepEqual(account.profile.goals, []);
        assert.equal(account.profile.experience, null);
        await capture("first-lesson");

        await visit("/dashboard");
        await page.getByText(messages.dashboard.agentOffer, { exact: true }).waitFor();
        await capture("dashboard");
        await page.getByRole("link", { name: messages.dashboard.connect, exact: true }).click();
        await page.getByRole("heading", { name: messages.agent.connect, exact: true }).waitFor();
        await measure();
        await visit("/settings");
        await page.getByRole("link", { name: messages.settings.edit, exact: true }).click();
        await page.getByRole("button", { name: messages.onboarding.save, exact: true }).waitFor();
        await capture("settings-questionnaire");
        assert.deepEqual(errors, []);
      } finally {
        await device.close();
      }
    }
  }
}
