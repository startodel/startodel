import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import ru from "../i18n/locales/ru.json" with { type: "json" };
import en from "../i18n/locales/en.json" with { type: "json" };

export async function checkStory({ browser, origin, directory }) {
  await mkdir(directory, { recursive: true });
  const crops = join(directory, "..", "story-exhibits");
  await mkdir(crops, { recursive: true });
  const chapters = [];
  for (const [lang, width, theme] of [
    ["ru", 1440, "light"],
    ["ru", 1440, "dark"],
    ["ru", 390, "light"],
    ["ru", 390, "dark"],
    ["en", 1440, "light"],
    ["en", 1440, "dark"],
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
      assert.equal(
        await page.locator("#overview .s-chapter__lead").textContent(),
        copy.story.overview.lead,
      );
      assert.equal(await page.locator("#overview aside").getByRole("listitem").count(), 3);
      assert.ok(
        await page.locator("#next").getByText(copy.story.next.risk, { exact: true }).isVisible(),
      );
      assert.ok(
        await page
          .locator("#results")
          .getByText(copy.story.results.summary, { exact: true })
          .isVisible(),
      );
      assert.deepEqual(
        await page
          .locator("#problem h3, #ownership h2, #connect-agent h3, #stacks h3")
          .allTextContents(),
        [
          copy.story.problem.developer,
          copy.story.problem.team,
          copy.story.ownership.title,
          copy.agent.connect,
          copy.story.stacks.title,
        ],
      );
      assert.equal(await page.locator(".s-home-hero").count(), 0);
      assert.equal(await page.getByText(copy.home.hero.entry, { exact: true }).count(), 0);
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.deepEqual(
        await page.locator(".s-chapter[id]").evaluateAll((els) => els.map((el) => el.id)),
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
      const exhibits = [
        ["connect-agent", "02.1", copy.agent.connect, false],
        ["stacks", "02.2", copy.story.stacks.title, true],
        ["audit-review", "03.1", copy.story.fieldReview.title, false],
        ["review", "04.1", copy.story.repetition.title, true],
        ["invite-gate", "04.2", copy.story.gate.title, true],
      ];
      for (const [id, tag, title, sample] of exhibits) {
        const exhibit = page.locator(`article#${id}`);
        assert.equal(await exhibit.locator(".s-exhibit__tag").textContent(), tag);
        assert.ok(
          await exhibit.getByRole("heading", { name: title, exact: true, level: 3 }).isVisible(),
          title,
        );
        assert.deepEqual(
          await exhibit.locator(".s-exhibit__label").allTextContents(),
          sample ? [copy.story.sample] : [],
        );
      }
      const connect = page.locator("#connect-agent");
      assert.equal(await connect.getByRole("listitem").count(), 3);
      assert.ok(await connect.getByText(copy.story.connect.prompt, { exact: true }).isVisible());
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      assert.equal(
        await connect.locator(".s-copy__value").innerText(),
        new URL("/mcp", canonical).href,
      );
      assert.equal(await page.locator("#stacks h4").count(), 6);
      const review = page.locator("#ownership #audit-review");
      for (const paragraph of [copy.story.fieldReview.problem, copy.story.fieldReview.rename]) {
        assert.ok(await review.getByText(paragraph, { exact: true }).isVisible());
      }
      const technical = review.getByRole("button", {
        name: copy.story.fieldReview.details,
        exact: true,
      });
      const diff = review.getByRole("group");
      const reason = review.getByText(copy.story.fieldReview.reason, { exact: true });
      assert.equal(await technical.getAttribute("aria-expanded"), "false");
      assert.ok(await diff.isHidden());
      assert.ok(await reason.isHidden());
      assert.equal(
        await review.getByRole("link", { name: /PR #289/ }).getAttribute("href"),
        "https://github.com/startodel/startodel/pull/289",
      );
      assert.equal(
        await review.getByRole("link", { name: "ADR 0049" }).getAttribute("href"),
        "https://github.com/startodel/startodel/blob/main/docs/adr/0049-subject-audits.md",
      );
      assert.equal(await page.locator("#product #review .s-ladder li").count(), 5);
      assert.equal(await page.locator("#product #review .s-rack li").count(), 5);
      assert.ok(
        await page
          .locator("#review")
          .getByText(copy.story.repetition.text, { exact: true })
          .isVisible(),
      );
      const gate = page.locator("#product #invite-gate");
      assert.equal(await gate.getByRole("status").innerText(), copy.audit.inviteNotReady);
      assert.ok(await gate.getByText(copy.story.gate.text, { exact: true }).isVisible());
      assert.equal(await gate.getByRole("heading", { name: copy.audit.history }).count(), 0);
      assert.equal(await gate.getByRole("table", { name: copy.audit.history }).count(), 0);
      assert.ok(
        await gate.getByRole("heading", { name: copy.story.gate.lesson, level: 4 }).isVisible(),
      );
      assert.ok(
        await gate.getByText(copy.story.gate.comment, { exact: false }).first().isVisible(),
      );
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
      assert.deepEqual(await page.locator("#ownership dd").allTextContents(), ["187", "49", "838"]);
      assert.deepEqual(await page.locator("#results dd").allTextContents(), ["17", "6", "5"]);
      assert.equal(
        await page.getByRole("link", { name: copy.story.ownership.design }).getAttribute("href"),
        prefix + "/design",
      );
      await page.screenshot({
        path: join(directory, `${lang}-${theme}-${width}.png`),
        fullPage: true,
        animations: "disabled",
      });
      if (lang === "ru" && theme === "light" && width === 1440) {
        for (const [id] of exhibits) {
          const exhibit = page.locator("#" + id);
          await exhibit.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await exhibit.screenshot({ path: join(crops, id + ".png"), animations: "disabled" });
        }
      }

      await technical.click();
      await diff.waitFor({ state: "visible" });
      assert.ok(await reason.isVisible());
      await technical.press("Enter");
      await diff.waitFor({ state: "hidden" });
      await technical.press("Space");
      await diff.waitFor({ state: "visible" });
      assert.equal(await technical.getAttribute("aria-expanded"), "true");
      assert.ok(await reason.isVisible());
      const toggle = page.getByRole("button", { name: copy.story.results.details });
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      await toggle.focus();
      await page.keyboard.press("Enter");
      const note = page.getByText(copy.story.results.funnel, { exact: true });
      await note.waitFor({ state: "visible" });
      assert.equal(await toggle.getAttribute("aria-expanded"), "true");
      const storyText = await page.locator("main").innerText();
      assert.doesNotMatch(storyText, /Node\.js|[–—]/i);
      if (lang === "ru") {
        assert.doesNotMatch(
          storyText,
          /(?<!\p{L})(?:мы|нас|наш(?:а|е|и|его|ему|ем|ей|у|им|их|ими)?)(?!\p{L})/iu,
        );
      }
      if (theme === "light" && width === 1440) {
        // Export what sighted readers see, including both open disclosures.
        const style = await page.addStyleTag({ content: "main .s-sr { display: none; }" });
        chapters.push(
          prefix + "/story\n\n" + (await page.locator(".s-chapter").allInnerTexts()).join("\n\n"),
        );
        await style.evaluate((el) => el.remove());
      }
      for (const testWidth of width === 1440 ? [320, 375, 390, 430, 768, 1440] : [width]) {
        await page.setViewportSize({ width: testWidth, height: width === 390 ? 844 : 900 });
        // The audit table switches columns in a ResizeObserver.
        await page.evaluate(
          () =>
            new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
        );
        const container = page.locator("html");
        assert.equal(
          await container.evaluate((el) => el.scrollWidth),
          testWidth,
          lang + " " + theme + " at " + testWidth,
        );
        assert.ok(
          await page
            .locator(".s-chapter__index")
            .evaluateAll((numbers) =>
              numbers.every(
                (el) => el.clientHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
              ),
            ),
          "Split chapter number at " + testWidth,
        );
        const clipped = await page
          .locator(
            "main .s-stat, main .s-card__body, main .s-exhibit__body, .s-exhibit .s-table, .s-exhibit .s-diff__pre, .s-exhibit .s-rack__box",
          )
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
  await writeFile(join(directory, "..", "story-copy.txt"), chapters.join("\n\n") + "\n");
}
