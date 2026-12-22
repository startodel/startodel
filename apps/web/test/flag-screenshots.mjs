import assert from "node:assert/strict";
import { forUser } from "@startodel/db";
import { tracks } from "@startodel/db/schema";
import { checkLessonDivider } from "./lesson-screenshots.mjs";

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
      visibility: "public",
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
  await checkLessonDivider(page);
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
  await checkLessonDivider(page);
  const control = page.locator("#lesson-block-cost .s-comments-trigger");
  await control.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("textbox").fill("Which part of the estimate includes reading from disk?");
  await shot("public-lesson-desktop");
  await page.getByRole("button", { name: "Send flag", exact: true }).click();
  await control.getByText("You flagged this").waitFor();
  await learner.enrollTrack(me.handle, track.slug);
  await page.setViewportSize({ width: 390, height: 844 });
  const workspace = "/lessons/" + lesson.id + "?track=" + track.slug;
  await visit(workspace);
  const end = page.locator(".lesson__end");
  const popover = end.getByRole("button", { name: "Leave feedback for the author", exact: true });
  await popover.waitFor();
  await checkLessonDivider(page);
  const flags = page.locator(".s-comments-trigger");
  assert.equal(await flags.count(), 3);
  assert.ok(
    await flags.evaluateAll((buttons) =>
      buttons.every((button) => button.getBoundingClientRect().height >= 44),
    ),
  );
  await popover.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Error", exact: true }).waitFor();
  await dialog.getByRole("radio", { name: "Outdated", exact: true }).waitFor();
  assert.equal(await dialog.getByRole("radio").count(), 2);
  await page.keyboard.press("Escape");
  const clarity = end.locator(".s-lesson-clarity");
  assert.deepEqual(await clarity.getByRole("button").allTextContents(), ["Unclear", "Too hard"]);
  const unclear = clarity.getByRole("button", { name: "Unclear", exact: true });
  await unclear.click();
  const flag = clarity.getByRole("form", { name: "Unclear" });
  await flag.waitFor();
  await visit(workspace);
  await flag.getByRole("button", { name: "Withdraw" }).click();
  await unclear.waitFor();
  await visit(workspace);
  await unclear.waitFor();
  const harder = end.getByRole("button", { name: "Too hard", exact: true });
  await harder.click();
  const chosen = end.getByRole("form", { name: "Too hard" });
  await chosen.waitFor();
  const publicTarget = { scope: "public", track: track.slug, lessonId: lesson.id };
  const hardFlag = async () =>
    (await learner.ownLessonFlags(publicTarget)).find((f) => f.kind === "too-hard");
  const saved = await hardFlag();
  assert.ok(saved && saved.blockId === null && saved.comment === "");
  const detail = "Could we work through a small example first?";
  await chosen.getByRole("textbox").fill(detail);
  const updated = page.waitForResponse(
    (r) => r.url().includes("/api/lesson-flags/") && r.request().method() === "POST",
  );
  await chosen.getByRole("button", { name: "Save changes" }).click();
  assert.ok((await updated).ok());
  await visit(workspace);
  await chosen.waitFor();
  assert.equal(await chosen.getByRole("textbox").inputValue(), detail);
  assert.deepEqual(await hardFlag(), { ...saved, comment: detail });
  await chosen.scrollIntoViewIfNeeded();
  await shot("workspace-lesson-390");
  await chosen.getByRole("button", { name: "Withdraw" }).click();
  await harder.waitFor();
  assert.equal(await hardFlag(), undefined);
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
  await page.setViewportSize({ width: 320, height: 844 });
  const targets = page.locator(".s-inbox__lesson a, .s-inbox__block a");
  assert.equal(await targets.count(), 2);
  assert.ok(
    await targets.evaluateAll((links) =>
      links.every((link) => link.getBoundingClientRect().height >= 44),
    ),
  );
  await page.locator('a[href*="#lesson-block-cost"]').click();
  await page.waitForURL(
    (url) => url.hash === "#lesson-block-cost" && url.pathname === "/lessons/" + lesson.id,
  );
}
