import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import ru from "../i18n/locales/ru.json" with { type: "json" };
import en from "../i18n/locales/en.json" with { type: "json" };

async function checkMap(map) {
  const clipped = await map
    .locator(".s-part__title")
    .evaluateAll((els) =>
      els.filter((el) => el.scrollHeight > el.clientHeight + 1).map((el) => el.textContent),
    );
  assert.deepEqual(clipped, [], "Every example Topic title fits its card");
  assert.equal(await map.locator(".s-route").count(), 6);
  assert.ok(
    await map.evaluate((el) => {
      const cards = [...el.querySelectorAll(".s-part")].map((card) => card.getBoundingClientRect());
      const vertical = cards[0].top < cards[2].top - 1;
      const touches = (point, side) =>
        cards.some((card) =>
          vertical
            ? Math.abs(card[side] - point.y) < 1 && card.left < point.x && point.x < card.right
            : Math.abs(card[side] - point.x) < 1 && card.top < point.y && point.y < card.bottom,
        );
      return [...el.querySelectorAll(".s-route")].every((route) => {
        const path = route.querySelector(".s-trace");
        const anchor = (distance) =>
          path.getPointAtLength(distance).matrixTransform(path.getScreenCTM());
        const tip = anchor(path.getTotalLength());
        const arrow = route.querySelector(".s-route__arrow").getBoundingClientRect();
        return (
          touches(anchor(0), vertical ? "bottom" : "right") &&
          touches(tip, vertical ? "top" : "left") &&
          Math.abs(vertical ? arrow.bottom - tip.y : arrow.right - tip.x) < 1
        );
      });
    }),
    "Every trace and arrowhead touches its Topic cards in both orientations",
  );
}

