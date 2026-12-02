import assert from "node:assert/strict";
import { forUser } from "@startodel/db";
import { tracks } from "@startodel/db/schema";

export async function checkLessonFlags({
  page,
  context,
  visit,
  request,
  origin,
  directory,
  db,
  me,
  owner,
  signIn,
}) {
  await owner.updateProfile({ onboardedAt: new Date() });
  const [track] = await db
    .insert(tracks)
    .values({
      userId: me.user.id,
      title: "Reading query plans",
      slug: "query-plans-" + crypto.randomUUID(),
      language: "en",
      availableLanguages: ["en"],
      public: true,
    })
    .returning();
  const topic = await owner.upsertTopic({ slug: "estimates", title: "Planner estimates" });
  await owner.attachTopics(track.id, [topic.slug]);
  const lesson = await owner.createLesson({
    topicId: topic.id,
    title: "Where does the cost come from?",
    blocks: [
      {
        type: "theory",
        id: "cost",
        markdown:
          "A query plan estimates the work each step will do. PostgreSQL uses these estimates to compare ways of reading the same rows.",
      },
      {
        type: "callout",
        variant: "tip",
        id: "units",
        markdown:
          "Cost is measured in planner units. Compare the estimates for two plans on the same database.",
      },
    ],
  });
  const publicPath = "/t/" + track.slug + "/lessons/" + lesson.id;
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: directory + "/" + name + ".png", animations: "disabled" });
  };
  await context.clearCookies();
  await visit(publicPath);
  assert.equal(await page.locator(".s-comments-trigger").count(), 0);
  await signIn("flag-reader");
  const { user } = await (await request.get(origin + "/api/me")).json();
  const learner = forUser(db, user.id);
  await learner.updateProfile({ onboardedAt: new Date() });
  await visit(publicPath);
  await page
    .locator(".lesson__end")
    .getByRole("button", { name: "Flag Lesson", exact: true })
    .waitFor();
  await page.locator(".lesson__end").getByRole("link", { name: "Report", exact: true }).waitFor();
  const control = page.locator("#lesson-block-cost .s-comments-trigger");
  await control.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("textbox").fill("Which part of the estimate includes reading from disk?");
  await shot("public-lesson-desktop");
  await page.getByRole("button", { name: "Send flag", exact: true }).click();
  await control.getByText("You flagged this").waitFor();
  const copy = await learner.forkTrack(me.handle, track.slug);
  const forkTopic = await learner.getTopicBySlug(topic.slug);
  const [copiedLesson] = await learner.listLessonSummaries(forkTopic.id);
  await page.setViewportSize({ width: 390, height: 844 });
  await visit("/lessons/" + copiedLesson.id + "?track=" + copy.slug);
  await page
    .locator(".lesson__end")
    .getByRole("button", { name: "Flag Lesson", exact: true })
    .click();
  const harder = page.getByRole("radio", { name: "Too hard" });
  await harder.press("Space");
  assert.ok(await harder.isChecked());
  await page.getByRole("textbox").fill("Could we work through a small example first?");
  await shot("fork-lesson-390");
  await page.getByRole("button", { name: "Send flag", exact: true }).click();
  await page.getByText("You flagged this", { exact: true }).waitFor();
  await signIn("bob");
  await page.setViewportSize({ width: 1280, height: 900 });
  await visit("/flags");
  const row = page.locator(".s-inbox__row").filter({ hasText: "Which part of the estimate" });
  await row.getByRole("button", { name: "Mark resolved" }).click();
  await row.waitFor({ state: "detached" });
  await page
    .getByRole("radio", { name: "All", exact: true })
    .or(page.getByRole("button", { name: "All", exact: true }))
    .first()
    .click();
  await row.getByRole("button", { name: "Reopen" }).waitFor();
  await shot("author-inbox");
  await page.locator('a[href*="#lesson-block-cost"]').click();
  await page.waitForURL(
    (url) => url.hash === "#lesson-block-cost" && url.pathname === "/lessons/" + lesson.id,
  );
}
