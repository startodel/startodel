import assert from "node:assert/strict";
import { prepareLessonBlocks } from "@startodel/core";
import { forUser } from "@startodel/db";
import { lessons } from "@startodel/db/schema";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };

export const socketLesson = {
  title: "Reading a socket",
  blocks: [
    { type: "theory", id: "network", markdown: "Read from a network socket." },
    {
      type: "quiz",
      id: "read",
      questions: [
        {
          prompt: "Which read uses the network?",
          options: [{ text: "File read" }, { text: "TCP socket" }],
          correctIndex: 1,
        },
      ],
    },
  ],
};

export async function capturePublishQuizWording({ db, userId, page, visit, shot, deterministic }) {
  const owner = forUser(db, userId);
  await owner.updateProfile({ onboardedAt: new Date() });
  const track = await owner.createTrack({
    title: "Network reads",
    description: "Follow a network read from the socket to the application.",
    language: "en",
  });
  const topic = await owner.upsertTopic({ slug: "network-sockets", title: "Network sockets" });
  await owner.attachTopics(track.id, [topic.slug]);
  // The dialog includes the Lesson id in its issue text.
  await db.insert(lessons).values({
    title: socketLesson.title,
    blocks: prepareLessonBlocks(socketLesson.blocks),
    id: deterministic ? "019b4a1e-2c88-7324-ae30-c8692f019ecc" : undefined,
    userId,
    topicId: topic.id,
    position: 0,
    language: "en",
  });

  for (const [locale, width] of [
    ["en", 1440],
    ["ru", 1440],
    ["ru", 390],
  ]) {
    const messages = locale === "en" ? en : ru;
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await visit((locale === "en" ? "" : "/ru") + "/tracks/" + track.slug + "?visibility=edit");
    const dialog = page.getByRole("dialog", { name: messages.visibility.title });
    const notice = dialog
      .getByRole("status")
      .filter({ hasText: messages.visibility.wordingWarning });
    await notice.getByText(messages.visibility.wordingWarning, { exact: true }).waitFor();
    await dialog
      .getByRole("status")
      .getByText(messages.ui.loading, { exact: true })
      .waitFor({ state: "hidden" });
    const item = notice.getByRole("listitem");
    assert.equal(await item.count(), 1);
    const option = messages.visibility.termOption.replace("{term}", "TCP").replace("{option}", "2");
    assert.ok((await item.textContent()).includes(option));
    await dialog.getByRole("checkbox").check();
    await page.evaluate(() => document.fonts.ready);
    if (width === 390) {
      const wrapped = await item.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = [...range.getClientRects()];
        const box = el.getBoundingClientRect();
        return (
          lines.length > 1 &&
          lines.every((line) => line.left >= box.left - 1 && line.right <= box.right + 1)
        );
      });
      assert.ok(wrapped, "The warning wraps within the mobile issue list");
      const body = dialog.locator(".s-modal__body");
      assert.ok(await body.evaluate((el) => el.scrollWidth <= el.clientWidth));
      const bodyBox = await body.boundingBox();
      const noticeBox = await notice.boundingBox();
      assert.ok(
        noticeBox.y >= bodyBox.y &&
          noticeBox.y + noticeBox.height <= bodyBox.y + bodyBox.height + 1,
        "The entire wording notice is visible above the dialog footer",
      );

      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await shot(`publish-quiz-wording-warning-${locale}-${width}`, { fullPage: false });
    await dialog.getByText(messages.access.invite, { exact: true }).click();
    await dialog.getByText(messages.audit.requirements).waitFor();
    await shot(`invite-audit-required-${locale}-${width}`, { fullPage: false });
    await dialog.getByRole("button", { name: messages.common.cancel }).click();
    await page.getByRole("link", { name: messages.trackPages.audit, exact: true }).click();
    await page.getByRole("heading", { name: socketLesson.title, exact: true }).waitFor();
  }
}
