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
      assert.equal(await page.locator("h1").count(), 1);
      assert.ok(await page.locator("#overview h1").isVisible());
      assert.equal(await page.locator(".s-home-hero").count(), 0);
      assert.equal(await page.getByText(copy.home.hero.entry, { exact: true }).count(), 0);
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.deepEqual(
        await page.locator(".s-chapter").evaluateAll((els) => els.map((el) => el.id)),
        ["overview", "problem", "ownership", "product", "results", "next", "contact"],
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
      assert.doesNotMatch(await page.locator("main").innerText(), /Node\.js/i);
      const levels = await page
        .locator("main h1, main h2, main h3, main h4, main h5, main h6")
        .evaluateAll((els) => els.map((el) => Number(el.tagName[1])));
      assert.equal(levels[0], 1);
      assert.ok(
        levels.every((level, i) => i === 0 || level <= levels[i - 1] + 1),
        "Headings never skip a level: " + levels.join(""),
      );
      const discuss = page.getByRole("link", { name: copy.story.overview.discuss });
      assert.equal(await discuss.getAttribute("href"), "https://t.me/hmbanan666");
      assert.ok((await discuss.getAttribute("rel")).split(" ").includes("noopener"));
      assert.equal(
        await page
          .locator("footer")
          .getByRole("link", { name: copy.legal.contact, exact: true })
          .getAttribute("href"),
        "mailto:abuse@startodel.com",
      );
      const explore = page.getByRole("link", { name: copy.story.overview.explore, exact: true });
      const target = new URL(await explore.getAttribute("href"), page.url());
      assert.equal(target.pathname, prefix + "/story");
      assert.equal(target.hash, "#ownership");
      assert.ok(await page.locator(target.hash).isVisible());
      assert.equal(await page.locator("#product a").getAttribute("href"), prefix || "/");
      assert.deepEqual(
        await page.locator("#contact a").evaluateAll((links) => links.map((link) => link.href)),
        ["https://t.me/hmbanan666", "https://kosarev.space/", "https://github.com/hmbanan666"],
      );
      assert.deepEqual(await page.locator("#results dd").allTextContents(), ["16", "6", "5"]);
      assert.equal(
        await page.getByRole("link", { name: copy.story.ownership.design }).getAttribute("href"),
        prefix + "/design",
      );
      await page.screenshot({
        path: join(directory, `${lang}-${theme}-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });

      const toggle = page.getByRole("button", { name: copy.story.results.details });
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.focus();
      await page.keyboard.press("Enter");
      const note = page.getByText(copy.story.results.funnel, { exact: true });
      await note.waitFor({ state: "visible" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      for (const testWidth of width === 390 || lang === "en"
        ? [320, 375, 430, 768, width]
        : [width]) {
        await page.setViewportSize({ width: testWidth, height: width === 390 ? 844 : 900 });
        // At 320px the shared site header can extend beyond the story.
        const container = page.locator(testWidth === 320 ? "main" : "html");
        assert.equal(
          await container.evaluate((el) => el.scrollWidth),
          testWidth,
          lang + " " + theme + " at " + testWidth,
        );
        const clipped = await page
          .locator("main .s-stat, main .s-card__body, main .s-exhibit__body")
          .evaluateAll((elements) =>
            elements
              .filter((el) => el.scrollWidth > el.clientWidth + 1)
              .map((el) => el.textContent.trim()),
          );
        assert.deepEqual(clipped, [], "Clipped story content at " + testWidth);
      }
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }
}
