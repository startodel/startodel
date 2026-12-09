import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import ru from "../i18n/locales/ru.json" with { type: "json" };
import en from "../i18n/locales/en.json" with { type: "json" };

export async function checkStory({ browser, origin, directory }) {
  await mkdir(directory, { recursive: true });
  for (const [lang, width, theme] of [
    ["ru", 1440, "light"],
    ["ru", 1440, "dark"],
    ["ru", 390, "light"],
    ["ru", 390, "dark"],
    ["en", 1440, "light"],
  ]) {
    const prefix = lang === "ru" ? "/ru" : "";
    const copy = lang === "ru" ? ru : en;
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
      reducedMotion: "reduce",
      deviceScaleFactor: 1,
    });
    try {
      await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const response = await page.goto(origin + prefix + "/story");
      assert.equal(response.status(), 200);
      await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator("main h1").count(), 1);
      assert.equal(await page.getByText(copy.home.hero.entry, { exact: true }).count(), 0);
      const clipped = await page
        .locator("#home .s-part__title")
        .evaluateAll((titles) =>
          titles.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent),
        );
      assert.deepEqual(clipped, [], "Every Topic title fits on the hero board");
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.deepEqual(
        await page.locator(".s-chapter").evaluateAll((els) => els.map((el) => el.id)),
        ["problem", "solution", "steps", "advantages", "authors", "build", "start"],
      );
      assert.equal(await page.locator("#steps .s-exhibit").count(), 4);
      const authorExhibits = page.locator("#authors .s-exhibit");
      assert.equal(await authorExhibits.count(), 4);
      const report = authorExhibits.last();
      for (const text of [
        "05.4",
        copy.story.authors.sample,
        copy.story.authors.ownerQuestion,
        copy.story.authors.ownerAnswer,
      ]) {
        assert.ok(await report.getByText(text, { exact: true }).isVisible(), text);
      }
      assert.equal(
        await page.locator("#start .s-button--primary").getAttribute("href"),
        prefix + "/signin",
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const overflow = await page
        .locator(".s-exhibit__body, .s-exhibit__stage, .s-exhibit .s-table")
        .evaluateAll((els) =>
          els
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.closest("article").textContent.slice(0, 100)),
        );
      assert.deepEqual(overflow, []);
      await page.screenshot({
        path: join(directory, `${lang}-${theme}-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });

      const quiz = page.locator("#lesson");
      await quiz.getByRole("radio").nth(1).check();
      await quiz.getByRole("button", { name: copy.quiz.submitSure }).click();
      await page
        .locator("#review")
        .getByRole("status")
        .getByText(copy.home.mastery.raised)
        .waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}
