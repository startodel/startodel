import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { tracks as contourTracks } from "./lab/tracks.mjs";
import { sidebarProgressFixture } from "./sidebar-progress.ts";

async function checkPracticeTurns({ page, questions, locale, shot }) {
  const { review, quiz } = locale === "ru" ? ru : en;
  const form = page.locator("form.s-quiz");
  const field = form.locator("fieldset");
  const prompts = [];
  async function capture(state) {
    for (const width of locale === "ru" ? [1440, 390] : [1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(`practice-reask-${state}-${locale}-${width}`);
      if (width === 1440 && (state === "answering" || state === "result"))
        await shot(`quiz-signals-practice-${state}-${locale}-${width}`);
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  for (let turn = 0; turn < 5; turn++) {
    await field.locator(".s-quiz__text").waitFor();
    assert.equal(await field.count(), 1);
    const prompt = await field.locator(".s-quiz__text").innerText();
    const q = questions.find((q) => q.prompt === prompt || q.variants[0].prompt === prompt);
    assert.ok(q, prompt);
    if (turn < 3) {
      assert.equal(q.prompt, prompt);
      assert.ok(!prompts.includes(q));
      prompts.push(q);
    } else {
      assert.equal(q, prompts[turn - 3]);
      assert.equal(prompt, q.variants[0].prompt);
    }
    if (turn === 3) await capture("variant");
    const unknown = turn === 1 || turn === 4;
    const choice = unknown
      ? quiz.unknown
      : q.options[turn === 0 ? (q.correctIndex + 1) % q.options.length : q.correctIndex];
    await field.getByRole("radio", { name: choice, exact: true }).press("Space");
    if (unknown) assert.equal(await field.getByRole("group", { name: quiz.confidence }).count(), 0);
    else await field.getByRole("button", { name: quiz.sure, exact: true }).press("Enter");
    if (!turn) await capture("answering");
    await form.getByRole("button", { name: review.checkAnswer }).press("Enter");
    await field.locator(".s-quiz__feedback").getByText(q.explanation, { exact: true }).waitFor();
    await field
      .locator(".is-correct .s-quiz__option-text")
      .getByText(q.options[q.correctIndex], { exact: true })
      .waitFor();
    if (!turn) {
      assert.ok((await field.locator(".s-quiz__outcome").textContent()).includes(quiz.wrong));
      await capture("feedback");
    }
    await form
      .getByRole("button", { name: turn === 4 ? review.submit : review.nextQuestion, exact: true })
      .press("Enter");
  }
  await page.locator(".outcome__title").waitFor();
  assert.equal(await field.count(), 3);
  assert.match(await page.locator(".outcome__title").innerText(), /1 (of|из) 3/);
  await page
    .getByText(locale === "ru" ? "При повторе исправлен 1 ответ" : "1 fixed on re-ask", {
      exact: true,
    })
    .waitFor();
  await form.getByText(review.reaskRight, { exact: true }).waitFor();
  await form.getByText(review.reaskMissed, { exact: true }).waitFor();
  await capture("result");
}

export async function checkQuizSignals({ page, owner, visit, shot }) {
  await owner.updateProfile({ onboardedAt: new Date() });
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const track of contourTracks) {
    const locale = track.language;
    const messages = locale === "ru" ? ru.quiz : en.quiz;
    const prefix = locale === "ru" ? "/ru" : "";
    const [elevation, gradient, ascent] = track.topics;
    const interval = elevation.blocks.find((b) => b.type === "quiz").questions[0];
    const slope = gradient.blocks.find((b) => b.type === "exercise");
    const climb = ascent.blocks.find((b) => b.type === "exercise");
    const variants =
      locale === "ru"
        ? [
            "Отметка на карте равна 120 м. Какова высота через две горизонтали вверх при сечении 10 м?",
            "Две тропы поднимаются на 40 м. Какова длина на карте у более крутой тропы?",
            "Сколько метров набрано за весь путь, если считать только участки подъёма?",
          ]
        : [
            "A benchmark reads 120 m. What elevation is two contour lines uphill at a 10 m interval?",
            "Two routes gain 40 m. Which horizontal distance belongs to the gentler route?",
            "How much climbing would a hiker log if only the uphill legs count?",
          ];
    const questions = [
      interval,
      {
        prompt: slope.prompt,
        options: ["200 m", "400 m"],
        correctIndex: locale === "ru" ? 0 : 1,
        explanation: slope.solution,
      },
      {
        prompt: climb.prompt,
        code: { language: "text", source: "100 → 140 → 120 → 150 → 130 (m)" },
        options: ["50 m", "70 m", "90 m"],
        correctIndex: 1,
        explanation: climb.solution,
      },
    ].map((q, i) => ({ ...q, variants: [{ prompt: variants[i] }] }));
    const topic = await owner.upsertTopic({
      slug: "quiz-signals-" + locale,
      title: track.title,
      language: locale,
    });
    const lesson = await owner.createLesson({
      topicId: topic.id,
      title: elevation.lesson,
      language: locale,
      blocks: [{ type: "quiz", id: "contours", questions }],
    });
    await owner.markLessonRead(lesson.id);
    for (const [kind, path] of [
      ["lesson", "/lessons/" + lesson.id],
      ["practice", "/reviews/" + topic.id + "/practice"],
    ]) {
      await visit(prefix + path);
      if (kind === "practice") {
        await checkPracticeTurns({ page, questions, locale, shot });
        continue;
      }
      const quiz = page.locator("form.s-quiz");
      const fields = questions.map((q) =>
        quiz
          .locator("fieldset")
          .filter({ has: page.locator("legend").filter({ hasText: q.prompt }) }),
      );
      const [right, wrong, gap] = fields;
      for (const [i, field] of fields.entries()) {
        const radios = field.getByRole("radio");
        assert.equal(await radios.count(), questions[i].options.length + 1);
        const last = field.locator(".s-quiz__option").last();
        assert.equal(await last.locator(".s-quiz__option-text").innerText(), messages.unknown);
        assert.equal(
          await last.locator(".s-quiz__letter").innerText(),
          String.fromCharCode(65 + questions[i].options.length),
        );
      }
      const submit = quiz.locator('button[type="submit"]');
      const unknown = gap.getByRole("radio", { name: messages.unknown, exact: true });
      const confidence = (field, level) =>
        field.getByRole("button", { name: messages[level], exact: true });
      await right
        .getByRole("radio", { name: interval.options[interval.correctIndex], exact: true })
        .press("Space");
      await confidence(right, "unsure").press("Enter");
      await wrong
        .getByRole("radio", {
          name: questions[1].options[1 - questions[1].correctIndex],
          exact: true,
        })
        .press("Space");
      await confidence(wrong, "sure").press("Space");
      assert.ok(await submit.isDisabled());

      const firstChoice = gap.getByRole("radio").first();
      await firstChoice.press("Space");
      await confidence(gap, "sure").press("Enter");
      await firstChoice.press("ArrowLeft");
      assert.ok(await unknown.isChecked());
      assert.equal(await gap.getByRole("group", { name: messages.confidence }).count(), 0);
      await unknown.press("ArrowRight");
      assert.ok(await firstChoice.isChecked());
      assert.equal(await confidence(gap, "sure").getAttribute("aria-pressed"), "false");
      await unknown.press("Space");
      assert.ok(await unknown.isChecked());
      assert.equal(await gap.getByRole("radio", { checked: true }).count(), 1);
      assert.ok(await submit.isEnabled());

      async function capture(state) {
        const size = page.viewportSize();
        const widths = locale === "ru" && kind === "lesson" ? [1440, 390] : [1440];
        for (const width of widths) {
          await page.setViewportSize({ width, height: size.height });
          const height = await page.evaluate(() => document.documentElement.scrollHeight);
          // Frame all answers between the fixed navigation bars.
          await page.setViewportSize({ width, height });
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          await shot(`quiz-signals-${kind}-${state}-${locale}-${width}`, { fullPage: false });
        }
        await page.setViewportSize(size);
      }
      await capture("answering");
      await submit.press("Enter");
      await gap.locator(".s-quiz__outcome").getByText(messages.unknown).waitFor();
      assert.equal(await quiz.locator("fieldset.is-wrong").count(), 1);
      assert.equal(await quiz.locator("fieldset.is-correct").count(), 1);
      assert.equal(await gap.locator(".s-quiz__option.is-wrong").count(), 0);
      assert.ok(await unknown.isChecked());
      assert.ok(await unknown.isDisabled());
      await gap
        .locator(".s-quiz__option.is-correct")
        .getByText(questions[2].options[questions[2].correctIndex], { exact: true })
        .waitFor();
      await right.getByText(messages.unsure, { exact: true }).waitFor();
      await wrong.getByText(messages.sure, { exact: true }).waitFor();
      await gap.getByText(climb.solution, { exact: true }).waitFor();
      await capture("result");
      await quiz.getByRole("button", { name: messages.retry }).press("Enter");
      await submit.waitFor();
      assert.ok(await submit.isDisabled());
      assert.equal(await quiz.locator('input:checked, [aria-pressed="true"]').count(), 0);
    }
  }
}

export async function checkSidebarProgress(page, owner, origin) {
  const { track, last } = await sidebarProgressFixture(owner);
  await page.goto(origin + "/ru/lessons/" + last.id);
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  const railTrack = page.locator(".s-rail").getByRole("link", { name: new RegExp(track.title) });
  await railTrack.getByText("0%", { exact: true }).waitFor();
  const documentStart = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole("button", { name: "Отметить как пройденный" }).click();
  await page.getByRole("status").getByText("Урок пройден", { exact: true }).waitFor();
  await railTrack.getByText("11%", { exact: true }).waitFor({ timeout: 5000 });
  assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
}

const starter = "function Counter() {\n  const count = 0;\n  return <b>{count}</b>;\n}";

export async function checkLessonInteractions({ page, owner, visit, shot }) {
  for (const locale of ["en", "ru"]) {
    const ru = locale === "ru";
    const [topic] = await owner.upsertTopics([
      { slug: "counter-" + locale, title: ru ? "Счётчик" : "Counter" },
    ]);
    const questions = [
      {
        prompt: ru
          ? "Что отобразит счётчик при первом рендере?"
          : "What does the counter show on its first render?",
        options: ["0", "1", "2"],
        correctIndex: 0,
      },
      {
        prompt: ru
          ? "Какой хук сохранит значение между рендерами?"
          : "Which hook keeps the count between renders?",
        options: ["useState", "useEffect", "useMemo"],
        correctIndex: 0,
      },
    ];
    const term = ru ? "рендер" : "render";
    const definition = ru
      ? "Построение представления компонента."
      : "Producing a view of the component.";
    const lesson = await owner.createLesson({
      topicId: topic.id,
      title: ru ? "Первый рендер" : "First render",
      terms: [{ id: "render", term, definition }],
      blocks: [
        {
          id: "intro",
          type: "theory",
          markdown: ru
            ? "Первый рендер создаёт представление. Следующий рендер обновляет его."
            : "The first render creates the view. A later render updates it.",
        },
        {
          id: "counter",
          type: "exercise",
          prompt:
            (ru ? "Измените начальное значение счётчика." : "Change the counter’s initial value.") +
            "\n\n```jsx\n" +
            starter +
            "\n```",
          hints: [ru ? "Найдите переменную count." : "Find the count variable."],
          solution: "const count = 1;",
        },
        { id: "state", type: "quiz", questions },
      ],
    });
    const next = await owner.createLesson({
      topicId: topic.id,
      title: ru ? "Обновление состояния" : "Updating state",
    });
    const prefix = ru ? "/ru" : "";
    const path = prefix + "/lessons/" + lesson.id;
    const exercise = page.locator(".s-exercise");
    const editor = exercise.getByRole("textbox", {
      name: ru ? "Редактор задачи" : "Exercise editor",
    });
    const reset = exercise.getByRole("button", { name: ru ? "Сбросить" : "Reset" });
    const readBuffer = async () => (await editor.locator(".cm-line").allTextContents()).join("\n");
    const quiz = page.locator(".s-quiz");
    const footer = page.locator(".lesson__end");
    const mark = footer.getByRole("button", {
      name: ru ? "Отметить как пройденный" : "Mark as read",
    });
    const status = footer.getByRole("status");
    const readLabel = ru ? "Урок пройден" : "Marked as read";
    const forwardName = (ru ? "У02 " : "L02 ") + next.title;
    // An unread Lesson renders the next action as a button. It marks this Lesson read, then leaves.
    const forwardButton = footer.getByRole("button", { name: forwardName });

    // Inspect the server response before hydration, including its escaping of JSX.
    const html = await (await page.request.get(new URL(path, page.url()).href)).text();
    assert.match(
      html,
      /<pre[^>]*class="s-editor__fallback"[^>]*>function Counter\(\) \{[\s\S]*?&lt;b&gt;\{count\}&lt;\/b&gt;;/,
    );

    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await visit(path);
      await editor.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const capture = async (name, locator) => {
        await page.mouse.move(0, 0);
        await shot(`lesson-${name}-${locale}-${width}`, { locator });
      };
      const trigger = page.getByRole("button", {
        name: ru ? "Показать определение термина «рендер»" : "Show definition of render",
      });
      assert.equal(await trigger.count(), 1);
      assert.equal(await trigger.textContent(), term);
      assert.equal(
        await trigger.evaluate((el) => el.previousSibling?.textContent),
        ru ? "Первый " : "The first ",
      );
      await page
        .getByRole("region", { name: ru ? "Термины" : "Terms", exact: true })
        .getByText(definition)
        .waitFor();
      await trigger.focus();
      for (const key of ["Enter", "Space"]) {
        await trigger.press(key);
        const dialog = page.getByRole("dialog");
        await dialog.getByText(definition, { exact: false }).waitFor();
        if (key === "Enter") await shot(`lesson-term-${locale}-${width}`, { fullPage: false });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await page.waitForFunction(
          (element) => document.activeElement === element,
          await trigger.elementHandle(),
        );
      }
      assert.equal(await exercise.locator("pre").count(), 0);
      assert.equal(await readBuffer(), starter);
      assert.ok(await reset.isDisabled());
      await capture("editor-default", exercise);
      await editor.press("Control+Home");
      await editor.press("ArrowDown");
      await editor.press("End");
      await editor.press("ArrowLeft");
      await editor.press("Backspace");
      await page.keyboard.insertText("1");
      const edited = starter.replace("= 0", "= 1");
      assert.equal(await readBuffer(), edited);
      assert.ok(await reset.isEnabled());
      await capture("editor-edited", exercise);
      await visit(path);
      await editor.waitFor();
      assert.equal(await readBuffer(), edited);
      await reset.click();
      assert.equal(await readBuffer(), starter);
      assert.ok(await reset.isDisabled());
      assert.equal(
        await page.evaluate(
          (key) => localStorage.getItem(key),
          "startodel:exercise:" + lesson.id + ":counter",
        ),
        null,
      );
      await capture("editor-reset", exercise);

      const gaps = [];
      for (const [i, q] of questions.entries()) {
        const group = quiz.getByRole("group", { name: `0${i + 1} ${q.prompt}` });
        assert.equal(await group.getByRole("radio").count(), q.options.length + 1);
        const legend = group.locator("legend");
        const options = group.locator(".s-quiz__options");
        const promptBounds = await legend.boundingBox();
        gaps.push((await options.boundingBox()).y - promptBounds.y - promptBounds.height);
        assert.equal(await legend.evaluate((el) => getComputedStyle(el).alignItems), "baseline");
      }
      assert.ok(
        gaps[0] > 0 && Math.abs(gaps[0] - gaps[1]) <= 1,
        "Both legends have the same gap above their options",
      );
      await capture("quiz-alignment", quiz);
      assert.ok(await mark.isEnabled());
      assert.equal(await footer.locator(".s-button--primary").count(), 1);
      const navBox = await footer.getByRole("navigation").boundingBox();
      const nextBox = await forwardButton.boundingBox();
      assert.ok(Math.abs(navBox.x + navBox.width - nextBox.x - nextBox.width) <= 1);
      assert.equal(await status.count(), 0);
      assert.equal(await forwardButton.evaluate((el) => el.tagName), "BUTTON");
      assert.match(await forwardButton.getAttribute("class"), /s-button--primary/);
      assert.equal(await footer.getByRole("link", { name: forwardName }).count(), 0);
      await capture("footer-unread", footer);
    }

    const readUrl = new URL("/api/lessons/" + lesson.id + "/read", page.url()).href;
    const [read] = await Promise.all([
      page.waitForResponse(
        (response) => response.url() === readUrl && response.request().method() === "POST",
      ),
      page.waitForURL((url) => url.pathname === prefix + "/lessons/" + next.id),
      forwardButton.click(),
    ]);
    assert.ok(read.ok());
    await visit(path);
    const forward = footer.getByRole("link", { name: forwardName });
    assert.equal(await status.count(), 1);
    assert.equal(await footer.getByRole("button").count(), 0);
    assert.ok(await status.getByText(readLabel, { exact: true }).isVisible());
    assert.match(await forward.getAttribute("class"), /s-button--primary/);
    assert.ok((await forward.getAttribute("href")).startsWith(prefix + "/lessons/" + next.id));
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await shot(`lesson-footer-read-${locale}-${width}`, { locator: footer });
    }
  }
}

export async function checkTopicCompletion({ page, owner, visit, shot }) {
  await owner.updateProfile({ onboardedAt: new Date() });
  const track = await owner.createTrack({ title: "Как устроена очередь событий", language: "ru" });
  const [delivery, events] = await owner.upsertTopics([
    { slug: "delivery", title: "Доставка сообщений" },
    { slug: "events", title: "Очередь событий" },
  ]);
  await owner.attachTopics(track.id, [events.slug, delivery.slug]);
  await owner.addEdge(events.id, delivery.id);
  const lesson = await owner.createLesson({
    topicId: events.id,
    title: "Порядок событий",
    blocks: [
      { type: "theory", markdown: "Задачи в очереди выполняются в порядке поступления." },
      {
        id: "q",
        type: "quiz",
        questions: [
          {
            prompt: "Какой элемент появится первым?",
            options: ["Первый добавленный", "Последний добавленный"],
            correctIndex: 0,
          },
          { prompt: "Как обозначают этот порядок?", options: ["FIFO", "LIFO"], correctIndex: 0 },
          {
            prompt: "Куда добавляется новое событие?",
            options: ["В конец", "В начало"],
            correctIndex: 0,
          },
        ],
      },
    ],
  });
  const next = await owner.createLesson({
    topicId: delivery.id,
    title: "Получение сообщения",
    blocks: [{ type: "theory", markdown: "Получатель обрабатывает сообщения из очереди." }],
  });
  await owner.recordQuizAttempt(lesson.id, "q", [0, 0, 1], "ui");
  const lessonPath = (id) => "/ru/lessons/" + id + "?track=" + track.slug;
  await visit(lessonPath(lesson.id));
  const quiz = page.locator(".s-quiz");
  await quiz.getByRole("button", { name: "Пройти ещё раз" }).waitFor();
  assert.match(await quiz.locator(".s-quiz__score").innerText(), /2.*3/);
  const footer = page.locator(".lesson-end");
  await footer.locator("button.s-button--primary").click();
  await page.getByText("Открыта: " + delivery.title, { exact: true }).waitFor();
  await footer.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await shot("lesson-topic-completed", { fullPage: false });
  assert.equal(
    await footer.getByRole("link", { name: "Продолжить" }).getAttribute("href"),
    lessonPath(next.id),
  );
  for (const prefix of ["", "/ru"]) {
    const ru = !!prefix;
    const gloss = ru
      ? "Уровень 1 — за чтение всех уроков темы. Результаты тестов или задач могут повысить его до 2."
      : "Reading every Lesson earns level 1. Quiz or Exercise results can raise it to 2.";
    await visit(prefix + "/topics/" + events.id);
    assert.ok(await page.getByText(gloss, { exact: true }).isVisible());
    await visit(prefix + "/tracks/" + track.slug + "?topic=" + events.id);
    const header = page.locator(".s-page-header");
    assert.ok(
      await header.getByText(ru ? "Пройдено 1 из 2" : "Topics completed: 1 of 2").isVisible(),
    );
    assert.ok(await header.getByText(ru ? /Освоено \(уровень/ : /Mastered \(level/).isHidden());
    const complete = ru ? "пройдена" : "completed";
    const node = page.locator(".s-part").filter({ hasText: events.title });
    await node.getByText(complete, { exact: true }).waitFor();
    const topic = page.locator(".s-topic");
    assert.ok(await topic.getByText(gloss, { exact: true }).isVisible());
    assert.ok(await topic.getByText(complete, { exact: true }).isVisible());
  }
  await visit("/ru/tracks/" + track.slug);
  const go = page.getByRole("link", { name: "Продолжить", exact: true });
  assert.equal(await go.getAttribute("href"), lessonPath(next.id));
  await shot("track-header-topic-unlocked", { fullPage: false });
  await go.click();
  await footer.locator("button.s-button--primary").click();
  await page.getByText("Тема пройдена", { exact: true }).waitFor();
  await footer.locator("a.s-button--primary").click();
  await page.getByText("Трек пройден", { exact: true }).first().waitFor();
  await shot("track-header-finished", { fullPage: false });
  await owner.recordQuizAttempt(lesson.id, "q", [0, 0, 0], "ui");
  await visit("/tracks/" + track.slug);
  assert.ok(
    await page
      .locator(".s-page-header")
      .getByText("Topics completed: 2 of 2", { exact: true })
      .isVisible(),
  );
}
