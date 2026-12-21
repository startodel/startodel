import ru from "../i18n/locales/ru.json" with { type: "json" };
import assert from "node:assert/strict";
import { exerciseV2, incrementReport } from "./exercise-v2.ts";
import en from "../i18n/locales/en.json" with { type: "json" };

const source = exerciseV2.steps[0];
const first = {
  ...source,
  instructions: "Fix `inc` so it returns the next integer.",
  files: [
    { path: "inc.js", role: "starter", content: "export function inc(n) {\n  return n;\n}" },
    {
      path: "inc.test.js",
      role: "test",
      content:
        "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { inc } from './inc.js';\ntest('positive', () => assert.equal(inc(2), 3));",
    },
    {
      path: "answer.js",
      role: "solution",
      content: "export function inc(n) {\n  return n + 1;\n}",
    },
    source.files[0],
  ],
  checks: [
    { ...source.checks[1], title: "Returns 3 for an input of 2" },
    {
      ...source.checks[0],
      title: "Works with negative integers",
      onFail: "Move one place to the right on the number line, even below zero.",
    },
  ],
  hints: [
    { tier: "nudge", text: "Compare the input and output in the example." },
    { tier: "concept", text: "Use the `+` operator to move forward by one." },
  ],
  explanation: "Adding one gives the next integer for positive and negative inputs alike.",
};
const exercise = {
  ...exerciseV2,
  introduction: "Practise using arithmetic operators in a pure function.",
  statement: {
    ...exerciseV2.statement,
    goal: "Find the next integer",
    requirements: ["Return a number from `inc(n)`."],
    constraints: ["Keep the input unchanged."],
  },
  steps: [
    first,
    { ...first, id: "second", instructions: "Rewrite the function as an arrow function." },
  ],
};

