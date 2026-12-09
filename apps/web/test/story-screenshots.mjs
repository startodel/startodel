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
      assert.ok(await page.locator("#overview h1").isVisible());
      assert.equal(await page.locator(".s-home-hero").count(), 0);
      assert.equal(await page.getByText(copy.home.hero.entry, { exact: true }).count(), 0);
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.deepEqual(
        await page.locator(".s-chapter").evaluateAll((els) => els.map((el) => el.id)),
        ["overview", "why-now", "mvp", "who-pays", "signals", "build", "next"],
      );
      assert.deepEqual(await page.locator(".s-chapter__index").allTextContents(), [
        "01",
        "02",
        "03",
        "04",
        "05",
        "06",
        "07",
      ]);
      assert.deepEqual(await page.locator("#mvp .s-exhibit__tag").allTextContents(), [
        "03.1",
        "03.2",
        "03.3",
        "03.4",
        "03.5",
        "03.6",
        "03.7",
      ]);
      assert.equal(await page.getByText(/Node\.js/).count(), 0, "The story sells no single stack");
      assert.equal(await page.locator("#overview .s-exhibit").count(), 1);
      assert.ok(
        await page
          .locator("#overview .s-exhibit__label")
          .getByText(copy.story.authors.sample)
          .isVisible(),
      );
      assert.equal(await page.locator("#stacks .s-fact").count(), 6);
      assert.equal(
        await page.locator("#mvp .s-exhibit__label").count(),
        6,
        "Every exhibit after the real connection URL is labelled as a sample",
      );
      assert.equal(await page.locator("#signals .s-fact").count(), 6);
      assert.ok(
        await page.locator("#signals").getByText(copy.story.signals.reviewsText).isVisible(),
      );
      const levels = await page
        .locator("main h1, main h2, main h3, main h4, main h5, main h6")
        .evaluateAll((els) => els.map((el) => Number(el.tagName[1])));
      assert.equal(levels[0], 1);
      assert.ok(
        levels.every((level, i) => i === 0 || level <= levels[i - 1] + 1),
        "Headings never skip a level: " + levels.join(""),
      );
      const report = page.locator("#mvp .s-exhibit").last();
      for (const text of [
        copy.story.authors.sample,
        copy.story.authors.ownerQuestion,
        copy.story.authors.ownerAnswer,
      ]) {
        assert.ok(await report.getByText(text, { exact: true }).isVisible(), text);
      }
      assert.equal(
        await page.locator("#next .s-button--primary").getAttribute("href"),
        prefix + "/signin",
      );
      assert.ok(await page.locator("#signals").getByText(copy.story.signals.date).isVisible());
      assert.ok(
        await page.locator("#signals").getByText(copy.story.signals.ownerExcluded).isVisible(),
      );
      assert.equal(
        await page
          .locator("#next")
          .getByRole("link", { name: copy.story.build.repo })
          .getAttribute("href"),
        "https://github.com/startodel/startodel",
      );
      assert.deepEqual(
        await page
          .locator("#next .s-card .s-link")
          .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
        ["https://t.me/hmbanan666", "https://kosarev.space", "https://github.com/hmbanan666"],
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

      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}
