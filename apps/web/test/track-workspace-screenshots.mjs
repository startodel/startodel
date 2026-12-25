import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { forUser } from "@startodel/db";
import { exerciseV2 } from "./exercise-v2.ts";
import { tracks } from "@startodel/db/schema";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };

const programme = [
  ["Как Node.js обрабатывает запросы", "Ввод и вывод без блокировки", "Пул потоков libuv"],
  [
    "Фазы event loop и таймеры",
    "Очередь таймеров",
    "Когда срабатывает setImmediate",
    "Выход из процесса",
  ],
  [
    "Микрозадачи и process.nextTick",
    "Очередь микрозадач",
    "Как вернуть управление event loop",
    "Обработка по частям",
  ],
  ["Цепочки Promise", "Результат вызова then", "Очистка ресурсов в finally"],
  ["Параллельные запросы с async/await", "Порядок запуска операций", "Ограничение числа запросов"],
  ["Отмена операций и тайм-ауты", "Сигнал отмены", "Очистка таймера"],
  ["Чтение и запись потоков", "Границы порций данных", "Скорость записи и backpressure"],
  ["Преобразование данных в pipeline", "Обработка ошибок", "Выгрузка отчёта в CSV"],
];

export async function checkTrackWorkspace({
  db,
  page,
  signIn,
  visit,
  request,
  origin,
  directory,
  deterministic,
}) {
  await mkdir(directory, { recursive: true });
  async function account(login) {
    await signIn(login);
    const me = await (await request.get(origin + "/api/me")).json();
    const own = forUser(db, me.user.id);
    await own.updateProfile({ onboardedAt: new Date() });
    return { own, me };
  }
  const { own: author, me } = await account("invite-author");
  const [track] = await db
    .insert(tracks)
    .values({
      userId: me.user.id,
      title: "Node.js: асинхронность, event loop и потоки",
      slug: deterministic ? "nodejs-backend-event-loop-streams" : "nodejs-" + crypto.randomUUID(),
      description:
        "Как планировать асинхронную работу, находить задержки и обрабатывать большие файлы по частям.",
      language: "ru",
      availableLanguages: ["ru"],
      visibility: "invite",
      sources: { docs: ["https://example.org/nodejs/streams"] },
    })
    .returning();
  const topics = [];
  const lessons = [];
  for (const [i, [title, ...names]] of programme.entries()) {
    const topic = await author.upsertTopic({ slug: "nodejs/topic-" + i, title, language: "ru" });
    topics.push(topic);
    for (const [position, name] of names.entries()) {
      const lesson = await author.createLesson({
        topicId: topic.id,
        title: name,
        position,
        language: "ru",
        blocks: [
          {
            id: "example",
            type: "theory",
            markdown: "Поставьте два таймера и сравните порядок вызовов.",
          },
        ],
      });
      lessons.push(lesson);
      if (i < 2 || (i === 2 && !position)) await author.markLessonRead(lesson.id);
    }
    if (i < 3) await author.setMastery(topic.id, [3, 2, 1][i]);
  }
  await author.attachTopics(
    track.id,
    topics.map((t) => t.slug),
  );
  const { id: _id, ...body } = exerciseV2;
  await author.createTrackExercise(track.id, { body, unlockedBy: [lessons.at(-1).id] });
  await author.addEdges(
    [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [2, 6],
      [6, 7],
      [5, 7],
    ].map(([a, b]) => ({ from: topics[a].slug, to: topics[b].slug })),
  );
  const summary = "Node.js не ждёт завершения ввода и вывода, чтобы принять следующий запрос.";
  const objectives = [
    "Отличить ожидание от вычисления.",
    "Найти операцию, которая блокирует поток.",
  ];
  await author.updateTopic(topics[0].id, { summary, objectives });
  const codes = await author.issueInviteCodes(track.id, { count: 3, label: "Бэкенд · декабрь" });
  const { own: reader } = await account("invite-reader");
  const enrollment = await reader.enrollTrack(me.handle, track.slug, codes[0].code);
  for (const lesson of lessons.slice(0, 3)) await reader.markLessonRead(lesson.id);
  const { own: starter } = await account("analytics-reader");
  await starter.enrollTrack(me.handle, track.slug, codes[1].code);
  await signIn("invite-author");
  const path = "/tracks/" + track.slug;
  const base = "/ru" + path;
  const main = page.getByRole("main");
  const action = main.locator(".s-next-lesson");
  const row = main.locator('.s-course__row[aria-current="step"]');
  const tab = (name, copy = ru) =>
    main
      .getByRole("navigation", { name: copy.trackPages.label })
      .getByRole("link", { name: copy.trackPages[name], exact: true });

  async function fit() {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      page.url(),
    );
    assert.deepEqual(
      await main
        .locator("h1, .s-tabs__list, .s-course__row, .s-next-lesson, .s-table")
        .evaluateAll((els) =>
          els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
        ),
      [],
      page.url(),
    );
  }
  async function checkProgrammeHeading(width) {
    const header = main.locator(".s-course-head");
    assert.equal(await header.getByRole("heading").count(), 0);
    assert.ok(await header.locator(".s-label").isVisible());
    if (width === 390) assert.ok((await header.getByRole("button").boundingBox()).height >= 44);
  }
  async function checkGraphHeading(width) {
    const header = main.locator(".s-course-head");
    if (width === 390) {
      const title = await header.getByRole("heading").boundingBox();
      const count = await header.locator(".s-label").boundingBox();
      assert.ok(count.y >= title.y + title.height && count.x === title.x);
      assert.ok((await header.getByRole("button").boundingBox()).height >= 44);
      return;
    }
    const [title, count] = await header.locator("h2, .s-label").evaluateAll((items) =>
      items.map((item) => {
        // An empty inline block places its bottom edge on the text baseline.
        const marker = document.createElement("span");
        marker.style.display = "inline-block";
        item.prepend(marker);
        const baseline = marker.getBoundingClientRect().bottom;
        marker.remove();
        return baseline;
      }),
    );
    assert.ok(Math.abs(title - count) < 1, `Programme baselines at ${width}px: ${title}, ${count}`);
  }
  async function capture(name, offset = 0) {
    await fit();
    await page.mouse.move(1, 1);
    await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), offset);
    await page.screenshot({
      path: join(directory, "Track-" + name + ".png"),
      animations: "disabled",
    });
  }
  async function setup(width, theme) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.context().addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
  }
  async function active(name, copy = ru) {
    await tab(name, copy).and(page.locator('[aria-current="page"]')).waitFor();
    assert.equal(await main.locator(".s-track-nav__links").count(), 1);
    assert.equal(await main.locator(".s-tabs__tab[aria-current]").count(), 1);
    if (page.url().includes(path)) {
      const destinations = await main
        .locator(".s-track-nav__links a")
        .evaluateAll((links) => links.map((link) => link.pathname.replace(/^\/ru\//, "/")));
      assert.deepEqual(destinations, [
        path,
        path + "/exercises",
        path + "/audit",
        path + "/analytics",
        path + "/codes",
      ]);
    }
    assert.equal(await page.locator(".s-topbar .s-crumbs").count(), 0);
  }
  const focused = (locator) => locator.and(page.locator(":focus")).waitFor({ timeout: 4000 });
  const actions = (copy) => main.getByRole("button", { name: copy.track.actions, exact: true });
  const sourceItem = (copy) =>
    page.getByRole("menuitem", { name: new RegExp(copy.trackLanguage.source) });
  const editor = (copy) =>
    page.getByRole("combobox", { name: copy.trackLanguage.source, exact: true });
  async function sourceMenu(copy, hint) {
    await actions(copy).focus();
    await page.keyboard.press("Enter");
    await focused(page.getByRole("menuitem", { name: copy.visibility.title, exact: true }));
    await page.keyboard.press("ArrowDown");
    await focused(sourceItem(copy));
    await sourceItem(copy).getByText(hint, { exact: true }).waitFor({ timeout: 4000 });
  }
  async function openEditor(copy) {
    await page.keyboard.press("Enter");
    await editor(copy).waitFor({ timeout: 4000 });
    await focused(page.getByRole("button", { name: copy.trackLanguage.back }));
  }
  // The Programme keeps Lessons prominent; a standalone Topic retains its full signal path.
  for (const lang of ["ru", "en"]) {
    const prefix = lang === "ru" ? "/ru" : "";
    const copy = lang === "ru" ? ru : en;
    for (const width of [1440, 390]) {
      await setup(width, width === 1440 ? "dark" : "light");
      await visit(prefix + path + "?topic=" + topics[0].id);
      const panel = main.locator(".s-topic-inline");
      await panel.getByText(summary, { exact: true }).waitFor();
      const lessonsList = panel.getByRole("list", { name: copy.topic.lessons });
      const disclosure = panel.locator("summary");
      const list = panel.getByRole("list", { name: copy.topic.objectives, exact: true });
      assert.match(
        await disclosure.innerText(),
        new RegExp(copy.topic.objectives + ".*" + objectives.length, "s"),
      );
      assert.equal(await list.isVisible(), false);
      assert.equal(await panel.locator("aside").count(), 0);
      const bounds = await panel.boundingBox();
      const lessonsBounds = await lessonsList.boundingBox();
      assert.ok(Math.abs(lessonsBounds.x - bounds.x) < 1);
      assert.ok(Math.abs(lessonsBounds.width - bounds.width) < 1);
      await panel.screenshot({ path: join(directory, `Topic-inline-first-${lang}-${width}.png`) });
      await disclosure.press("Enter");
      assert.deepEqual(await list.getByRole("listitem").allTextContents(), objectives);
      await disclosure.press("Space");
      assert.equal(await list.isVisible(), false);

      await main.locator(".s-course__row").nth(1).click();
      const aside = panel.locator("aside");
      await aside.getByRole("heading", { name: copy.topic.prerequisites, exact: true }).waitFor();
      assert.equal(await aside.getByRole("heading").count(), 1);
      assert.equal(await aside.getByRole("link").count(), 1);
      if (width === 1440) {
        const links = await aside.boundingBox();
        const lessons = await lessonsList.boundingBox();
        assert.ok(lessons.x + lessons.width < links.x);
        assert.ok(Math.abs(bounds.x + bounds.width - (links.x + links.width)) < 1);
      }
      assert.ok(await aside.getByRole("link", { name: new RegExp(topics[0].title) }).isVisible());
      await panel.screenshot({
        path: join(directory, `Topic-inline-prerequisite-${lang}-${width}.png`),
      });
      await visit(prefix + "/topics/" + topics[0].id);
      assert.ok(await main.getByRole("list", { name: copy.topic.objectives }).isVisible());
      const pathAside = main.locator("aside").filter({ hasText: copy.topic.path });
      assert.ok(await pathAside.getByText(copy.topic.prerequisites, { exact: true }).isVisible());
      assert.ok(await pathAside.getByText(copy.topic.dependents, { exact: true }).isVisible());
      assert.ok(
        await pathAside.getByRole("link", { name: new RegExp(topics[1].title) }).isVisible(),
      );
    }
  }
  if (deterministic) {
    for (const [i, code] of codes.entries()) {
      await db.$client.query("update invite_codes set code_tail=$2, created_at=$3 where id=$1", [
        code.id,
        ["051c", "27e0", "0a1c"][i],
        new Date(Date.UTC(2026, 11, 1, 10, [2, 0, 1][i])),
      ]);
    }
  }
  for (const width of [1440, 390]) {
    await setup(width, "light");
    await visit(base);
    await active("track");
    await action.getByRole("heading", { name: lessons[6].title }).waitFor();
    assert.equal(await main.locator(".s-course__row .s-mastery__name").count(), topics.length);
    assert.match(await row.locator(".s-course__count").innerText(), /1 \/ 3$/);
    await capture("overview-" + width);
    await checkProgrammeHeading(width);
    assert.equal(await main.locator(".s-language-edit, .s-track-reading").count(), 0);
    const left = async (selector) =>
      Math.round((await main.locator(selector).first().boundingBox()).x);
    assert.equal(await left(".s-next-lesson__location"), await left(".s-course__tag"));
    if (width === 1440) {
      const headings = main.locator(".s-topic-inline:visible .s-section__title");
      const lessonsHeading = await headings.first().boundingBox();
      const linksHeading = await headings.last().boundingBox();
      assert.equal(lessonsHeading.y, linksHeading.y);
      assert.equal(Math.round(lessonsHeading.x), await left(".s-course__title"));
      assert.equal(Math.round(linksHeading.x), await left(".s-next-lesson__progress"));
      assert.equal(Math.round(linksHeading.x), await left(".s-course__count"));
    }
    const viewport = page.viewportSize();
    await page.setViewportSize({
      width,
      height: await page.evaluate(() => document.documentElement.scrollHeight),
    });
    await capture("programme-" + width);
    await page.setViewportSize(viewport);
    const y = (await tab("track").boundingBox()).y;
    if (width === 390) {
      const top = page.locator(".s-topbar");
      assert.ok(await top.getByRole("link", { name: ru.nav.productHub }).isVisible());
      assert.ok(await top.getByRole("button", { name: ru.nav.account }).isVisible());
      await top.getByRole("button", { name: ru.nav.tracks }).click();
      await page.getByRole("dialog").getByRole("link", { name: track.title }).waitFor();
      await page.keyboard.press("Escape");
    }
    // Navigate with the router, including keyboard focus and query-only learner changes.
    await tab("track").focus();
    await page.keyboard.press("Tab");
    await focused(main.locator('.s-track-nav__links a[href$="/exercises"]:focus-visible'));
    await page.keyboard.press("Tab");
    assert.ok(
      await tab("audit").evaluate(
        (el) => el.matches(":focus-visible") && getComputedStyle(el).outlineStyle !== "none",
      ),
    );
    await page.keyboard.press("Enter");
    await active("audit");
    assert.equal((await tab("audit").boundingBox()).y, y);
    await capture("audit-" + width);
    await tab("analytics").click();
    await active("analytics");
    await capture("analytics-" + width);
    const learner = main
      .locator(".s-learner-table")
      .getByRole("link", { name: "@" + (await reader.getPublicHandle()), exact: true });
    await learner.click();
    const back = main.getByRole("link", { name: ru.analytics.cohort });
    await back.waitFor();
    assert.equal(new URL(page.url()).searchParams.get("learner"), enrollment.id);
    await active("analytics");
    await capture("detail-" + width);
    await back.click();
    await learner.waitFor();
    assert.equal(new URL(page.url()).searchParams.has("learner"), false);
    await tab("codes").click();
    await active("codes");
    await capture("codes-" + width);
    await tab("track").click();
    await active("track");
    await row.and(page.locator('[aria-expanded="true"]')).waitFor();
    assert.ok(await main.getByRole("link", { name: new RegExp(lessons[6].title) }).isVisible());
    await row.press("Space");
    assert.equal(await row.getAttribute("aria-expanded"), "false");
    await row.press("Enter");
    await main.locator(".s-lessons__row").first().waitFor();
    const other = main.locator(".s-course__row").first();
    await other.click();
    await page.waitForURL((url) => url.searchParams.get("topic") === topics[0].id);
    await action.getByRole("heading", { name: lessons[6].title }).waitFor();
    if (width === 1440) {
      // Collapsing the row leaves its explicit ?topic= URL in place. A repeated rail link
      // must reopen it even though the router has no new address to visit.
      await visit(base + "?topic=" + topics[0].id + "&extra=kept#programme");
      await other.and(page.locator('[aria-expanded="true"]')).waitFor();
      const rail = page.locator(".s-programme:visible");
      const link = rail.locator(".s-rail__topic").filter({ hasText: topics[0].title });
      const address = page.url();
      const historyLength = await page.evaluate(() => history.length);
      assert.equal(await link.evaluate((a) => a.href), address);
      await other.click();
      assert.equal(await other.getAttribute("aria-expanded"), "false");
      assert.equal(page.url(), address);
      await link.click();
      await other.and(page.locator('[aria-expanded="true"]')).waitFor({ timeout: 5000 });
      await main.locator(".s-lessons__row").filter({ hasText: lessons[0].title }).waitFor();
      assert.equal(page.url(), address);
      assert.equal(await page.evaluate(() => history.length), historyLength);
      const search = rail.getByRole("searchbox");
      await other.press("Space");
      assert.equal(await other.getAttribute("aria-expanded"), "false");
      await rail.getByRole("button", { name: ru.nav.search, exact: true }).press("Enter");
      await search.fill(lessons[0].title);
      const match = rail.locator(".s-rail__lesson").filter({ hasText: lessons[0].title });
      assert.equal(
        await match.getAttribute("href"),
        "/ru/lessons/" + lessons[0].id + "?track=" + track.slug,
      );
      await link.press("Enter");
      await other.and(page.locator('[aria-expanded="true"]')).waitFor({ timeout: 5000 });
      await search.waitFor({ state: "hidden" });
    }
    await main.getByRole("button", { name: ru.track.graph }).click();
    await main.locator(".vue-flow__node").first().waitFor();
    assert.ok(
      (await main.locator(".s-board").boundingBox()).width >= width - (width === 1440 ? 410 : 36),
    );
    const minimap = await main.locator(".s-canvas__minimap").boundingBox();
    const controls = await main.locator(".s-zoom-controls").boundingBox();
    assert.ok(
      controls.x + controls.width < minimap.x,
      "The minimap leaves every zoom control accessible",
    );
    const offset = await main
      .locator(".s-course-head")
      .evaluate((el) => scrollY + el.getBoundingClientRect().top - (innerWidth === 390 ? 56 : 24));
    await capture("graph-" + width, offset);
    await checkGraphHeading(width);
    await main.getByRole("button", { name: ru.track.backToProgramme }).click();
    assert.equal(await other.getAttribute("aria-expanded"), "true");
  }
  await sourceMenu(ru, ru.trackLanguage.russian);
  await openEditor(ru);
  await page.keyboard.press("Escape");
  await focused(actions(ru));
  const second = await author.createTrack({ title: "React 19 с нуля", language: "ru" });
  const component = await author.upsertTopic({
    slug: "react/components",
    title: "Компоненты",
    language: "ru",
  });
  const first = await author.createLesson({
    topicId: component.id,
    title: "Свойства компонента",
    language: "ru",
  });
  await author.attachTopics(second.id, [component.slug]);
  async function checkSidebar(width, theme) {
    const opener = page.getByRole("button", { name: ru.nav.tracks, exact: true });
    if (width < 1440) await opener.press("Enter");
    const rail = page.locator(".s-programme:visible");
    const address = page.url();
    const historyLength = await page.evaluate(() => history.length);
    const search = rail.getByRole("searchbox");
    const find = rail.getByRole("button", { name: ru.nav.search, exact: true });
    await find.waitFor();
    assert.equal(await search.count(), 0);
    assert.equal(await rail.getByRole("link", { name: new RegExp(ru.nav.reviews) }).count(), 0);
    const fits = async () => {
      assert.deepEqual(
        await rail
          .locator("a,button,ol,ul")
          .evaluateAll((els) =>
            els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
          ),
        [],
      );
    };
    await fits();
    await capture("sidebar-programme-" + width + "-" + theme);
    const toggle = rail.getByRole("button", { name: new RegExp(topics[0].title) });
    await toggle.press("Space");
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.equal(
      await rail.locator(".s-rail__topic[aria-current]").getAttribute("title"),
      topics[2].title,
    );
    await find.press("Enter");
    await focused(search);
    await search.fill("missing lesson");
    await rail.getByText(ru.nav.noMatches).waitFor();
    await rail.getByRole("button", { name: ru.nav.clearSearch }).press("Enter");
    await focused(search);
    await search.press("Escape");
    await focused(find);
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    const all = rail.getByRole("button", { name: ru.nav.allTracks });
    await all.press("Enter");
    const back = rail.getByRole("button", { name: ru.track.backToProgramme });
    await focused(back);
    const selected = rail.locator(".s-rail__item--track[aria-current]");
    assert.equal(await selected.getAttribute("href"), base);
    const another = rail.getByRole("link", { name: new RegExp(second.title) });
    assert.equal(await another.getAttribute("href"), "/ru/tracks/" + second.slug);
    await fits();
    await capture("sidebar-tracks-" + width + "-" + theme);
    await back.press("Space");
    await focused(all);
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.equal(page.url(), address);
    assert.equal(await page.evaluate(() => history.length), historyLength);
    if (width < 1440) {
      await page.keyboard.press("Escape");
      await focused(opener);
    }
  }
  for (const width of [1440, 390]) {
    const drawer = width === 390;
    const opener = page.getByRole("button", { name: ru.nav.tracks, exact: true });
    const rail = page.locator(".s-programme:visible");
    const all = rail.getByRole("button", { name: ru.nav.allTracks });
    const list = rail.locator(".s-programme__list");
    const title = rail.locator(".s-programme__track");
    const selected = rail.locator(".s-rail__item--track[aria-current]");
    const another = rail.getByRole("link", { name: new RegExp(second.title) });
    const secondPath = "/ru/tracks/" + second.slug;
    await page.setViewportSize({ width, height: 480 });
    const deep = base + "?topic=" + topics[0].id + "&extra=kept#programme";
    await visit(deep);
    if (drawer) await opener.press("Enter");
    await list.hover();
    const historyLength = await page.evaluate(() => history.length);
    await page.mouse.wheel(0, 1500);
    await page.waitForFunction(
      (el) => el.scrollTop > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
      await list.elementHandle(),
    );
    const position = await list.evaluate((el) => el.scrollTop);
    await all.press("Enter");
    await selected.waitFor();
    await rail.getByRole("button", { name: ru.track.backToProgramme }).press("Space");
    assert.equal(await list.evaluate((el) => el.scrollTop), position);
    await rail.getByRole("button", { name: ru.nav.search, exact: true }).press("Space");
    await rail.getByRole("searchbox").fill(topics[1].title);
    assert.equal(await rail.locator(".s-programme__number").innerText(), "02");
    await rail.getByRole("searchbox").press("Escape");
    await rail.getByRole("searchbox").press("Escape");
    assert.equal(await list.evaluate((el) => el.scrollTop), position);
    assert.equal(page.url(), origin + deep);
    assert.equal(await page.evaluate(() => history.length), historyLength);

    await visit(base);
    if (drawer) await opener.press("Enter");
    await all.press("Enter");
    if (!drawer) {
      const [popup] = await Promise.all([
        page.context().waitForEvent("page", { timeout: 5000 }),
        another.click({ modifiers: ["ControlOrMeta"] }),
      ]);
      await popup.waitForURL(origin + secondPath);
      await popup.close();
      assert.equal(page.url(), origin + base);
      assert.ok(await selected.isVisible());
    }
    for (const [link, target, topic, next] of [
      [selected, track, topics[2], lessons[6]],
      [another, second, component, first],
    ]) {
      if (target === second) await all.press("Enter");
      await link.press("Enter");
      await page.waitForURL(origin + "/ru/tracks/" + target.slug);
      await main.getByRole("heading", { name: target.title, exact: true }).waitFor();
      await action.getByRole("heading", { name: next.title }).waitFor();
      if (drawer) {
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await focused(opener);
        await opener.press("Enter");
      } else {
        await focused(title);
      }
      assert.equal(await title.getAttribute("title"), target.title);
      assert.equal(
        await rail.locator(".s-rail__topic[aria-current]").getAttribute("title"),
        topic.title,
      );
    }
    if (drawer) await page.keyboard.press("Escape");
  }
  for (const width of [390, 768, 1440]) {
    for (const { prefix, copy } of [
      { prefix: "/ru", copy: ru },
      { prefix: "", copy: en },
    ]) {
      for (const theme of ["dark", "light"]) {
        await setup(width, theme);
        await visit(prefix + path);
        await active("track", copy);
        await fit();
        await checkProgrammeHeading(width);
        if (prefix && theme === "dark") await capture("overview-" + width + "-dark");
        if (prefix) await checkSidebar(width, theme);
      }
    }
  }
  await page.getByRole("button", { name: en.nav.collapse }).click();
  await page.locator(".s-shell__frame.is-collapsed").waitFor();
  await capture("collapsed-1440");
  await tab("audit", en).click();
  await active("audit", en);
  await fit();

  await page.getByRole("button", { name: en.nav.expand }).click();
  // A direct visit has no cached graph and still needs the Exercises destination.
  await visit(path + "/audit");
  await active("audit", en);
  await fit();

  // Reading preference and source language are separate from the interface locale.
  const translated = "Node.js: asynchronous work, event loop and streams";
  const nextTitle = "Returning control to the event loop";
  await author.updateTrack(track.id, { availableLanguages: ["ru", "en"] });
  await author.updateTrack(track.id, {
    translation: { language: "en", title: translated, description: "Schedule asynchronous work." },
  });
  await author.updateTopic(topics[2].id, {
    language: "en",
    title: "Microtasks and process.nextTick",
  });
  await author.updateLesson(
    lessons[6].id,
    {
      title: nextTitle,
      blocks: [{ id: "example", type: "theory", markdown: "Compare the order of two timers." }],
    },
    "en",
  );
  async function chooseReading(copy, name) {
    await actions(copy).click();
    await page.getByRole("menuitemradio", { name, exact: true }).click();
  }
  const topicPath = base + "?topic=" + topics[2].id + "#programme";
  await visit(topicPath);
  await chooseReading(ru, "English");
  for (const reload of [false, true]) {
    if (reload) await visit(topicPath);
    await main.getByRole("heading", { name: translated }).waitFor({ timeout: 5000 });
    await action.getByRole("heading", { name: nextTitle }).waitFor({ timeout: 5000 });
    assert.equal(page.url(), origin + topicPath);
    assert.equal(
      await action.getByRole("link", { name: ru.track.continue }).getAttribute("href"),
      "/ru/lessons/" + lessons[6].id + "?track=" + track.slug,
    );
  }
  const saved = await author.getTrack(track.id);
  assert.equal(saved.language, "ru");
  assert.equal(saved.readingLanguage, "en");
  await action.getByRole("link", { name: ru.track.continue }).click();
  await page.waitForURL(origin + "/ru/lessons/" + lessons[6].id + "?track=" + track.slug);
  await page.getByRole("heading", { name: nextTitle, exact: true }).waitFor({ timeout: 5000 });
  await page
    .getByRole("region")
    .getByText("Compare the order of two timers.")
    .waitFor({ timeout: 5000 });
  await visit(topicPath);
  await chooseReading(ru, "Русский");
  await action.getByRole("heading", { name: lessons[6].title }).waitFor({ timeout: 5000 });
  for (const width of [1440, 390, 768]) {
    const copy = width === 768 ? en : ru;
    await setup(width, copy === en ? "dark" : "light");
    await visit(copy === en ? path : base);
    assert.equal(await main.locator(".s-track-reading").count(), 0);
    await capture("bilingual-" + width);
    await sourceMenu(copy, copy.trackLanguage.russian);
    await page.getByRole("menu").getByText(copy.reading.label).waitFor();
    assert.equal(await page.getByRole("menuitemradio").count(), 2);
    await capture("language-menu-" + width);
    await openEditor(copy);
    await capture("language-editor-" + width);
    await page.keyboard.press("Enter");
    await focused(page.getByRole("menuitem", { name: copy.visibility.title, exact: true }));
    await page.keyboard.press("Escape");
    await focused(actions(copy));
  }
  // A translation cannot become the source in place. A failed save leaves the editor open.
  await sourceMenu(en, en.trackLanguage.russian);
  await openEditor(en);
  await page.keyboard.press("Tab");
  await focused(editor(en));
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: en.trackLanguage.english }).click();
  await page.getByRole("button", { name: en.trackLanguage.save }).click();
  await page.getByText(en.trackLanguage.saveError).waitFor({ timeout: 5000 });
  assert.equal((await author.getTrack(track.id)).language, "ru");
  await page.keyboard.press("Escape");
  await focused(actions(en));
  for (const { login, index, copy } of [
    { login: "analytics-reader", index: 0, copy: ru },
    { login: "invite-reader", index: 3, copy: en },
  ]) {
    await signIn(login);
    const prefix = index ? "" : "/ru";
    await setup(1440, index ? "light" : "dark");
    await visit(prefix + path);
    await fit();
    assert.equal(await main.locator(".s-track-nav__links a").count(), 2);
    assert.equal(await main.locator(".s-track-reading").count(), 0);
    assert.equal(await main.locator("h1").innerText(), index ? translated : track.title);
    // The returning learner has finished one of eight Topics (12.5%).
    assert.equal(
      (await action.locator(".s-next-lesson__topics span").last().innerText()).replace(/\s/g, ""),
      await page.locator(".s-programme__track .s-rail__percent").innerText(),
    );
    await capture(index ? "learner-resume-1440" : "learner-start-1440-dark");
    await setup(index ? 768 : 390, index ? "dark" : "light");
    await visit(prefix + path);
    await fit();
    assert.equal(
      await main.locator(".s-language-edit,.s-track-summary,.s-track-reading").count(),
      0,
    );
    await capture(index ? "learner-resume-768-dark" : "learner-start-390");
    await main.getByRole("button", { name: copy.track.actions }).click();
    await page.getByRole("menuitem", { name: copy.track.leave }).waitFor();
    assert.equal(await page.getByRole("menuitemradio").count(), 2);
    assert.equal(
      await page
        .getByRole("menuitemradio", { name: index ? "English" : "Русский" })
        .getAttribute("aria-checked"),
      "true",
    );
    assert.equal(await sourceItem(copy).count(), 0);
    assert.equal(await page.getByRole("menuitem", { name: copy.visibility.title }).count(), 0);
    await page.keyboard.press("Escape");
    await action
      .getByRole("link", { name: index ? copy.track.continue : copy.track.startLearning })
      .click();
    await page.waitForURL(
      origin + prefix + "/lessons/" + lessons[index].id + "?track=" + track.slug,
    );
    await page.getByRole("heading", { name: lessons[index].title, exact: true }).waitFor();
  }

  await signIn("invite-author");
  for (const lesson of lessons.slice(6)) await author.markLessonRead(lesson.id);
  for (const width of [1440, 390]) {
    await setup(width, "light");
    await visit(base);
    await action.getByRole("heading", { name: ru.track.allRead }).waitFor();
    await action.getByText("Осталась 1 задача").waitFor();
    await action.getByText("Прочитано тем: 8 из 8").waitFor();
    await action.getByText(/^100\s*%$/).waitFor();
    const progress = action.getByRole("progressbar");
    assert.equal(await progress.getAttribute("aria-valuenow"), String(lessons.length));
    assert.equal(await progress.getAttribute("aria-valuemax"), String(lessons.length));
    const practice = action.getByRole("link", { name: ru.track.openPractice });
    assert.equal(await practice.count(), 1);
    assert.equal(await practice.getAttribute("href"), base + "/exercises");
    assert.equal(await action.locator(".s-button--primary").count(), 1);
    assert.equal(await main.locator(".s-course__state.is-complete").count(), topics.length);
    await capture("finished-" + width);
    const last = main.locator(".s-course__row").last();
    await last.press("Enter");
    await main
      .locator(".s-lessons__row")
      .filter({ hasText: lessons.at(-1).title })
      .waitFor();
    await practice.click();
    await main.locator(".s-practice-next a").waitFor();
    await capture("exercises-" + width);
  }
  const longTitle = track.title + " · " + "async".repeat(28);
  await author.updateTrack(track.id, { title: longTitle });
  await author.setTrackVisibility(track.id, "private", false);
  for (const width of [390, 768, 1440]) {
    await setup(width, "light");
    await visit(base);
    await main.getByRole("heading", { name: longTitle }).waitFor();
    await fit();
    await tab("codes").click();
    await active("codes");
    await fit();
  }
  const empty = await author.createTrack("Draft without invitations");
  for (const { prefix, copy } of [
    { prefix: "/ru", copy: ru },
    { prefix: "", copy: en },
  ]) {
    const programme = prefix + "/tracks/" + empty.slug;
    await visit(programme + "/exercises");
    const back = main.locator(".s-empty__actions").getByRole("link", {
      name: copy.track.backToProgramme,
      exact: true,
    });
    assert.equal(await back.getAttribute("href"), programme);
    await back.click();
    await page.waitForURL(origin + programme);
    await main.getByText(copy.track.empty).waitFor();
  }
  await visit("/tracks/" + empty.slug);
  await active("track", en);
  assert.equal(await tab("codes", en).count(), 0);
  await main.getByText(en.track.empty).waitFor();
  assert.equal(
    await main.locator('.s-track-nav__links a[href$="/exercises"],.s-track-exercises').count(),
    0,
  );
  await sourceMenu(en, en.trackLanguage.english);
  await openEditor(en);
  await editor(en).click();
  await page.getByRole("option", { name: en.trackLanguage.russian }).click();
  await page.getByRole("button", { name: en.trackLanguage.save }).click();
  await focused(actions(en));
  assert.equal((await author.getTrack(empty.id)).language, "ru");
  await visit("/tracks/" + empty.slug);
  await sourceMenu(en, en.trackLanguage.russian);
  await page.keyboard.press("Escape");
  await focused(actions(en));
  const draftTopic = await author.upsertTopic({ slug: "draft/no-lessons", title: "Empty Topic" });
  await author.attachTopics(empty.id, [draftTopic.slug]);
  await visit("/tracks/" + empty.slug);
  await action.getByText(en.track.awaitingAuthor).waitFor();
  assert.equal(await action.getByRole("link").count(), 0);
}
