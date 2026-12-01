import assert from "node:assert/strict";
import { join } from "node:path";
import ru from "../i18n/locales/ru.json" with { type: "json" };
import en from "../i18n/locales/en.json" with { type: "json" };

export async function checkHomepage({ page, context, visit, origin, directory }) {
  for (const [lang, theme, width, fullPage] of [
    ["ru", "light", 1440, true],
    ["en", "light", 1440, true],
    ["ru", "dark", 390, true],
    ["ru", "light", 390, false],
  ]) {
    const path = lang === "ru" ? "/ru" : "/";
    const copy = lang === "ru" ? ru : en;
    await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await visit(path);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator(".landing > section").count(), 13);
    const nav = page.locator(".s-site nav");
    for (const id of ["how", "lesson", "faq"]) {
      const link = nav.locator(`[href="${path}#${id}"]`);
      assert.ok(await link.isVisible(), `Header link to ${id}`);
      await link.click();
      await page.waitForURL((url) => url.hash === "#" + id);
      await page.waitForFunction((id) => {
        const top = document.getElementById(id).getBoundingClientRect().top;
        return (
          top >= document.querySelector(".s-site").getBoundingClientRect().bottom - 1 &&
          top < innerHeight
        );
      }, id);
    }
    const diagram = page.locator("#lesson .s-diagram");
    await diagram.scrollIntoViewIfNeeded();
    await diagram.locator("img").waitFor();
    await diagram.locator("img").evaluate((image) => image.decode());
    await page.locator("#exercises .cm-content").waitFor();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "Homepage fits the viewport",
    );
    const name = `${lang}-${theme}-${width}-${fullPage ? "full" : "fold"}.png`;
    await page.screenshot({ path: join(directory, name), fullPage, animations: "disabled" });

    const apiRequests = [];
    const record = (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/")) apiRequests.push(request.url());
    };
    page.on("request", record);
    const comparison = page.locator("#lesson .s-diff");
    await comparison.getByText(copy.lessonDiff.unified, { exact: true }).click();
    assert.equal(await comparison.locator(".s-diff__pane").count(), 1);
    await comparison.getByText(copy.lessonDiff.split, { exact: true }).click();
    assert.equal(await comparison.locator(".s-diff__pane").count(), 2);
    await diagram.getByRole("button", { name: copy.ui.expand }).click();
    await page.getByRole("dialog").locator("img").waitFor();
    await page.keyboard.press("Escape");
    const quiz = page.locator("#lesson form");
    await quiz.getByRole("radio").first().check();
    await quiz.getByRole("button", { name: copy.quiz.submit }).click();
    await quiz.locator(".is-wrong .s-quiz__feedback").waitFor();
    await quiz.getByRole("button", { name: copy.quiz.retry }).click();
    await quiz.getByRole("radio").nth(1).check();
    await quiz.getByRole("button", { name: copy.quiz.submit }).click();
    await quiz.locator(".is-correct .s-quiz__feedback").waitFor();
    const exercise = page.locator("#exercises");
    await exercise.getByRole("button", { name: new RegExp(copy.lesson.showHint) }).click();
    await exercise.locator(".s-exercise__hint").waitFor();
    await exercise.getByRole("button", { name: copy.lesson.solution }).click();
    await exercise.locator(".s-exercise__solution.is-open").waitFor();
    const details = page.locator("#faq details").last();
    await details.locator("summary").focus();
    await page.keyboard.press("Enter");
    assert.ok(await details.locator("p").isVisible());
    page.off("request", record);
    assert.deepEqual(apiRequests, []);
    console.log(name);
  }
}