export async function checkTrackExercisePage({
  page,
  owner,
  learner,
  visit,
  runner,
  shot,
  locale = "en",
}) {
  const russian = locale === "ru";
  const copy = russian ? ru : en;
  const prefix = russian ? "/ru" : "";
  const track = await owner.createTrack({
    title: russian ? "Целые числа" : "Working with integers",
    language: locale,
  });
  const topic = await owner.upsertTopic({
    slug: "addition-" + locale,
    title: russian ? "Сложение" : "Addition",
    language: locale,
  });
  await owner.attachTopics(track.id, [topic.slug]);
  const lesson = async (title) =>
    owner.createLesson({
      topicId: topic.id,
      title,
      language: locale,
      blocks: [{ type: "theory", markdown: title }],
    });
  const start = await lesson(russian ? "Числовая прямая" : "The number line");
  const next = await lesson(russian ? "Сложение чисел" : "Adding integers");
  const hint = russian ? "Сравните соседние числа." : "Compare two neighbours.";
  const { id: _id, ...body } = exercise;
  body.title = russian ? "Следующее число" : "The next integer";
  body.introduction = russian
    ? "Счётчик пропускает шаг. Сравните вход и выход функции, чтобы найти ошибку."
    : "A counter is stuck. Compare the input and output to find the missing step.";
  body.statement = russian
    ? {
        goal: "Исправьте функцию `inc`, чтобы она возвращала следующее целое число.",
        requirements: ["Верните число для любого целого аргумента."],
        examples: [{ input: "2", output: "3" }],
        constraints: ["Сохраните имя функции."],
        estimatedMinutes: 7,
      }
    : { ...body.statement, goal: "Fix `inc` so it returns the next integer." };
  body.steps = [
    {
      ...first,
      instructions: russian ? "Измените файл `inc.js`." : "Edit `inc.js`.",
      hints: [
        { tier: "nudge", text: hint + "\n\n```js\nconst numbers = [1, 2, 3];\n```" },
        first.hints[1],
      ],
      checks: russian
        ? [
            { ...first.checks[0], title: "Возвращает 3 при вводе 2" },
            {
              ...first.checks[1],
              title: "Принимает отрицательные числа",
              onFail: "Сдвиньтесь вправо на одно деление.",
            },
          ]
        : first.checks,
    },
  ];
  const open = await owner.createTrackExercise(track.id, { body, unlockedBy: [start.id] });
  const lockedTitle = russian ? "Сумма двух чисел" : "Add two integers";
  await owner.createTrackExercise(track.id, {
    body: { ...body, title: lockedTitle },
    unlockedBy: [start.id, next.id],
  });
  // A full programme makes the distance to the old bottom-of-page list realistic.
  let previous = topic;
  for (const [index, title] of (russian
    ? ["Вычитание", "Умножение", "Деление с остатком"]
    : ["Subtraction", "Multiplication", "Division with remainders"]
  ).entries()) {
    const section = await owner.upsertTopic({
      slug: "integers-" + locale + "-" + index,
      title,
      language: locale,
    });
    await owner.attachTopics(track.id, [section.slug]);
    await owner.addEdge(previous.id, section.id);
    previous = section;
    await owner.createLesson({
      topicId: section.id,
      title,
      language: locale,
      blocks: [{ type: "theory", markdown: title }],
    });
  }
  await owner.setTrackVisibility(track.id, "public", true);
  await learner.enrollTrack(await owner.getPublicHandle(), track.slug);
  await learner.markLessonRead(start.id);
  const capture = async (state) => {
    if (!shot) return;
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    for (const width of [1440, 390]) {
      // Measure with the editor at its maximum height so it cannot grow under the fixed navigation.
      await page.setViewportSize({ width, height: 1440 });
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height });
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await shot(`track-exercise-${locale}-${state}-${width}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  const path = prefix + "/tracks/" + track.slug;
  const practice = path + "/exercises";
  const sections = page.getByRole("navigation", { name: copy.trackPages.label });
  const programmeTab = sections.getByRole("link", { name: copy.track.programme, exact: true });
  const practiceTab = sections.getByRole("link", {
    name: copy.trackProgress.exercises + " · 2",
    exact: true,
  });
  const list = page.locator(".s-track-exercises");
  const openTask = list.getByRole("link", { name: body.title });
  const back = page.locator(".s-track-exercise__head").getByRole("link", { name: track.title });
  for (const width of shot ? [1440, 390] : [390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const frame = async (state) => {
      if (!shot) return;
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(`track-exercise-${locale}-${state}-${width}`, { fullPage: false });
    };
    await visit(path);
    assert.equal(await sections.count(), 1);
    assert.equal(await sections.getByRole("link").count(), 2);
    assert.equal(await programmeTab.getAttribute("aria-current"), "page");
    assert.equal(await practiceTab.getAttribute("href"), practice);
    assert.equal(await list.count(), 0);
    await frame("programme");
    await practiceTab.click();
    await openTask.waitFor();
    assert.equal(new URL(page.url()).pathname, practice);
    assert.equal(await practiceTab.getAttribute("aria-current"), "page");
    assert.equal(await programmeTab.getAttribute("href"), path);
    assert.equal(await page.locator(".s-next-lesson,.s-course").count(), 0);
    const card = list.locator(".s-practice-next");
    const goal = card.locator(".s-muted");
    assert.equal(await goal.innerText(), body.statement.goal.replaceAll("`", ""));
    const action = await openTask.boundingBox();
    const copyBox = await goal.boundingBox();
    assert.ok(action.y > copyBox.y + copyBox.height);
    assert.ok(Math.abs(action.x - copyBox.x) < 1);
    assert.ok(action.y + action.height < 760);
    await frame("practice");
    await openTask.click();
    await back.waitFor();
    assert.equal(new URL(page.url()).pathname, prefix + "/exercises/" + open.id);
    assert.equal(await back.getAttribute("href"), practice);
    await page.locator(".cm-content").first().waitFor({ state: "attached" });
    await frame("exercise");
    await page.goBack();
    await openTask.waitFor();
    await page.goBack();
    await page.locator(".s-next-lesson").waitFor();
    assert.equal(new URL(page.url()).pathname, path);
    await page.goForward();
    await openTask.waitFor();
    await page.goForward();
    await back.waitFor();
    await back.click();
    await openTask.waitFor();
    assert.equal(new URL(page.url()).pathname, practice);
    await frame("return");
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const history = list.locator(".s-practice-history");
  const catalog = list.locator(".s-practice-filter");
  async function selectFilter(label) {
    await catalog.press("Enter");
    await page.getByRole("menuitem").filter({ hasText: label }).press("Enter");
    await page.getByRole("menu").waitFor({ state: "hidden" });
    // Reka returns keyboard focus to the trigger on the next turn after unmount.
    await list.locator(".s-practice-filter:focus-visible").waitFor();
  }
  const catalogRows = list.locator(".s-practice-rows li");
  await openTask.waitFor();
  assert.equal(await list.locator(`a[href="${prefix}/exercises/${open.id}"]`).count(), 1);
  assert.equal(await catalogRows.count(), 1);
  const gate = list.locator("summary").filter({ hasText: lockedTitle });
  await gate.press("Enter");
  assert.ok(await list.getByRole("link", { name: next.title }).isHidden());
  await gate.press("Space");
  await page.keyboard.press("Tab");
  assert.ok(
    await list
      .getByRole("link", { name: next.title })
      .evaluate((el) => el.matches(":focus-visible")),
  );
  assert.equal(await list.getByRole("link", { name: lockedTitle }).count(), 0);
  assert.match(
    await list.getByRole("link", { name: next.title }).getAttribute("href"),
    new RegExp(next.id),
  );
  await capture("list");
  await list.getByRole("link", { name: body.title }).click();
  const editor = page.locator(".cm-content:visible");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await editor.waitFor();
  assert.equal(await editor.getAttribute("contenteditable"), "true");
  assert.ok((await editor.boundingBox()).height > 250);
  const run = button(copy.trackExercise.run);
  await capture("initial");
  const before = runner.requests.length;
  runner.replies.push(incrementReport(false));
  await run.click();
  await page.locator(".s-runner.is-fail").waitFor();
  assert.doesNotMatch(await page.locator("body").innerText(), /private-|SECRET/);
  await capture("failing");
  const clue = body.steps[0].checks[1].onFail;
  await page.locator(".s-runner.is-fail").getByText(clue, { exact: true }).waitFor();
  await page.reload();
  await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
  await page.locator(".s-runner.is-fail").getByText(clue, { exact: true }).waitFor();
  assert.doesNotMatch(await page.locator("body").innerText(), /private-|SECRET/);
  await button(copy.lesson.showHint).click();
  await page.getByText(hint).waitFor();
  await page.locator(".s-exercise-step__hint code span[style]").first().waitFor();
  await capture("hint");
  await button(copy.lesson.solution).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(copy.trackExercise.warning).waitFor();
  await dialog.getByRole("button", { name: copy.common.cancel }).click();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("export function inc(n) {\n  return n + 1;\n}");
  runner.replies.push(incrementReport(true));
  await run.click();
  await page.locator(".s-runner.is-pass").waitFor();
  await page.locator('.cm-content[aria-readonly="true"]').waitFor();
  assert.equal(await run.count(), 0);
  assert.equal(runner.requests.length, before + 2);
  assert.match(
    runner.requests.at(-1).files.find((file) => file.path === "inc.js").content,
    /return n \+ 1/,
  );
  await capture("solved");
  await visit(prefix + "/exercises/" + open.id);
  await page.locator('.cm-content[aria-readonly="true"]').waitFor();
  assert.match(await editor.innerText(), /return n \+ 1/);
  assert.equal(await run.count(), 0);
  await capture("read-only");
  await back.click();
  await list.getByText(copy.trackPractice.noneReady).waitFor();
  const lessonPath = prefix + "/lessons/" + next.id + "?track=" + track.slug;
  assert.equal(await list.locator(".s-practice-next a").getAttribute("href"), lessonPath);
  assert.equal(await list.getByText(body.title, { exact: true }).count(), 0);
  await history.press("Space");
  await list.getByText(copy.trackPractice.solved, { exact: true }).waitFor();
  // A changed prerequisite cannot put a completed exercise back in either queue.
  await owner.updateTrackExercise(open.id, { unlockedBy: [next.id] });
  await visit(practice);
  assert.equal(await list.locator(".s-practice-next a").getAttribute("href"), lessonPath);
  assert.ok((await list.locator(".s-practice-next").innerText()).includes(lockedTitle));
  assert.equal(await list.locator('a[href*="/exercises/"]').count(), 0);
  await selectFilter(copy.trackPractice.available);
  assert.equal(await catalogRows.count(), 0);
  await selectFilter(copy.trackPractice.needsLessons);
  assert.equal(await catalogRows.count(), 1);
  assert.equal(await catalogRows.first().getAttribute("value"), "2");
  await history.press("Enter");
  assert.equal(await catalogRows.count(), 1);
  assert.equal(await catalogRows.first().getAttribute("value"), "1");
  await catalogRows.getByText(copy.trackPractice.solved, { exact: true }).waitFor();
  assert.equal(await catalogRows.locator("a,button,details").count(), 0);
  assert.doesNotMatch(await catalogRows.innerText(), /Решить|Повторить|Retry|Solve exercise/i);
  await capture("relocked");
  await learner.markLessonRead(next.id);
  await visit(practice);
  await list.getByRole("link", { name: lockedTitle }).click();
  await button(copy.lesson.solution).click();
  await dialog.getByRole("button", { name: copy.trackExercise.confirm }).click();
  await page.getByText(copy.trackExercise.helped, { exact: true }).waitFor();
  await page.locator('.cm-content[aria-readonly="true"]').waitFor();
  assert.equal(await run.count(), 0);
  assert.equal(await button(russian ? "Вставить в редактор" : "Insert into editor").count(), 0);
  await back.click();
  await list.getByText(copy.trackExercise.helped, { exact: true }).waitFor();
  await list.getByText(copy.trackPractice.done).waitFor();
  assert.equal(await list.getByRole("link", { name: body.title }).count(), 1);
  await capture("outcomes");
  for (let i = 3; i <= 12; i++) {
    await owner.createTrackExercise(track.id, {
      body: { ...body, title: body.title + " " + i },
      unlockedBy: [start.id],
    });
  }
  const extra = await lesson(russian ? "Слагаемые" : "Addends");
  await owner.createTrackExercise(track.id, {
    body: {
      ...body,
      title: russian
        ? "Восстановите порядок сложения нескольких целых чисел"
        : "Reconstruct the order of addition for several integers",
    },
    unlockedBy: [extra.id],
  });
  await page.setViewportSize({ width: 320, height: 700 });
  const selected = path + "?topic=" + topic.id + "&extra=kept";
  await visit(selected);
  const shortcut = page.locator(".s-next-lesson__practice");
  const [icon, arrow] = await shortcut
    .locator(".s-icon")
    .evaluateAll((icons) => icons.map((el) => el.getBoundingClientRect().top));
  assert.ok(Math.abs(icon - arrow) < 1, "The exercise count and arrow stay together");
  await shortcut.press("Enter");
  const address = new URL(practice, page.url()).href;
  await page.waitForURL(address);
  await page.goBack();
  await page.waitForURL(new URL(selected, address).href);
  await page.goForward();
  await page.waitForURL(address);
  await list.waitFor();
  assert.ok(
    await sections.getByRole("link", { name: copy.trackProgress.exercises + " · 13" }).isVisible(),
  );
  const feature = list.locator(".s-practice-next a");
  assert.equal(await feature.count(), 1);
  assert.equal(await catalogRows.count(), 9);
  assert.equal(await catalogRows.filter({ hasText: body.title + " 3" }).count(), 0);
  assert.equal(await catalogRows.first().getAttribute("value"), "4");
  assert.equal(await list.getByRole("searchbox").count(), 0);
  await selectFilter(copy.trackPractice.available);
  const links = catalogRows.locator("a");
  assert.equal(await links.count(), 10);
  assert.equal(await feature.count(), 0);
  assert.equal(await catalogRows.first().getAttribute("value"), "3");
  const visibleFocus = async (target) => {
    assert.ok(
      await target.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const switcher = document.querySelector(".s-track-exercise__switch");
        return (
          el.matches(":focus-visible") &&
          (!switcher ||
            switcher.contains(el) ||
            box.top >= switcher.getBoundingClientRect().bottom) &&
          box.top >= document.querySelector(".s-topbar").getBoundingClientRect().bottom &&
          box.bottom <= document.querySelector(".s-shell__tabs").getBoundingClientRect().top
        );
      }),
    );
  };
  await links.nth(1).focus();
  await visibleFocus(links.nth(1));
  await page.keyboard.press("Tab");
  await visibleFocus(links.nth(2));
  await selectFilter(copy.trackPractice.needsLessons);
  const number = list.locator('.s-practice-rows li[value="13"] .s-label').first();
  assert.ok(
    await number.evaluate(
      (el) => el.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
    ),
  );
  await programmeTab.press("Enter");
  await page.waitForURL(new URL(path, address).href);
  await shortcut.press("Enter");
  await page.waitForURL(address);
  await selectFilter(copy.trackPractice.every);
  assert.equal(await catalogRows.count(), 10);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // A long outcome must not compete with the title for space on a phone.
  const headers = catalogRows.locator(".s-practice-row");
  assert.ok(
    await headers.evaluateAll((rows) =>
      rows.every((row) => {
        const [, title, status] = Array.from(row.children, (el) => el.getBoundingClientRect());
        return status.top >= title.bottom && Math.abs(status.left - title.left) < 1;
      }),
    ),
  );
  await list.getByRole("button", { name: copy.ui.pageNext }).press("Enter");
  assert.equal(await catalogRows.count(), 3);
  assert.equal(await catalogRows.first().getAttribute("value"), "11");
  // Two available Exercises precede the expanded list of remaining Lessons.
  const surfaces = await list
    .locator(".is-available, details[open]")
    .evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().toJSON()));
  assert.equal(surfaces.length, 3);
  for (let i = 1; i < surfaces.length; i++) {
    assert.ok(surfaces[i].top - surfaces[i - 1].bottom > 1, "Leave space between rounded rows");
  }
  const title = await headers.last().locator("span").nth(1).boundingBox();
  const remaining = await list.locator("details[open] .s-muted").boundingBox();
  assert.ok(Math.abs(title.x - remaining.x) < 1, "Remaining Lessons align with the title");
  const lastPageTask = catalogRows.locator(".s-practice-rows__link").first();
  await lastPageTask.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => scrollY);
  await lastPageTask.press("Enter");
  await back.waitFor();
  await page.goBack();
  await lastPageTask.waitFor();
  assert.ok(await lastPageTask.evaluate((el) => el.matches(":focus-visible")));
  assert.equal(await catalogRows.first().getAttribute("value"), "11");
  await page.waitForFunction((y) => Math.abs(scrollY - y) <= 2, scroll);
  await list.locator(".s-practice-search").press("Enter");
  const search = list.getByRole("searchbox");
  await search.fill(extra.title);
  assert.equal(await catalogRows.first().getAttribute("value"), "13");
  await search.fill("№03");
  assert.equal(await catalogRows.first().getAttribute("value"), "3");
  await history.press("Enter");
  await search.fill("#02");
  assert.equal(await catalogRows.first().getAttribute("value"), "2");
  await programmeTab.press("Enter");
  await page.waitForURL(new URL(path, address).href);
  await page.goBack();
  await search.waitFor();
  assert.equal(await search.inputValue(), "#02");
  assert.equal(await catalogRows.first().getAttribute("value"), "2");
  await catalogRows.locator(".s-practice-rows__link").click();
  await back.click();
  await search.waitFor();
  assert.equal(await search.inputValue(), "#02");
  await search.fill(lockedTitle.toUpperCase());
  await list.getByText(copy.trackExercise.helped, { exact: true }).waitFor();
  assert.equal(await history.getAttribute("aria-pressed"), "true");
  await selectFilter(copy.trackPractice.available);
  await list.getByText(copy.ui.noMatch).waitFor();
  await search.fill("");
  assert.equal(await catalogRows.count(), 10);
  await search.fill("no-such-task");
  await list.getByRole("button", { name: copy.trackPractice.reset }).press("Enter");
  assert.equal(await search.inputValue(), "");
  assert.ok(await search.evaluate((el) => el.matches(":focus-visible")));
  assert.ok((await catalog.innerText()).includes(copy.trackPractice.pending));
  await page.setViewportSize({ width: 1440, height: 900 });
  // One non-code page covers both keyboards and both outcomes without hitting the Runner.
  const key = {
    kind: "answer",
    hints: [
      {
        tier: "nudge",
        text: russian ? "Разделите расстояние на время." : "Divide the distance by the time.",
      },
    ],
    explanation: russian
      ? "Скорость равна отношению пути ко времени."
      : "Speed is the distance divided by time.",
  };
  const problem = await owner.createTrackExercise(track.id, {
    unlockedBy: [start.id],
    body: {
      type: "exercise",
      title: russian ? "Темп прогулки" : "Walking pace",
      difficulty: "easy",
      capstone: false,
      introduction: russian
        ? "За полчаса Анна прошла 1,5 км по набережной."
        : "Anna walks 1.5 km along the river in half an hour.",
      statement: {
        goal: russian ? "Определите среднюю скорость Анны." : "Find Anna’s average speed.",
        estimatedMinutes: 3,
        requirements: [],
        constraints: [],
        examples: [],
      },
      steps: [
        {
          ...key,
          id: "unit",
          mode: "text",
          instructions: russian
            ? "Запишите сокращение для километров в час."
            : "Write an abbreviation for kilometres per hour.",
          acceptedAnswers: russian ? ["км/ч"] : ["km/h", "kph"],
        },
        {
          ...key,
          id: "speed",
          mode: "number",
          instructions: russian
            ? "Сколько километров Анна пройдёт за час с такой скоростью?"
            : "How many kilometres would Anna cover in one hour at this pace?",
          value: 3,
          tolerance: 0,
        },
      ],
    },
  });
  const calls = runner.requests.length;
  await visit(prefix + "/exercises/" + problem.id);
  const field = page.locator(".s-exercise-step input");
  const check = button(copy.exercisePractice.check);
  await field.waitFor();
  assert.equal(await field.getAttribute("inputmode"), "text");
  assert.ok(await check.isDisabled());
  await capture("answer-text");
  await field.fill(russian ? "км" : "km");
  await check.click();
  await page.getByText(copy.exercisePractice.incorrect, { exact: true }).waitFor();
  await field.fill(russian ? "КМ/Ч." : "KM/H.");
  await field.press("Enter");
  await page.getByText(copy.exercisePractice.correct, { exact: true }).waitFor();
  await page.locator(".s-solve__steps button").nth(1).click();
  assert.equal(await field.getAttribute("inputmode"), "decimal");
  await field.fill("2,5");
  await check.click();
  await page.getByText(copy.exercisePractice.incorrect, { exact: true }).waitFor();
  await button(copy.lesson.showHint).click();
  await page.getByText(key.hints[0].text).waitFor();
  await capture("answer-number");
  await field.fill("3,0");
  await check.click();
  await page.getByText(copy.trackExercise.closed, { exact: true }).waitFor();
  assert.equal(await field.isEditable(), false);
  const items = [
    { id: "lake", text: russian ? "Озеро: −8 °C" : "Lake: −8 °C" },
    { id: "bridge", text: russian ? "Мост: −3 °C" : "Bridge: −3 °C" },
    { id: "square", text: russian ? "Площадь: 0 °C" : "Square: 0 °C" },
    { id: "park", text: russian ? "Парк: +2 °C" : "Park: +2 °C" },
  ];
  const sequence = await owner.createTrackExercise(track.id, {
    unlockedBy: [start.id],
    body: {
      type: "exercise",
      title: russian ? "Утро в городе" : "A morning in town",
      difficulty: "easy",
      capstone: false,
      introduction: russian
        ? "Четыре метеостанции измерили температуру воздуха в восемь утра."
        : "Four weather stations measured the air temperature at eight in the morning.",
      statement: {
        goal: russian
          ? "Расположите места от самого холодного к самому тёплому."
          : "Arrange the places from coldest to warmest.",
        estimatedMinutes: 2,
        requirements: [],
        constraints: [],
        examples: [],
      },
      kind: "order",
      items,
      hints: [
        {
          tier: "nudge",
          text: russian ? "Найдите самое маленькое число." : "Find the smallest number.",
        },
      ],
      explanation: russian
        ? "Чем левее число на числовой прямой, тем холоднее."
        : "Further left on the number line means colder.",
    },
  });
  const url = prefix + "/exercises/" + sequence.id;
  await visit(url);
  const rows = page.locator(".s-exercise-step__order li");
  const values = () => rows.locator("span[lang]").allTextContents();
  const control = (row, direction) => rows.nth(row).getByRole("button").nth(direction);
  const keyOrder = items.map((item) => item.text);
  await rows.first().waitFor();
  const initial = await values();
  assert.deepEqual(initial.toSorted(), keyOrder.toSorted());
  assert.notDeepEqual(initial, keyOrder);
  await visit(url);
  assert.deepEqual(await values(), initial);
  await capture("order-initial");

  // Moving to either edge disables the control just used. Reverse via
  // keyboard alone to prove focus followed the item to its enabled control.
  await page.setViewportSize({ width: 390, height: 844 });
  const controls = rows.getByRole("button");
  assert.equal(await controls.count(), 8);
  assert.ok(
    await controls.evaluateAll((buttons) =>
      buttons.every(
        (b) => b.getAttribute("aria-label") && b.offsetWidth >= 44 && b.offsetHeight >= 44,
      ),
    ),
  );
  for (const [from, to, direction] of [
    [1, 0, 0],
    [2, 3, 1],
  ]) {
    await control(from, direction).press("Enter");
    assert.equal((await values())[to], initial[from]);
    assert.ok(await control(to, 1 - direction).evaluate((b) => b === document.activeElement));
    await page.keyboard.press("Enter");
    assert.deepEqual(await values(), initial);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // Pick a move that leaves a real mistake for every learner's initial draw.
  const moved = initial.slice();
  const to =
    keyOrder[0] === initial[1] && keyOrder[1] === initial[2] && keyOrder[2] === initial[0] ? 3 : 2;
  moved.splice(to, 0, ...moved.splice(0, 1));
  await rows.first().dragTo(rows.nth(to));
  assert.deepEqual(await values(), moved);
  await capture("order-moved");
  const count = moved.filter((text, i) => text === keyOrder[i]).length;
  const message = copy.exercisePractice.inPlace
    .replace("{placed}", String(count))
    .replace("{total}", String(items.length));
  await check.click();
  await page.getByText(message, { exact: true }).first().waitFor();
  await capture("order-wrong");
  await visit(url);
  assert.deepEqual(await values(), moved);
  await page.getByText(message, { exact: true }).first().waitFor();
  for (const [to, text] of keyOrder.entries()) {
    for (let from = (await values()).indexOf(text); from > to; from--)
      await control(from, 0).click();
  }
  assert.deepEqual(await values(), keyOrder);
  await check.click();
  await page.getByText(copy.trackExercise.closed, { exact: true }).waitFor();
  assert.equal(await controls.count(), 0);
  assert.equal(await check.count(), 0);
  await capture("order-solved");
  await visit(url);
  assert.deepEqual(await values(), keyOrder);
  assert.equal(await controls.count(), 0);
  assert.equal(runner.requests.length, calls);

  // A runtime belongs to the whole Exercise, even on the two Steps without an editor.
  const stepHeading = russian ? "Поправка" : "Correction";
  const mixed = await owner.createTrackExercise(track.id, {
    unlockedBy: [start.id],
    body: {
      ...body,
      title: russian ? "На градус теплее" : "One degree warmer",
      statement: {
        ...body.statement,
        examples: [
          { input: "2", output: "3" },
          { input: "-1", output: "0" },
        ],
      },
      steps: [
        {
          kind: "answer",
          hints: [],
          explanation: russian ? "Ноль плюс один равен одному." : "Zero plus one is one.",
          id: "temperature",
          mode: "number",
          value: 1,
          tolerance: 0,
          instructions: russian ? "Какое число следует за нулём?" : "Which integer follows zero?",
        },
        {
          ...body.steps[0],
          instructions: "### " + stepHeading + "\n\n" + body.steps[0].instructions,
        },
        {
          id: "sort",
          kind: "order",
          items,
          hints: [],
          explanation: russian ? "От −8 °C до +2 °C." : "From −8 °C to +2 °C.",
          instructions: russian ? "Упорядочите температуры." : "Sort the temperatures.",
        },
      ],
    },
  });
  const mixedPath = prefix + "/exercises/" + mixed.id;
  await visit(mixedPath);
  const steps = page.locator(".s-solve__steps button");
  const statement = page.locator(".s-track-exercise__statement");
  const panes = page.locator(".s-track-exercise__switch button");
  const fits = async () =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await field.fill("4");
  assert.ok((await statement.boundingBox()).y < (await field.boundingBox()).y);
  assert.equal(await panes.count(), 0);
  const examples = statement.getByRole("table", { name: copy.exercisePractice.examples });
  assert.equal(await examples.getByRole("columnheader").count(), 2);
  assert.equal(await examples.locator("tbody tr").count(), 2);
  await steps.first().waitFor();
  assert.equal(await steps.first().getAttribute("aria-current"), "step");
  assert.ok((await steps.first().textContent()).includes(copy.exercisePractice.numericAnswer));
  assert.ok((await steps.nth(1).textContent()).includes(stepHeading));
  assert.ok((await steps.nth(2).textContent()).includes(copy.trackExercise.order));
  await steps.nth(1).press("Enter");
  await editor.waitFor();
  assert.ok((await statement.boundingBox()).x < (await editor.boundingBox()).x);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("const draft = 42;");
  await button(copy.lesson.showHint).click();
  await page.getByText(hint).waitFor();
  await capture("mixed-code");

  // CodeMirror restores the selection asynchronously on focus. Let it finish
  // processing each focus change before the next keyboard action.
  const focusedEditor = page.locator(".cm-focused .cm-content:visible");
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await editor.focus();
    await focusedEditor.waitFor();
    await page.keyboard.press("Control+Home");
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowLeft");
    await panes.first().press("Space");
    await statement.waitFor();
    await visibleFocus(panes.first());
    assert.ok(await run.isHidden());
    await fits();
    await panes.last().press("Space");
    await visibleFocus(panes.last());
    await editor.waitFor();
    assert.equal(await editor.textContent(), "const draft = 42;");
    assert.equal(await steps.nth(1).getAttribute("aria-pressed"), "true");
    await fits();
    await steps.nth(2).press("Enter");
    await visibleFocus(steps.nth(2));
    assert.equal(await panes.count(), 0);
    await fits();
    await control(1, 0).press("Enter");
    await visibleFocus(control(0, 1));
    const reordered = await values();
    await steps.first().press("Enter");
    assert.equal(await field.inputValue(), "4");
    await steps.nth(1).press("Enter");
    await visibleFocus(steps.nth(1));
    await page.getByText(hint).waitFor();
    assert.equal(await editor.textContent(), "const draft = 42;");
    await editor.focus();
    await focusedEditor.waitFor();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    await visibleFocus(run);
    await focusedEditor.waitFor({ state: "hidden" });
    await page.keyboard.press("Shift+Tab");
    await focusedEditor.waitFor();
    await page.keyboard.insertText("0");
    assert.equal(await editor.textContent(), "const draft = 420;");
    await page.keyboard.press("Backspace");
    await steps.nth(2).press("Enter");
    assert.deepEqual(await values(), reordered);
    await steps.nth(1).press("Enter");
  }
  await steps.first().press("Enter");
  await field.fill("1");
  await field.press("Enter");
  await page.getByText(copy.exercisePractice.correct, { exact: true }).waitFor();
  await visit(mixedPath);
  await editor.waitFor();
  assert.equal(await editor.textContent(), "const draft = 42;");
  assert.equal(await steps.nth(1).getAttribute("aria-pressed"), "true");
  assert.ok((await steps.first().textContent()).includes(copy.exercisePractice.solved));
  assert.ok((await steps.nth(1).textContent()).includes(copy.trackExercise.currentStep));
  await page.locator(".s-track-exercise__head").getByRole("link", { name: track.title }).click();
  await page.waitForURL(new URL(practice, page.url()).href);
  await page.setViewportSize({ width: 1440, height: 900 });
  assert.equal(runner.requests.length, calls);
  if (!russian)
    await checkExerciseCodeProse({
      page,
      owner,
      trackId: track.id,
      lessonId: start.id,
      body,
      visit,
      shot,
    });
}

