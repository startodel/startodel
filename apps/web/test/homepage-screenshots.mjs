import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import ru from "../i18n/locales/ru.json" with { type: "json" };
import en from "../i18n/locales/en.json" with { type: "json" };

import { sampleFeaturedTrack } from "../app/components/showcase/featured-track.ts";

const { firstLesson, slug, ...sample } = sampleFeaturedTrack;
const lessonId = "00000000-0000-4000-8000-000000000001";
const track = {
  ...sample,
  slug,
  author: { login: "hmbanan666" },
  topics: sample.topics.map((topic, index) => ({
    ...topic,
    lessons: index === 0 ? [{ ...firstLesson, id: lessonId }] : [],
  })),
};

export async function checkHomepage({ browser, origin, directory }) {
  await mkdir(directory, { recursive: true });
  for (const width of [1280, 390]) {
    for (const { prefix, copy } of [
      { prefix: "", copy: en },
      { prefix: "/ru", copy: ru },
    ]) {
      for (const theme of ["light", "dark"]) {
        const context = await browser.newContext({
          viewport: { width, height: width === 390 ? 844 : 720 },
          deviceScaleFactor: width === 390 ? 2 : 1,
          reducedMotion: theme === "dark" ? "reduce" : "no-preference",
        });
        try {
          await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
          const page = await context.newPage();
          const errors = [];
          const offsiteRequests = [];
          page.on("request", (req) => {
            const url = new URL(req.url());
            if (["http:", "https:"].includes(url.protocol) && url.origin !== origin)
              offsiteRequests.push(url.origin);
          });
          page.on("pageerror", (error) => errors.push(error.message));
          // Supply a public catalog response on client navigation. No Track is published for a screenshot.
          await page.route("**/api/public/catalog/tracks/" + slug, (route) =>
            route.fulfill({ json: track }),
          );
          await page.goto(origin + prefix + "/signin");
          await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
          await page
            .locator(`a[href="${prefix || "/"}"]`)
            .first()
            .click();
          await page.waitForURL(origin + (prefix || "/"));
          await page.locator("#public h3").waitFor();
          await page.evaluate(() => document.fonts.ready);
          const hero = page.locator("#home");
          assert.ok(await hero.getByRole("heading", { name: copy.home.hero.heading }).isVisible());
          for (const target of [
            hero.getByText(copy.home.hero.entry),
            hero.getByRole("link", { name: copy.nav.signIn }),
          ]) {
            const rect = await target.boundingBox();
            assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= page.viewportSize().height);
          }
          assert.equal(await page.locator("#how li").count(), 3);
          assert.equal(await page.locator("#how svg").count(), 0);
          assert.equal(await page.locator("#reviews li").count(), 5);
          assert.equal(
            await page.getByRole("link", { name: copy.next.openTrack }).getAttribute("href"),
            prefix + "/t/" + slug,
          );
          assert.equal(await page.locator("#practice dt").count(), 3);
          assert.equal(await page.locator("#faq details").count(), 3);
          assert.equal(
            await page.locator(".s-site").getByLabel(copy.ui.theme, { exact: true }).count(),
            0,
          );
          assert.equal(
            await page.locator("footer").getByLabel(copy.ui.theme, { exact: true }).count(),
            1,
          );
          assert.equal(
            await page.getByRole("link", { name: firstLesson.title }).getAttribute("href"),
            prefix + "/t/" + slug + "/lessons/" + lessonId,
          );
          const clipped = await hero
            .locator(".s-part__title")
            .evaluateAll((els) =>
              els.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent),
            );
          assert.deepEqual(clipped, [], "Every example Topic title fits its part");
          const diagram = page.locator("#lesson .s-diagram");
          await diagram.scrollIntoViewIfNeeded();
          await diagram.locator("img").waitFor();
          await diagram.locator("img").evaluate((image) => image.decode());
          const widths = await page
            .locator("#lesson .s-block__body")
            .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
          assert.equal(widths.length, 3);
          assert.ok(Math.max(...widths) - Math.min(...widths) < 1);
          const overflow = await page
            .locator(".landing section")
            .evaluateAll((els) =>
              els
                .filter(
                  (el) =>
                    el.getBoundingClientRect().right > innerWidth + 0.5 ||
                    el.scrollWidth > el.clientWidth + 1,
                )
                .map((el) => el.id),
            );
          assert.deepEqual(overflow, []);
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
          const name = `${prefix ? "ru" : "en"}-${theme}-${width}.png`;
          await page.screenshot({
            path: join(directory, name),
            fullPage: true,
            animations: "disabled",
          });

          const requests = [];
          page.on("request", (req) => {
            if (new URL(req.url()).pathname.startsWith("/api/")) requests.push(req.url());
          });
          await diagram.getByRole("button", { name: copy.ui.expand }).click();
          await page.getByRole("dialog").locator("img").waitFor();
          await page.keyboard.press("Escape");
          const quiz = page.locator("#lesson form");
          await quiz.getByRole("radio").first().check();
          await quiz.getByRole("button", { name: copy.quiz.submit }).click();
          await quiz.locator(".is-wrong .s-quiz__feedback").waitFor();
          assert.equal(await hero.locator(".is-blocked").count(), 1);
          await quiz.getByRole("button", { name: copy.quiz.retry }).click();
          await quiz.getByRole("radio").nth(1).check();
          await quiz.getByRole("button", { name: copy.quiz.submit }).click();
          await quiz.getByText(copy.home.lesson.nextReview).waitFor();
          assert.equal(await hero.locator(".is-blocked").count(), 0);
          await quiz.getByRole("link", { name: copy.home.lesson.nextReview }).click();
          await page.getByRole("status").getByText(copy.home.reviews.due).waitFor();
          const details = page.locator("#faq details").last();
          await details.locator("summary").focus();
          await page.keyboard.press("Enter");
          assert.ok(await details.locator("p").isVisible());
          assert.deepEqual(requests, []);
          assert.deepEqual(errors, []);
          assert.deepEqual(offsiteRequests, []);
          console.log(name);
        } finally {
          await context.close();
        }
      }
    }
  }
}