export async function checkHomepage({ browser, origin, directory }) {
  await mkdir(directory, { recursive: true });
  for (const width of [1440, 390]) {
    for (const prefix of ["", "/ru"]) {
      const copy = prefix ? ru : en;
      for (const theme of ["light", "dark"]) {
        const context = await browser.newContext({
          viewport: { width, height: width === 390 ? 844 : 900 },
          reducedMotion: theme === "dark" ? "reduce" : "no-preference",
        });
        try {
          await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
          const page = await context.newPage();
          const errors = [];
          page.on("pageerror", (error) => errors.push(error.message));
          page.on("console", (message) => {
            if (message.type() === "error") errors.push(message.text());
          });
          page.on("request", (req) => {
            const url = new URL(req.url());
            if (["http:", "https:"].includes(url.protocol) && url.origin !== origin)
              errors.push(url.origin);
          });
          const path = origin + (prefix || "/");
          await page.goto(path);
          await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
          await page.evaluate(() => document.fonts.ready);
          const products = page.locator("#home");
          const hero = page.locator("#learning-sample");
          const { home } = copy;
          assert.ok(
            await products.getByRole("heading", { level: 1, name: home.title }).isVisible(),
          );
          assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
          const openLearning = hero.getByRole("link", { name: home.products.learnLink });
          assert.equal(await openLearning.getAttribute("href"), prefix + "/dashboard");
          const start = page.locator("#start").getByRole("link", { name: home.hero.start });
          const lesson = hero.getByRole("link", { name: home.hero.lesson });
          assert.equal(await start.getAttribute("href"), prefix + "/signin");
          assert.equal(await lesson.getAttribute("href"), "#lesson");
          for (const [label, target] of [
            [home.products.learnLink, "/dashboard"],
            [home.products.boardLink, "/boards"],
          ]) {
            const link = products.getByRole("link", { name: label, exact: true });
            assert.equal(await link.getAttribute("href"), prefix + target);
            const rect = await link.boundingBox();
            assert.ok(rect && rect.y >= 0 && rect.y + rect.height <= page.viewportSize().height);
          }
          assert.deepEqual(await page.locator(".s-chapter__index").allTextContents(), [
            "01",
            "02",
            "03",
          ]);
          assert.equal(
            await page.locator("footer").getByLabel(copy.ui.theme, { exact: true }).count(),
            1,
          );
          const example = products.getByRole("radiogroup", { name: home.products.branchLabel });
          const fast = example.getByRole("radio", { name: new RegExp(home.products.fast) });
          const slow = example.getByRole("radio", { name: new RegExp(home.products.slow) });
          await fast.focus();
          await fast.press("ArrowUp");
          await products.getByText(home.products.slowDetail).waitFor();
          assert.ok(await slow.isChecked());
          assert.ok(await products.getByText(home.products.slowDetail).isVisible());
          await fast.click();
          await products.getByText(home.products.fastDetail).waitFor();
          assert.ok(
            await products.locator(".s-product__map").evaluate((map) => {
              const rows = [...map.querySelectorAll('[role="radio"]')];
              const frame = map.getBoundingClientRect();
              const source = map.querySelector(".s-product__source").getBoundingClientRect();
              return [...map.querySelectorAll(".s-product__traces path")].every((curve, i) => {
                const point = (at) =>
                  curve.getPointAtLength(at).matrixTransform(curve.getScreenCTM());
                const start = point(0);
                const tip = point(curve.getTotalLength());
                const row = rows[i].getBoundingClientRect();
                return (
                  Math.abs(start.x - source.right) < 1 &&
                  Math.abs(start.y - (source.top + source.height / 2)) < 1 &&
                  Math.abs(tip.x - row.left) < 1 &&
                  Math.abs(tip.y - (row.top + row.height / 2)) < 1 &&
                  row.right <= frame.right &&
                  rows[i].scrollWidth <= rows[i].clientWidth + 1
                );
              });
            }),
            "Both shutter speeds fit and their connections meet the nodes",
          );
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
          const map = page.locator("#graph");
          await checkMap(map);
          const name = `${prefix ? "ru" : "en"}-${theme}-${width}`;
          await page.screenshot({
            path: join(directory, name + ".png"),
            fullPage: true,
            animations: "disabled",
          });
          const requests = [];
          page.on("request", (req) => {
            if (new URL(req.url()).pathname.startsWith("/api/")) requests.push(req.url());
          });
          await map.getByRole("button").first().click();
          assert.ok(
            await hero
              .locator("figcaption")
              .getByText(copy.mastery.level4, { exact: true })
              .isVisible(),
          );
          const quiz = page.locator("#practice");
          for (const [sample, correct] of [
            [home.typescript, 2],
            [home.english, 0],
            [home.history, 1],
            [home.photo, 1],
          ]) {
            const radio = hero.getByRole("radio", { name: sample.name });
            await radio.click();
            assert.ok(await radio.isChecked());
            assert.ok(
              await map.getByRole("button", { pressed: true }).getByText(sample.topic).isVisible(),
            );
            assert.ok(await page.locator("#lesson").getByText(sample.lesson).isVisible());
            assert.ok(await quiz.getByText(sample.prompt).isVisible());
            assert.ok(
              await page.locator("#reviews").getByText(sample.topic, { exact: true }).isVisible(),
            );
            assert.equal(await quiz.getByRole("button").count(), 3);
            await checkMap(map);
            await quiz.getByRole("button").nth(correct).click();
            assert.ok(
              await quiz
                .getByRole("status")
                .getByText(copy.quiz.right, { exact: true })
                .isVisible(),
            );
            assert.ok(await quiz.getByText(sample.explanation).isVisible());
            assert.equal(
              await map.getByRole("button", { pressed: true }).locator(".s-mastery").textContent(),
              "2",
            );
            assert.equal(await page.locator("#reviews .s-mastery").getAttribute("data-level"), "2");
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
          }
          assert.deepEqual(requests, []);
          await quiz.getByRole("link", { name: home.practice.map }).click();
          await page.waitForURL(path + "#track");
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
          await page.screenshot({
            path: join(directory, name + "-passed.png"),
            fullPage: true,
            animations: "disabled",
          });
          await page.goto(path + "?error=oauth");
          const notice = await products.locator(".s-notice").boundingBox();
          const title = await products.locator("h1").boundingBox();
          assert.ok(notice && title && notice.width >= title.width);
          await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
          await start.click();
          await page.waitForURL(origin + prefix + "/signin");
          assert.equal(
            (await context.cookies()).find((c) => c.name === "startodel_language")?.value,
            prefix ? "ru" : "en",
          );
          assert.deepEqual(errors, []);
          console.log(name);
        } finally {
          await context.close();
        }
      }
    }
  }
}
