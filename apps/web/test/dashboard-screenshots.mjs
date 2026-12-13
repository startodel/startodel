import assert from "node:assert/strict";
import { join } from "node:path";
import { forUser } from "@startodel/db";
import ru from "../i18n/locales/ru.json" with { type: "json" };

export async function checkDashboard({ page, visit, signIn, request, origin, db, directory }) {
  await signIn("dashboard");
  const { user } = await (await request.get(origin + "/api/me")).json();
  const owner = forUser(db, user.id);
  await owner.updateProfile({ onboardedAt: new Date(), preferredLanguage: "ru" });

  const track = await owner.createTrack(
    "Как браузер выполняет JavaScript и распределяет время между задачами",
  );
  const other = await owner.createTrack("Основы сетевых протоколов");
  const timing = await owner.upsertTopic({
    slug: "event-loop",
    title:
      "В каком порядке браузер выполняет обработчики событий, микрозадачи и отрисовку следующего кадра, когда несколько операций готовы одновременно",
  });
  const rendering = await owner.upsertTopic({ slug: "rendering", title: "Отрисовка страницы" });
  const network = await owner.upsertTopic({ slug: "network", title: "Повторная передача пакетов" });
  await owner.attachTopics(track.id, [timing.slug, rendering.slug]);
  await owner.attachTopics(other.id, [network.slug]);
  const intro = await owner.createLesson({
    topicId: timing.id,
    title: "Очередь задач",
    blocks: [
      {
        type: "quiz",
        questions: [
          {
            prompt: "Когда выполняются микрозадачи?",
            options: [{ text: "После текущей задачи" }, { text: "После отрисовки страницы" }],
            correctIndex: 0,
            explanation: "Очередь микрозадач опустошается после завершения текущей задачи.",
          },
        ],
      },
    ],
  });
  const timers = await owner.createLesson({ topicId: timing.id, title: "Работа таймеров" });
  await owner.createLesson({ topicId: rendering.id, title: "Подготовка следующего кадра" });
  await owner.markLessonRead(intro.id);
  await owner.markLessonRead(timers.id);
  await owner.recordReviewResult(network.id, "weak");
  await db.$client.query("update review_items set due_at=now() where user_id=$1", [user.id]);

  for (const [view, route] of [
    ["dashboard", "/ru/dashboard"],
    ["dashboard-specimen", "/ru/design/screens/dashboard?state=review&chrome=0"],
  ]) {
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"]) {
        await page.context().addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
        await visit(route);
        await page.evaluate(() => document.fonts.ready);
        if (view === "dashboard") {
          await page.getByRole("heading", { name: timing.title, exact: true }).waitFor();
          await page.getByRole("heading", { name: track.title, level: 2 }).waitFor();
          if (width > 390) {
            const rail = page.locator(".s-rail__item--track").filter({ hasText: track.title });
            assert.equal(await rail.getAttribute("title"), track.title);
            const label = rail.locator(".s-rail__label");
            assert.equal(
              await label.evaluate((el) =>
                Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)),
              ),
              2,
            );
            const right = await page
              .locator(".s-rail__percent")
              .evaluateAll((items) => items.map((el) => el.getBoundingClientRect().right));
            assert.equal(right.length, 2);
            assert.equal(right[0], right[1]);
          }
          const progress = "Пройдено тем: 1 из 2";
          const card = page
            .locator(".s-card")
            .filter({ has: page.getByRole("heading", { name: track.title }) });
          const row = page
            .locator(".s-trackstrip")
            .filter({ has: page.getByRole("heading", { name: track.title }) });
          assert.equal(await card.locator("p").textContent(), progress);
          assert.equal(await row.locator(".s-trackstrip__count").textContent(), progress);
          const fills = await page
            .locator(".s-trackstrip")
            .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
          const raised = theme === "light" ? "rgb(255, 255, 255)" : "rgb(36, 34, 31)";
          assert.deepEqual(fills, [raised, raised]);
          assert.equal(await page.locator(".s-due__row").count(), 2);
        } else {
          // Include the English Active Track alongside its Continue card in the Russian specimen.
          await page
            .locator("main")
            .getByRole("combobox", { name: ru.trackLanguage.filter })
            .click();
          await page.getByRole("option", { name: ru.trackLanguage.all }).click();
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        }
        const sizes = await page
          .locator(".s-page-header h1, .s-next h2, .s-next + .s-card h2")
          .evaluateAll((headings) =>
            headings.map((el) => {
              const style = getComputedStyle(el);
              return {
                size: parseFloat(style.fontSize),
                lines: Math.round(el.clientHeight / parseFloat(style.lineHeight)),
                fullTitle: el.title === el.textContent.trim(),
                clipped: el.scrollHeight > el.clientHeight,
              };
            }),
          );
        assert.equal(sizes.length, 3, route);
        const [heading, next, continuation] = sizes;
        assert.ok(
          heading.size > next.size && next.size > continuation.size,
          "Dashboard title hierarchy",
        );
        for (const card of [next, continuation]) {
          assert.ok(
            card.lines <= 2 && card.fullTitle,
            "Card titles show at most two lines and expose their full text",
          );
        }
        if (width === 390 && view === "dashboard")
          assert.ok(next.clipped, "Long Topic uses the clamp");
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const suffix = theme === "light" ? "" : "-dark";
        await page.screenshot({
          path: join(directory, view + "-ru-" + width + suffix + ".png"),
          fullPage: true,
          animations: "disabled",
        });
      }
    }
  }
}