async function checkExerciseCodeProse({ page, owner, trackId, lessonId, body, visit, shot }) {
  const fence = (language, code) => ["`".repeat(3) + language, code, "`".repeat(3)].join("\n");
  const js = fence(
    "js",
    'const readings = Array.from({ length: 10 }, (_, index) => ({ index, value: inc(index), unit: "samples" }));',
  );
  const py = fence("python", "def inc(n):\n    return n + 1");
  const sample = await owner.createTrackExercise(trackId, {
    body: {
      ...body,
      title: "Compare increment functions",
      introduction: "Read **both** snippets.\n\n" + js + "\n\n" + py,
      statement: {
        ...body.statement,
        goal: "Compare the **return values**.\n\n" + py,
        requirements: ["Return the result.\n\n" + js],
        constraints: [fence("pseudocode", "return next integer")],
      },
      steps: [
        {
          ...first,
          instructions: "Edit `inc`.\n\n" + py,
          hints: [{ tier: "nudge", text: "Compare the two calls.\n\n" + js }],
          explanation: "Both functions add one.\n\n" + py,
        },
      ],
    },
    unlockedBy: [lessonId],
  });
  const url = new URL(page.url()).origin;
  const context = page.context();
  const [themeCookie] = (await context.cookies(url)).filter((c) => c.name === "startodel-theme");
  const hydration = [];
  const observe = (message) => {
    if (/hydrat(?:e|ion)/i.test(message.text()) && ["warning", "error"].includes(message.type()))
      hydration.push(message.text());
  };
  page.on("console", observe);
  try {
    const statement = page.locator(".s-track-exercise__statement");
    const tokens = 'code span[style*="--shiki-token-"]';
    for (const theme of ["light", "dark"]) {
      await context.addCookies([{ name: "startodel-theme", value: theme, url }]);
      await visit("/exercises/" + sample.id);
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      for (const figure of await statement.locator("figure").all()) {
        if ((await figure.locator("code").textContent()).includes("return next integer")) {
          assert.equal(await figure.locator(tokens).count(), 0);
        } else {
          await figure.locator(tokens).first().waitFor();
        }
      }
      assert.equal(await statement.locator("figure").count(), 5);
      assert.equal(await statement.locator("[data-line]").count(), 0);
      await statement.getByText("return values", { exact: true }).waitFor();
      await page.locator(".s-exercise-step > .s-code-prose").locator(tokens).first().waitFor();
      if (shot) await shot("track-exercise-fenced-statement-" + theme, { locator: statement });
    }
    await page.getByRole("button", { name: en.lesson.showHint, exact: true }).click();
    await page.locator(".s-exercise-step__hint").locator(tokens).first().waitFor();
    await page.getByRole("button", { name: en.lesson.solution, exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: en.trackExercise.confirm }).click();
    await page.locator(".s-exercise-step__help > .s-code-prose").locator(tokens).first().waitFor();
    await page.setViewportSize({ width: 320, height: 700 });
    await page
      .locator(".s-track-exercise__switch button")
      .filter({ hasText: en.trackExercise.statement })
      .click();
    const longCode = statement.locator("pre").first();
    assert.ok(
      await longCode.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
        return el.scrollLeft > 0;
      }),
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (shot) await shot("track-exercise-fenced-statement-320", { fullPage: false });
    assert.deepEqual(hydration, []);
  } finally {
    page.off("console", observe);
    await context.clearCookies({ name: "startodel-theme" });
    if (themeCookie) await context.addCookies([themeCookie]);
    await page.setViewportSize({ width: 1440, height: 900 });
  }
}
