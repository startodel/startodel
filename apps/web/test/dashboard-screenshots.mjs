import assert from "node:assert/strict";
import { join } from "node:path";
import { forUser } from "@startodel/db";
import ru from "../i18n/locales/ru.json" with { type: "json" };

function luminance(rgb) {
  const [r, g, b] = rgb.match(/\d+/g).map((value) => {
    const c = Number(value) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// The resting fill of a transparent control comes from its nearest painted ancestor.
function paint(locator) {
  return locator.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished));
    let surface = el;
    while (getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)") {
      surface = surface.parentElement;
    }
    return {
      background: getComputedStyle(surface).backgroundColor,
      ink: getComputedStyle(el).color,
    };
  });
}

async function checkHover(page, theme, raised, path) {
  await page.mouse.move(0, 0);
  const day = page.locator(".s-day__button:not([aria-current])").first();
  const targets = raised
    ? [page.locator(".s-dashboard .s-card .s-button--ghost")]
    : [
        day,
        page.locator(".s-rail__nav .s-rail__item:not(.is-current)").first(),
        page.locator(".s-rail__item--track:not(.is-current)").first(),
        page.locator(".s-dashboard__reviews a"),
      ];
  for (const target of targets) {
    const rest = await paint(target);
    await target.hover();
    const hover = await paint(target);
    const bg = luminance(hover.background);
    const fg = luminance(hover.ink);
    const change = bg - luminance(rest.background);
    assert.ok(
      theme === "dark" ? change > 0 : change < 0,
      `${target} in ${theme}: ${rest.background} → ${hover.background}`,
    );
    assert.ok((Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05) >= 4.5);
  }
  await page.screenshot({ path: path + "-hover.png", animations: "disabled" });
  await page.mouse.move(0, 0);
  if (raised) return;
  for (const selector of [
    '.s-day__button[aria-current="date"]',
    '.s-rail__nav [aria-current="page"]',
  ]) {
    const current = page.locator(selector);
    const rest = await paint(current);
    await current.hover();
    assert.deepEqual(await paint(current), rest);
  }
  await page.mouse.move(0, 0);
}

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
  const timers = await owner.createLesson({
    topicId: timing.id,
    title: "Работа таймеров",
    blocks: [
      {
        type: "exercise",
        id: "timers",
        prompt: "Как отменить таймер?",
        solution: "Передайте идентификатор таймера в clearTimeout.",
      },
    ],
  });
  const lesson = await owner.createLesson({
    topicId: rendering.id,
    title: "Подготовка следующего кадра",
  });
  await owner.markLessonRead(intro.id);
  await owner.markLessonRead(timers.id);
  await owner.recordReviewResult(network.id, "weak");
  await db.$client.query("update review_items set due_at=now() where user_id=$1", [user.id]);

  const main = page.locator("main");
  const primary = main.locator(".s-button--primary");
  const resume = main.locator(".s-agenda__reading a.s-button");
  const allReviews = main.locator(".s-dashboard__reviews a");
  const practice = main.locator('a[href$="/progress#practice"]');
  const queue = main.locator(".s-agenda__queue a");
  const days = main.locator(".s-day__button");
  const disclosure = main.locator(".s-agenda__progress summary");
  const setTheme = (value) =>
    page.context().addCookies([{ name: "startodel-theme", value, url: origin }]);
  const fit = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await main.locator('.s-day__button[aria-current="date"]').count(), 1);
    assert.equal(await primary.count(), 1);
    assert.ok(await primary.isVisible());
    const bottom = await page.locator(".s-shell__tabs").boundingBox();
    const box = await primary.boundingBox();
    const dashboard = await main.locator(".s-dashboard").boundingBox();
    assert.ok(Math.abs(box.x + box.width - dashboard.x - dashboard.width) < 1);
    if (await resume.count()) {
      const reading = await resume.boundingBox();
      assert.ok(Math.abs(reading.x - box.x) < 1, "Reading and review start on the same axis");
      assert.ok(Math.abs(reading.width - box.width) < 1);
    }
    if (bottom) {
      assert.ok(Math.abs(box.width - dashboard.width) < 1);
      assert.ok(Math.abs((await allReviews.boundingBox()).width - dashboard.width) < 1);
    }
    assert.ok(
      box.y + box.height <= (bottom?.y ?? page.viewportSize().height),
      "Primary action above the fold",
    );
  };
  for (const [view, route] of [
    ["dashboard", "/ru/dashboard"],
    ["dashboard-specimen", "/ru/design/screens/dashboard?state=review&chrome=0"],
  ]) {
    for (const width of [1440, 1024, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"]) {
        await setTheme(theme);
        await visit(route);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await practice.count(), view === "dashboard" ? 0 : 1);
        if (view === "dashboard") {
          assert.equal(await days.first().locator(".s-day__count").innerText(), "2");
          assert.equal(
            await main.getByRole("heading", { name: timing.title, exact: true }).count(),
            1,
          );
          assert.equal(await main.getByText(track.title, { exact: true }).count(), 1);
          assert.equal(
            await main.getByText(timing.title, { exact: true }).filter({ visible: true }).count(),
            1,
          );
          assert.equal(
            await primary.getAttribute("href"),
            "/ru/reviews/" + timing.id + "/practice?track=" + track.slug,
          );
          assert.equal(
            await resume.getAttribute("href"),
            "/ru/lessons/" + lesson.id + "?track=" + track.slug,
          );
          assert.equal(await allReviews.getAttribute("href"), "/ru/reviews");
          assert.equal(await queue.count(), 0);
          assert.equal(
            await main.locator(".s-agenda__progress p").textContent(),
            "Прочитана 1 тема из 2",
          );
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
        } else {
          assert.deepEqual(await days.locator(".s-day__count").allInnerTexts(), [
            "4",
            "",
            "1",
            "1",
            "",
            "",
            "1",
          ]);
          assert.equal(await main.getByRole("button", { name: /к повторению 4$/ }).count(), 1);
          assert.equal(await main.getByRole("button", { name: /к повторению 1$/ }).count(), 3);
          assert.equal(await queue.count(), 2);
          assert.ok((await queue.first().innerText()).includes("Microtasks and promise jobs"));
          assert.ok((await queue.last().innerText()).includes("Garbage collection in V8"));
          assert.equal(
            await main
              .getByText("Async functions under the hood", { exact: true })
              .filter({ visible: true })
              .count(),
            1,
          );
          assert.match(await main.locator(".s-agenda__context").textContent(), /3\sиз\s5/);
          await main.getByRole("combobox", { name: ru.trackLanguage.filter }).click();
          await page.getByRole("option", { name: ru.trackLanguage.all }).click();
          assert.equal(await main.locator(".s-track-rows .s-trackstrip").count(), 2);
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        }
        const raised = theme === "light" ? "rgb(255, 255, 255)" : "rgb(36, 34, 31)";
        assert.equal(
          await main
            .locator(".s-track-rows .s-trackstrip")
            .first()
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          raised,
        );
        assert.equal(await days.count(), 7);
        await fit();
        const suffix = theme === "light" ? "" : "-dark";
        const path = join(directory, view + "-ru-" + width + suffix);
        await page.screenshot({ path: path + "-view.png", animations: "disabled" });
        await page.screenshot({ path: path + ".png", fullPage: true, animations: "disabled" });
        if (width === 1440) await checkHover(page, theme, view === "dashboard-specimen", path);
        if (view === "dashboard-specimen" && theme === "light") {
          const history = main.locator(".s-dashboard__more summary").first();
          const intervals = main.locator(".s-dashboard__more summary").last();
          const tabs = await page.locator(".s-shell__tabs").boundingBox();
          if (tabs) {
            await resume.focus();
            await page.keyboard.press("Tab");
            assert.ok(await allReviews.evaluate((el) => el.matches(":focus-visible")));
            const row = await allReviews.boundingBox();
            assert.ok(row.y + row.height <= tabs.y, "Focused link clears the bottom tabs");
            await history.evaluate((el) =>
              el.scrollIntoView({ block: "center", behavior: "instant" }),
            );
            await page.screenshot({ path: path + "-scrolled.png", animations: "disabled" });
            for (const summary of [history, intervals, disclosure]) {
              const target = await summary.boundingBox();
              assert.ok(target.height >= 44 && Math.abs(target.width - row.width) < 1);
            }
          }
          await history.focus();
          await page.keyboard.press("Enter");
          await intervals.focus();
          await page.keyboard.press("Space");
          for (const selector of [".s-activity", ".s-rack"]) {
            const content = main.locator(".s-dashboard__more " + selector);
            assert.ok(await content.isVisible());
            assert.ok(await content.evaluate((el) => el.scrollWidth <= el.clientWidth));
          }
          await page.keyboard.press("Enter");
          await history.click();
        }
        await disclosure.focus();
        await page.keyboard.press("Enter");
        assert.ok(await main.locator(".s-agenda__progress .s-trackstrip__cells").isVisible());
        await page.keyboard.press("Space");
        assert.ok(await main.locator(".s-agenda__progress .s-trackstrip__cells").isHidden());
        await days.nth(2).focus();
        await page.keyboard.press("Enter");
        const dialog = page.getByRole("dialog");
        await dialog.waitFor();
        if (view === "dashboard-specimen")
          assert.match(await dialog.innerText(), /Timers and scheduling/);
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await page.waitForFunction(
          () => document.activeElement === document.querySelectorAll(".s-day__button")[2],
        );
      }
    }
  }
  await visit("/ru/dashboard");
  await allReviews.click();
  await page.waitForURL(origin + "/ru/reviews");
  await visit("/ru/dashboard");
  await resume.click();
  await page.waitForURL(origin + "/ru/lessons/" + lesson.id + "?track=" + track.slug);
  await visit("/ru/dashboard");
  await primary.click();
  await page.waitForURL(origin + "/ru/reviews/" + timing.id + "/practice?track=" + track.slug);
  await page.getByText("Когда выполняются микрозадачи?", { exact: true }).waitFor();

  // The outside Review stays due. Reading takes priority as soon as this Track's Reviews clear.
  await owner.recordReviewResult(timing.id, "strong");
  await owner.deferExercise(timers.id, "timers");
  const extra = await Promise.all(
    Array.from({ length: 24 }, (_, i) =>
      owner.upsertTopic({ slug: "extra-" + i, title: "Extra " + i }),
    ),
  );
  await owner.attachTopics(track.id, [timing.slug, rendering.slug, ...extra.map((t) => t.slug)]);
  for (const prefix of ["", "/ru"]) {
    for (const width of [390, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"]) {
        await setTheme(theme);
        await visit(prefix + "/dashboard");
        assert.equal(
          await primary.getAttribute("href"),
          prefix + "/lessons/" + lesson.id + "?track=" + track.slug,
        );
        assert.equal(await allReviews.getAttribute("href"), prefix + "/reviews");
        assert.equal(await practice.getAttribute("href"), prefix + "/progress#practice");
        assert.equal(await resume.count(), 0);
        assert.equal(await disclosure.count(), 0);
        assert.equal(
          await main.locator(".s-agenda__progress a").getAttribute("href"),
          prefix + "/progress",
        );
        await fit();
        await page.screenshot({
          path: join(
            directory,
            "dashboard-study-" + (prefix ? "ru" : "en") + "-" + width + "-" + theme + ".png",
          ),
          animations: "disabled",
        });
      }
    }
    for (const state of ["empty", "waiting", "clear"]) {
      await visit(prefix + "/design/screens/dashboard?state=" + state + "&chrome=0");
      assert.equal(await practice.count(), 0);
      if (state === "clear") {
        assert.equal(await days.first().locator(".s-day__count").innerText(), "");
        assert.equal(await primary.getAttribute("href"), prefix + "/design/screens/lesson");
      } else {
        assert.equal(await main.locator(".s-agenda,.s-day").count(), 0);
        assert.ok(
          await main.locator(state === "waiting" ? ".s-prompt" : ".s-button--primary").isVisible(),
        );
      }
    }
  }
}
