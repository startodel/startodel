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
  visibility: "public",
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
          const heading = copy.home.hero.agent + " " + copy.home.hero.learner;
          assert.ok(await hero.getByRole("heading", { level: 1, name: heading }).isVisible());
          assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
          // The pitch and both actions fit the first screen. The star comes first.
          const actions = hero.locator(".s-button");
          assert.deepEqual(
            await actions.evaluateAll((els) => els.map((el) => el.getAttribute("href"))),
            ["https://github.com/startodel/startodel", prefix + "/signin"],
          );
          const star = actions.first().locator("svg.s-icon");
          assert.equal(await star.getAttribute("aria-hidden"), "true");
          assert.ok(
            await star.evaluate((svg) => {
              const box = svg.getBBox();
              return (
                svg.clientWidth === 16 &&
                svg.clientHeight === 16 &&
                box.width >= 13 &&
                box.height >= 13 &&
                box.x >= 0 &&
                box.y >= 0 &&
                box.x + box.width <= 16 &&
                box.y + box.height <= 16
              );
            }),
            "The star fills the button icon without clipping",
          );
          for (const target of [
            hero.getByText(copy.home.hero.entry),
            hero.getByRole("link", { name: copy.home.github.star }),
            hero.getByRole("link", { name: copy.home.hero.start }),
          ]) {
            const rect = await target.boundingBox();
            assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= page.viewportSize().height);
          }
          // The story: seven numbered chapters in one frame.
          const chapters = page.locator(".landing .s-chapter");
          assert.deepEqual(await chapters.evaluateAll((els) => els.map((el) => el.id)), [
            "public",
            "problem",
            "solution",
            "track",
            "paths",
            "open",
            "start",
          ]);
          assert.deepEqual(
            await page
              .locator(".s-chapter__index")
              .evaluateAll((els) => els.map((el) => el.textContent)),
            ["01", "02", "03", "04", "05", "06", "07"],
          );
          assert.equal(await chapters.locator("h2").count(), 7);
          // Chapters below the fold draw their trace in once, unless motion is reduced.
          const waiting = () => page.locator(".s-chapter.is-waiting").count();
          assert.equal((await waiting()) > 0, theme === "light");
          assert.equal(await page.locator("#problem li").count(), 4);
          assert.equal(await page.locator("#solution li").count(), 4);
          assert.deepEqual(
            await page.locator("#track .s-exhibit").evaluateAll((els) => els.map((el) => el.id)),
            ["graph", "lesson", "practice", "mastery", "reviews"],
          );
          assert.equal(await page.locator("#mastery li").count(), 5);
          assert.equal(await page.locator("#reviews li").count(), 5);
          assert.equal(await page.locator("#paths .s-step").count(), 6);
          assert.equal(await page.locator("#open li").count(), 4);
          assert.equal(
            await page.getByRole("link", { name: copy.next.openTrack }).getAttribute("href"),
            prefix + "/t/" + slug,
          );
          assert.equal(
            await page.locator(".s-site").getByLabel(copy.ui.theme, { exact: true }).count(),
            0,
          );
          assert.equal(
            await page.locator("footer").getByLabel(copy.ui.theme, { exact: true }).count(),
            1,
          );
          assert.equal(
            await page
              .getByRole("link", { name: firstLesson.title, exact: true })
              .getAttribute("href"),
            prefix + "/t/" + slug + "/lessons/" + lessonId,
          );
          const clipped = await page
            .locator("#home .s-part__title, #graph .s-part__title")
            .evaluateAll((els) =>
              els.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent),
            );
          assert.deepEqual(clipped, [], "Every example Topic title fits its part");
          const selected = await hero.locator('.s-part[aria-pressed="true"]').boundingBox();
          const canvas = await hero.locator(".s-map__view").boundingBox();
          assert.ok(
            selected.x >= canvas.x - 1 &&
              selected.x + selected.width <= canvas.x + canvas.width + 1,
            "The Topic shown in the inspector is in view",
          );
          const example = hero.locator(".s-part").first();
          await example.click();
          assert.equal(await example.getAttribute("aria-pressed"), "true");
          assert.ok(
            await hero.locator("aside").getByText(copy.home.board.buffersSummary).isVisible(),
          );
          await hero.locator(".s-part").nth(1).click();
          assert.equal(await hero.locator(".s-route__port").count(), 3);
          assert.equal(await page.locator("#public .s-home-ready__topics li").count(), 3);
          const route = page.locator("#public details");
          await route.locator("summary").click();
          assert.ok(await route.locator(".s-map").isVisible());
          assert.equal(await route.locator(".s-trace").count(), sample.edges.length);
          assert.ok(
            await page.locator(".s-map .s-route").evaluateAll((routes) =>
              routes.every((route) => {
                const cards = [...route.closest(".s-map__plane").querySelectorAll(".s-part")].map(
                  (card) => card.getBoundingClientRect(),
                );
                const path = route.querySelector(".s-trace");
                const anchor = (distance) =>
                  path.getPointAtLength(distance).matrixTransform(path.getScreenCTM());
                const touches = (point, side) =>
                  cards.some(
                    (card) =>
                      Math.abs(card[side] - point.x) < 0.5 &&
                      card.top < point.y &&
                      point.y < card.bottom,
                  );
                const tip = anchor(path.getTotalLength());
                const arrow = route.querySelector(".s-route__arrow").getBoundingClientRect();
                return (
                  touches(anchor(0), "right") &&
                  touches(tip, "left") &&
                  Math.abs(arrow.right - tip.x) < 0.5 &&
                  Math.abs(arrow.top + arrow.height / 2 - tip.y) < 0.5
                );
              }),
            ),
            "Every scaled trace and arrowhead touches its Topic cards",
          );
          await route.locator("summary").click();
          const diagram = page.locator("#lesson .s-diagram");
          await diagram.scrollIntoViewIfNeeded();
          await diagram.locator("img").waitFor();
          await diagram.locator("img").evaluate((image) => image.decode());
          const widths = await page
            .locator("#lesson .s-block__body")
            .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
          assert.equal(widths.length, 3);
          assert.ok(Math.max(...widths) - Math.min(...widths) < 1);
          // Walk the page once so every chapter has entered the view.
          await page.evaluate(async () => {
            for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
              window.scrollTo({ top: y, behavior: "instant" });
              await new Promise((done) => setTimeout(done, 60));
            }
          });
          assert.equal(await waiting(), 0);
          const overflow = await page
            .locator(".landing section, .landing .s-exhibit__stage")
            .evaluateAll((els) =>
              els
                .filter(
                  (el) =>
                    el.getBoundingClientRect().right > innerWidth + 0.5 ||
                    el.scrollWidth > el.clientWidth + 1,
                )
                .map((el) => el.id || el.className),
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
          // Reading already opened Pipelines and enrolled Backpressure. The Lesson Quiz raises Mastery.
          const live = () => page.locator("#track .s-exhibit.is-live").count();
          const quiz = page.locator("#practice");
          await quiz.getByRole("radio").first().check();
          await quiz.getByRole("button", { name: copy.quiz.submitSure }).click();
          const note = quiz.locator(".quiz-result__note");
          await note.getByText(copy.quiz.sure, { exact: true }).waitFor();
          await note.getByText(copy.home.quiz.feedback, { exact: true }).waitFor();
          assert.equal(
            await page.locator("#home .s-part.is-blocked, #graph .s-part.is-blocked").count(),
            0,
          );
          assert.equal(await live(), 2);
          await page
            .locator("#reviews")
            .getByRole("status")
            .getByText(copy.home.reviews.due)
            .waitFor();
          await page.locator("#mastery").getByText(copy.home.mastery.beforeQuiz).waitFor();
          await quiz.getByRole("button", { name: copy.quiz.retry }).click();
          await quiz.getByRole("radio").nth(1).check();
          await quiz.getByRole("button", { name: copy.quiz.submitSure }).click();
          await quiz.getByRole("link", { name: copy.home.practice.next }).click();
          assert.equal(
            await page.locator("#home .s-part.is-blocked, #graph .s-part.is-blocked").count(),
            0,
          );
          assert.equal(await live(), 4);
          await page
            .locator("#mastery")
            .getByRole("status")
            .getByText(copy.home.mastery.raised)
            .waitFor();
          assert.equal(
            await page
              .locator('#mastery li[aria-current="true"] .s-mastery[data-level="2"]')
              .count(),
            1,
          );
          await page
            .locator("#reviews")
            .getByRole("status")
            .getByText(copy.home.reviews.due)
            .waitFor();
          assert.equal(await page.locator('#reviews li[aria-current="true"]').count(), 1);
          if (theme === "light" && prefix) {
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
            await page.screenshot({
              path: join(directory, `ru-${theme}-${width}-passed.png`),
              fullPage: true,
              animations: "disabled",
            });
          }
          assert.deepEqual(requests, []);
          // A failed sign-in returns here. The notice takes the width of the hero copy.
          await page.goto(origin + (prefix || "/") + "?error=oauth");
          const notice = await hero.locator(".s-notice").boundingBox();
          const title = await hero.locator("h1").boundingBox();
          assert.ok(notice && title && notice.width >= title.width);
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
