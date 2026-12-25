import assert from "node:assert/strict";
import en from "../i18n/locales/en.json" with { type: "json" };
import ruCopy from "../i18n/locales/ru.json" with { type: "json" };
import { checkAccountLanguage } from "./product-navigation-screenshots.mjs";
import { checkCascade } from "./cascade.mjs";
import { publishTrack } from "./lab/seed.mjs";
import { tracks as contourTracks } from "./lab/tracks.mjs";
import { sidebarProgressFixture } from "./sidebar-progress.ts";

export async function checkLessonDivider(page) {
  const borders = await page
    .locator(".lesson__end")
    .evaluate((footer) =>
      [footer, ...footer.children]
        .map((el) => getComputedStyle(el).borderBlockStartWidth)
        .filter((width) => width !== "0px"),
    );
  assert.deepEqual(borders, ["1px"], "One hairline separates the Lesson from its footer");
}

export async function checkFinalFeedback(row, outcome) {
  const feedback = row.locator(".s-quiz__feedback");
  assert.ok((await feedback.locator(".s-quiz__outcome").innerText()).includes(outcome));
  assert.ok(await feedback.locator(".s-prose").isVisible());
  // Check both edges against sticky navigation as well as the viewport.
  assert.ok(
    await feedback.evaluate((el) => {
      const { left, width, top, bottom } = el.getBoundingClientRect();
      return (
        document.activeElement === el &&
        [top + 1, bottom - 1].every((y) =>
          el.contains(document.elementFromPoint(left + width / 2, y)),
        )
      );
    }),
    "the final outcome and explanation are focused and in view",
  );
}

async function checkQuizTurns({ page, questions, locale, kind, shot }) {
  const { review, quiz } = locale === "ru" ? ruCopy : en;
  const practice = kind === "practice";
  const form = page.locator("form.s-quiz");
  const field = form.locator("fieldset");
  const feedback = field.locator(".s-quiz__feedback");
  const button = (name) => form.getByRole("button", { name, exact: true });
  const sure = button(quiz.submitSure);
  const unsure = button(quiz.submitUnsure);
  const answer = button(quiz.answer);
  const firstTurns = [];
  async function capture(state) {
    const lessonResult = state === "result" && !practice;
    for (const width of locale === "ru" || lessonResult || state === "feedback"
      ? [1440, 390]
      : [1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.setViewportSize({ width, height });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (state === "selected" || state === "unknown") {
        const box = async (button) => {
          const rect = await button.boundingBox();
          const classes = await button.getAttribute("class");
          const minHeight = await button.evaluate((el) =>
            Math.round(parseFloat(getComputedStyle(el).minHeight)),
          );
          return { ...rect, classes, minHeight };
        };
        if (state === "selected") {
          assert.ok((await sure.isEnabled()) && (await unsure.isEnabled()));
          const a = await box(sure),
            b = await box(unsure);
          assert.ok(a.classes.includes("s-button--md"));
          assert.equal(Math.round(a.height), a.minHeight);
          assert.equal(Math.round(b.height), b.minHeight);
          assert.equal(a.minHeight, b.minHeight);
          assert.equal(Math.round(a.width), Math.round(b.width));
          assert.equal(a.y, b.y);
          assert.equal(a.classes, b.classes);
          assert.ok(a.classes.includes("s-button--secondary"));
          assert.ok(!a.classes.includes("s-button--primary"));
        } else {
          assert.ok(await answer.isEnabled());
          const one = await box(answer);
          assert.ok(one.classes.includes("s-button--md"));
          assert.equal(Math.round(one.height), one.minHeight);
          assert.ok(one.classes.includes("s-button--primary"));
          const pairWidth = await form.evaluate((el) => {
            const styles = getComputedStyle(el.querySelector(".s-quiz__actions"));
            return Math.round(parseFloat(styles.width));
          });
          assert.equal(Math.round(one.width), pairWidth);
        }
        const foot = form.locator(".s-quiz__foot");
        assert.equal(await foot.evaluate((el) => getComputedStyle(el).borderTopWidth), "0px");
        if (kind === "lesson")
          await shot(`quiz-buttons-${state}-${locale}-${width}`, { fullPage: false });
      }
      if (["selected", "feedback", "result"].includes(state) && !practice && locale === "en") {
        const scope = lessonResult ? page.locator(".quiz-result") : form;
        const chosen = scope.locator(".s-quiz__option:has(> input:checked)");
        for (const [theme, picked, wrong, right] of [
          ["light", "rgb(247, 235, 223)", "rgb(252, 233, 233)", "rgb(234, 244, 233)"],
          ["dark", "rgb(54, 43, 34)", "rgb(56, 32, 34)", "rgb(29, 48, 36)"],
        ]) {
          await page.emulateMedia({ colorScheme: theme });
          await shot(`lesson-option-${state}-${theme}-${width}`, { locator: scope });
          assert.deepEqual(
            await chosen.evaluateAll((els) =>
              els.map((el) => getComputedStyle(el).backgroundColor),
            ),
            lessonResult ? [wrong, picked, right] : [state === "feedback" ? wrong : picked],
          );
          if (state === "feedback")
            assert.equal(
              await field
                .locator("label.is-correct")
                .evaluate((el) => getComputedStyle(el).backgroundColor),
              right,
            );
        }
        await page.emulateMedia({ colorScheme: null });
      }
      const prefix = state === "variant" ? "practice-reask" : "quiz-flow-" + kind;
      await shot(`${prefix}-${state}-${locale}-${width}`, { fullPage: false });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
  }
  async function focused(locator) {
    assert.ok(await locator.evaluate((el) => document.activeElement === el));
  }
  const rows = field.locator(".s-quiz__option");
  const rowSizes = () =>
    rows.evaluateAll((els) => els.map((el) => [el.offsetWidth, el.offsetHeight]));
  const turns = practice ? 5 : 3;
  for (let turn = 0; turn < turns; turn++) {
    await field.locator("input:enabled").first().waitFor();
    assert.equal(await field.count(), 1);
    const prompt = await field.locator(".s-quiz__text").innerText();
    const q = questions.find((q) => q.prompt === prompt || q.variants[0].prompt === prompt);
    assert.ok(q, prompt);
    if (turn < 3) {
      assert.equal(q.prompt, prompt);
      assert.ok(!firstTurns.includes(q));
      if (!practice) assert.equal(q, questions[turn]);
      firstTurns.push(q);
    } else {
      assert.equal(q, firstTurns[turn - 3]);
      assert.equal(prompt, q.variants[0].prompt);
      if (turn === 3) await capture("variant");
    }
    assert.ok((await sure.isDisabled()) && (await unsure.isDisabled()));
    const gap = field.getByRole("radio").last();
    assert.equal(await field.locator(".s-quiz__option-text").last().innerText(), quiz.unknown);
    const unknown = turn === 1 || turn === 4;
    const choice = q.options[turn === 0 ? (q.correctIndex + 1) % q.options.length : q.correctIndex];
    const option = field.getByRole("radio", { name: choice.text, exact: true });
    const sizes = await rowSizes();
    assert.ok(sizes.every(([, height]) => height >= 44));
    if (!turn) {
      assert.ok(
        await rows.evaluateAll((els) =>
          els.every((el) => {
            const row = getComputedStyle(el);
            const letter = getComputedStyle(el.querySelector(".s-quiz__letter"));
            return (
              row.borderColor === "rgba(0, 0, 0, 0)" &&
              row.backgroundColor !== getComputedStyle(el.closest("form")).backgroundColor &&
              letter.borderWidth === "0px" &&
              letter.boxShadow === "none"
            );
          }),
        ),
      );
    }
    await option.press("Enter");
    assert.ok(await option.isChecked());
    assert.deepEqual(await rowSizes(), sizes);
    assert.ok(await field.locator(".is-picked .s-quiz__letter svg").isVisible());
    assert.equal(
      await option.evaluate((el) => getComputedStyle(el.closest("label")).outlineWidth),
      "2px",
    );
    if (!turn) await capture("selected");
    await gap.press("Space");
    assert.ok(await gap.isChecked());
    assert.equal((await sure.count()) + (await unsure.count()), 0);
    assert.ok(await answer.isEnabled());
    if (unknown && turn === 1) await capture("unknown");
    if (!unknown) await option.press("Space");
    await page.keyboard.press("Tab");
    await focused(unknown ? answer : sure);
    const confident = turn !== 2;
    if (!unknown && !confident) await page.keyboard.press("Tab");
    await focused(unknown ? answer : confident ? sure : unsure);
    await page.keyboard.press(turn % 2 ? "Enter" : "Space");
    if (!practice && turn === turns - 1) break;
    await feedback.getByText(q.explanation, { exact: true }).waitFor();
    const optionFeedback = field.locator(".s-quiz__option-feedback");
    if (!unknown && choice.feedback) {
      assert.equal(await optionFeedback.innerText(), choice.feedback);
      const picked = field.locator("input:checked");
      const descriptions = (await picked.getAttribute("aria-describedby")).split(" ");
      assert.ok(descriptions.includes(await optionFeedback.getAttribute("id")));
      assert.equal(await field.locator("input:not(:checked)[aria-describedby]").count(), 0);
      assert.ok(await optionFeedback.locator("xpath=ancestor::label").locator("input").isChecked());
    } else assert.equal(await optionFeedback.count(), 0);
    await focused(feedback);
    await field
      .locator("label.is-correct .s-quiz__option-text")
      .getByText(q.options[q.correctIndex].text, { exact: true })
      .waitFor();
    if (!unknown)
      await feedback.getByText(confident ? quiz.sure : quiz.unsure, { exact: true }).waitFor();
    if (!turn) await capture("feedback");
    await page.keyboard.press("Tab");
    await focused(button(turn === turns - 1 ? review.submit : review.nextQuestion));
    await page.keyboard.press("Enter");
  }
  const result = practice ? form : page.locator(".quiz-result");
  const retry = result.getByRole("button", { name: quiz.retry, exact: true });
  await retry.waitFor();
  if (practice) {
    assert.equal(await field.count(), 3);
    assert.equal(
      await form.locator(".s-quiz__score").innerText(),
      quiz.score.replace("{correct}", "1").replace("{total}", "3"),
    );
    assert.equal(await form.locator(".is-wrong input:checked").count(), 1);
    assert.equal(await form.locator(".is-unknown input:checked").count(), 1);
    assert.equal(await form.locator(".is-correct input:checked").count(), 1);
    await field.nth(0).getByText(quiz.sure, { exact: true }).waitFor();
    await field.nth(2).getByText(quiz.unsure, { exact: true }).waitFor();
    await page.locator(".outcome__title").waitFor();
    await form.getByText(review.reaskRight, { exact: true }).waitFor();
    await form.getByText(review.reaskMissed, { exact: true }).waitFor();
  } else {
    const score = result.getByRole("heading");
    assert.equal(
      (await score.textContent()).trim(),
      quiz.failedScore.replace("{correct}", "1").replace("{total}", "3"),
    );
    const rows = result.locator(".quiz-result__row");
    assert.equal(await rows.count(), 3);
    const wrong = rows.nth(0).locator(".s-quiz__option.is-wrong:has(> input:checked)");
    const unknown = rows.nth(1).locator(".s-quiz__option.is-unknown:has(> input:checked)");
    const missed = questions[0];
    assert.equal(
      await wrong.locator(".s-quiz__option-text").innerText(),
      missed.options[(missed.correctIndex + 1) % missed.options.length].text,
    );
    assert.equal(await unknown.locator(".s-quiz__option-text").innerText(), quiz.unknown);
    for (const chosen of [wrong, unknown]) {
      assert.ok(await chosen.isVisible());
      assert.equal(await chosen.locator(".s-quiz__mark").textContent(), quiz.yours);
    }
    await checkFinalFeedback(rows.last(), quiz.right);
    assert.equal(await result.locator(".s-quiz__feedback").count(), 1);
    assert.equal(await result.locator("input:enabled").count(), 0);
    assert.match(await retry.getAttribute("class"), /s-button--secondary s-button--md/);
    const summary = rows.last().locator("summary");
    await summary.press("Enter");
    assert.equal(await rows.last().locator("input:visible").count(), 0);
    await summary.press("Enter");
    for (const [i, q] of questions.entries()) {
      const row = rows.nth(i);
      assert.equal(
        await row.locator("label.is-correct .s-quiz__option-text").innerText(),
        q.options[q.correctIndex].text,
      );
      assert.equal(await row.locator("label.is-correct .s-quiz__mark").textContent(), quiz.right);
      const note = row.locator(".quiz-result__note, .s-quiz__feedback");
      assert.equal(await note.locator(".s-prose").innerText(), q.explanation);
      const confidence = i === 0 ? quiz.sure : i === 2 ? quiz.unsure : undefined;
      if (confidence) assert.ok(await note.getByText(confidence, { exact: true }).isVisible());
      else assert.equal(await note.locator("span").count(), 0);
    }
    await page.setViewportSize({ width: 390, height: 900 });
    const text = await rows.nth(2).locator(".quiz-result__text").boundingBox();
    const number = await rows.nth(2).locator(".quiz-result__number").boundingBox();
    const check = await rows.nth(2).getByRole("img", { name: quiz.right }).boundingBox();
    assert.ok(text.height > 40, "the expanded prompt wraps at 390px");
    for (const item of [number, check]) assert.ok(Math.abs(item.y - text.y) < 12);
    const prompt = await rows.first().locator(".s-quiz__text").boundingBox();
    const stepNumber = await rows.first().locator(".s-quiz__number").boundingBox();
    assert.ok(Math.abs(stepNumber.y - prompt.y) < 12);
  }
  await capture("result");
  await retry.press("Enter");
  await sure.waitFor();
  assert.ok(await sure.isDisabled());
  assert.equal(await field.count(), 1);
  assert.equal(await field.locator("input:checked").count(), 0);
}

export async function checkIndependentQuizzes({ page, owner, visit, topicId }) {
  const questions = Array.from({ length: 8 }, (_, i) => ({
    prompt: `What follows ${i}?`,
    options: [{ text: String(i + 1) }, { text: String(i) }],
    correctIndex: 0,
    explanation: `Add one to ${i} to get ${i + 1}.`,
  }));
  const link = "https://startodel.example/topics/" + topicId;
  questions[7].explanation = `Add **one**. [Review counting](${link})`;
  const lesson = await owner.createLesson({
    topicId,
    title: "Two Quiz Blocks",
    blocks: [
      { type: "quiz", id: "first", questions: questions.slice(0, 2) },
      { type: "quiz", id: "second", questions },
    ],
  });
  const path = "/lessons/" + lesson.id;
  const first = page.locator("#lesson-block-first"),
    second = page.locator("#lesson-block-second");
  const button = (block, name) => block.getByRole("button", { name, exact: true });
  async function check(block, choice = 0) {
    await block.getByRole("radio").nth(choice).check();
    await button(block, en.quiz.submitSure).click();
  }
  await visit(path);
  await check(first);
  await first.locator(".s-quiz__feedback").waitFor();
  await visit(path);
  assert.deepEqual(await owner.latestQuizAttempts(lesson.id), []);
  assert.ok(await button(first, en.quiz.submitSure).isDisabled());
  await check(first);
  await button(first, en.review.nextQuestion).click();
  for (let i = 0; i < 7; i++) {
    await check(second);
    await button(second, en.review.nextQuestion).click();
  }
  const endpoint = "**/api/lessons/" + lesson.id + "/quiz/second";
  await page.route(
    endpoint,
    async (route) => {
      assert.equal((await route.fetch()).status(), 200);
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
  await check(second, 1);
  await second.getByRole("alert").getByText(en.quiz.error).waitFor();
  await second
    .locator(".s-quiz__feedback")
    .getByRole("link", { name: "Review counting" })
    .waitFor();
  assert.deepEqual(
    (await owner.latestQuizAttempts(lesson.id)).map((a) => a.blockId),
    ["second"],
  );
  const previous = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 568 });
  await button(second, en.common.retry).press("Enter");
  const passed = second.getByRole("heading", { name: "Passed · 7 of 8", exact: true });
  await passed.waitFor();
  const rows = second.locator("details");
  assert.equal(await rows.count(), 8);
  assert.equal(await second.locator("details[open]").count(), 1);
  await checkFinalFeedback(rows.last(), en.quiz.wrong);
  const explanationLink = rows.last().getByRole("link", { name: "Review counting" });
  assert.equal(await explanationLink.count(), 1);
  assert.equal(await explanationLink.getAttribute("href"), link);
  await page.setViewportSize(previous);
  await rows.first().locator("summary").press("Enter");
  await rows.first().getByText(questions[0].explanation).waitFor();
  const mark = page.locator('a[href="#lesson-block-second"] .s-index__done');
  await mark.waitFor({ state: "attached" });
  assert.deepEqual(
    (await owner.getProgress()).recentQuizAttempts
      .filter((a) => a.lessonId === lesson.id)
      .map((a) => a.blockId),
    ["second"],
  );
  assert.equal(await first.locator(".s-quiz__text").innerText(), questions[1].prompt);
  await page.route(
    "**/api/lessons/" + lesson.id + "/quiz/first",
    async (route) => {
      await owner.updateLesson(lesson.id, { title: "Updated lesson" });
      await route.continue();
    },
    { times: 1 },
  );
  await check(first);
  await first.getByRole("alert").getByText(en.quiz.stale).waitFor();
  assert.deepEqual(
    (await owner.latestQuizAttempts(lesson.id)).map((a) => a.blockId),
    ["second"],
  );
  await button(first, en.quiz.retry).click();
  await first.locator(".s-quiz__text").getByText(questions[0].prompt, { exact: true }).waitFor();
  await visit(path);
  assert.equal((await passed.textContent()).trim(), "Passed · 7 of 8");
  assert.equal(await second.locator("details[open]").count(), 0);
  await rows.last().locator("summary").press("Enter");
  await rows.last().locator(".is-wrong input:checked").waitFor();
  const note = rows.last().locator(".quiz-result__note");
  await note.getByText(en.quiz.sure, { exact: true }).waitFor();
  assert.equal(await note.locator("strong").innerText(), "one");
  assert.ok(await explanationLink.isVisible());
  await mark.waitFor({ state: "attached" });

  // Reordering two correct choices would turn 7/8 into 5/8 if regraded on reload.
  const reordered = questions.map((q, i) =>
    i < 2 ? { ...q, options: [...q.options].reverse(), correctIndex: 1 } : q,
  );
  await owner.updateLesson(lesson.id, {
    blocks: [{ type: "quiz", id: "second", questions: reordered }],
  });
  await owner.markLessonRead(lesson.id);
  await visit(path);
  assert.equal((await second.locator(".quiz-result h3").textContent()).trim(), "Passed · 7 of 8");
  assert.equal(
    await second.locator("details, input, .quiz-result__note, .s-quiz__mark").count(),
    0,
  );
  assert.deepEqual(
    await second.locator(".quiz-result__text").allTextContents(),
    questions.map((q) => q.prompt),
  );
  assert.equal(await mark.count(), 1);
  const status = page.locator(".lesson-end__status");
  assert.ok((await status.innerText()).includes(en.lesson.read));
  assert.ok(!(await status.innerText()).includes(en.lesson.quizPending));

  // A stored score survives a change in the question count, without judging the new prompts.
  const revised = questions.slice(-1);
  await owner.updateLesson(lesson.id, {
    blocks: [{ type: "quiz", id: "second", questions: revised }],
  });
  await visit(path);
  await passed.waitFor();
  assert.deepEqual(
    await second.locator(".quiz-result__text").allTextContents(),
    revised.map((q) => q.prompt),
  );
  assert.equal(await second.locator("details, input, .quiz-result__note").count(), 0);
  await button(second, en.quiz.retry).click();
  await second.getByText(revised[0].prompt, { exact: true }).waitFor();
  const skip = page.getByRole("link", { name: en.nav.skip });
  await page.route(
    endpoint + "/check",
    async (route) => {
      await skip.focus();
      await route.continue();
    },
    { times: 1 },
  );
  await check(second);
  await second.getByRole("heading", { name: "Passed · 1 of 1", exact: true }).waitFor();
  assert.ok(await skip.evaluate((el) => el === document.activeElement));
  assert.ok(await explanationLink.isVisible());
  await button(second, en.quiz.retry).click();
  await check(second, 1);
  await second.getByRole("heading", { name: "Not passed · 0 of 1", exact: true }).waitFor();
  const final = second.locator(".quiz-result__row");
  await checkFinalFeedback(final, en.quiz.wrong);
  await button(second, en.quiz.retry).click();
  assert.equal(await second.locator(".s-quiz__feedback, input:checked").count(), 0);
  await second.getByRole("radio").last().check();
  await button(second, en.quiz.answer).press("Enter");
  await second.getByRole("heading", { name: "Not passed · 0 of 1", exact: true }).waitFor();
  await checkFinalFeedback(final, en.quiz.unknown);
  assert.equal(await final.locator(".is-unknown input:checked").count(), 1);
}

export async function checkQuizSignals({ page, owner, visit, shot }) {
  await owner.updateProfile({ onboardedAt: new Date() });
  // An explicit choice from a previous Lesson overrides the emulated system theme.
  await page.context().clearCookies({ name: "startodel-theme" });
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const track of contourTracks) {
    const locale = track.language;
    const prefix = locale === "ru" ? "/ru" : "";
    const [elevation, gradient, ascent] = track.topics;
    const interval = elevation.blocks.find((b) => b.type === "quiz").questions[0];
    const slope = gradient.task,
      climb = ascent.task;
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
      {
        ...interval,
        options: interval.options.map((option, i) =>
          i === 2
            ? {
                ...option,
                feedback:
                  locale === "ru"
                    ? "30 м соответствуют трём переходам между линиями."
                    : "A 30 m gain would require three contour intervals.",
              }
            : option,
        ),
      },
      {
        prompt: slope.prompt,
        options: [{ text: "200 m" }, { text: "400 m" }],
        correctIndex: locale === "ru" ? 0 : 1,
        explanation: slope.solution,
      },
      {
        prompt: climb.prompt,
        code: { language: "text", source: "100 → 140 → 120 → 150 → 130 (m)" },
        options: [{ text: "50 m" }, { text: "70 m" }, { text: "90 m" }],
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
      if (locale === "en" && kind === "lesson") {
        assert.equal(await page.locator(".s-lang__trigger:visible").count(), 0);
        await checkAccountLanguage(page, en);
        assert.ok(await page.locator(".s-crumbs").count());
      }
      await checkQuizTurns({ page, questions, locale, kind, shot });
    }
    if (locale === "en") await checkIndependentQuizzes({ page, owner, visit, topicId: topic.id });
  }
  await visit("/design/screens/lesson");
  const sample = page.locator("#lesson-block-b06");
  await sample.getByRole("radio", { name: "The timer resets whenever the loop iterates." }).check();
  await sample.getByRole("button", { name: en.quiz.submitSure }).click();
  assert.equal(
    await sample.locator("label.is-wrong .s-quiz__option-feedback").innerText(),
    "The delay keeps counting while the loop runs.",
  );
}

async function checkRailToggle(page, search) {
  const toggle = page.locator(".s-rail__toggle");
  const programme = page.locator(".s-rail .s-programme");
  const address = page.url();
  const focused = () => toggle.evaluate((el) => el === document.activeElement);
  async function state(open) {
    assert.equal(page.url(), address);
    assert.equal(await toggle.getAttribute("aria-expanded"), String(open));
    assert.equal(
      await toggle.getAttribute("aria-label"),
      open ? ruCopy.nav.collapse : ruCopy.nav.expand,
    );
    const controls = await toggle.getAttribute("aria-controls");
    assert.ok(controls);
    assert.ok(
      await programme.evaluate((el, id) => document.getElementById(id)?.contains(el), controls),
    );
    assert.equal(await programme.evaluate((el) => !!el.closest("[inert]")), !open);
    return toggle.evaluate((el) => ({
      glyph: el.querySelector("svg").innerHTML,
      background: getComputedStyle(el).backgroundColor,
    }));
  }

  await page.mouse.move(0, 0);
  const expanded = await state(true);
  const slides = await programme.evaluateHandle((el) => {
    const events = [];
    el.addEventListener("transitionrun", (event) => {
      if (event.target === el && event.propertyName === "translate")
        events.push(event.propertyName);
    });
    return events;
  });
  await toggle.press("Enter");
  const collapsed = await state(false);
  assert.notEqual(collapsed.glyph, expanded.glyph);
  assert.notEqual(collapsed.background, expanded.background);
  assert.ok(await focused());
  await programme.waitFor({ state: "hidden" });
  await page.keyboard.press("Tab");
  assert.ok(await page.locator(".s-rail__nav a:focus").isVisible());
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Space");
  assert.deepEqual(await state(true), expanded);
  await programme.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  assert.deepEqual(await slides.jsonValue(), ["translate", "translate"]);
  assert.equal(await search.inputValue(), "hooks");

  // A click without native button focus leaves focus inside the closing programme.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await search.focus();
  await toggle.evaluate((el) => el.click());
  assert.ok(await focused());
  assert.ok(!(await programme.isVisible()));
  assert.deepEqual(await state(false), collapsed);
  await programme.locator("input").evaluate((el) => el.focus());
  assert.ok(await focused());
  assert.deepEqual(await slides.jsonValue(), ["translate", "translate"]);

  const reload = async () => {
    await page.reload();
    await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  };
  await reload();
  assert.deepEqual(await state(false), collapsed);
  await toggle.press("Space");
  assert.ok(
    await programme.getByRole("button", { name: ruCopy.nav.search, exact: true }).isVisible(),
  );
  assert.equal(await search.count(), 0);
  assert.equal(await programme.evaluate((el) => el.getAnimations().length), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await reload();
  assert.deepEqual(await state(true), expanded);
}

async function checkAccount(page) {
  const { account, theme, themeAuto, themeLight, themeDark, logout } = ruCopy.nav;
  const trigger = page.getByRole("button", { name: account, exact: true });
  await trigger.click();
  const panel = page.getByRole("dialog", { name: account });
  await panel.getByRole("button", { name: logout }).waitFor();
  const group = panel.getByRole("group", { name: theme });
  const choices = group.getByRole("button");
  assert.deepEqual(await choices.allInnerTexts(), [themeAuto, themeLight, themeDark]);
  await page.evaluate(() => document.fonts.ready);
  assert.ok(
    await choices.evaluateAll((buttons) =>
      buttons.every((button) => {
        const label = button.querySelector("span");
        const line = parseFloat(getComputedStyle(button).lineHeight);
        return (
          label && label.offsetHeight <= Math.ceil(line) && button.scrollWidth <= button.clientWidth
        );
      }),
    ),
    "Theme labels should fit on one line",
  );
  const selected = group.getByRole("button", { pressed: true });
  const before = await selected.innerText();
  const next = before === themeDark ? themeLight : themeDark;
  await group.getByRole("button", { name: next }).click();
  assert.equal(await selected.innerText(), next);
  await group.getByRole("button", { name: before }).click();
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "hidden" });
  await page.locator(".s-account:focus").waitFor();
}

export async function checkSidebarProgress(page, owner, origin, shot) {
  const { track, last } = await sidebarProgressFixture(owner);
  await page.goto(origin + "/ru/lessons/" + last.id);
  await page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  const railTrack = page.locator(".s-rail").getByRole("link", { name: new RegExp(track.title) });
  await railTrack.getByText("0%", { exact: true }).waitFor();
  const rail = page.locator(".s-rail .s-programme");
  const ordinal = rail.locator('.s-rail__topic[aria-current="location"] .s-programme__number');
  await ordinal.waitFor();
  assert.match(await ordinal.innerText(), /^0[1-9]$/);
  assert.equal(await rail.locator(".s-mastery").count(), 0);
  assert.equal(await page.locator('.s-rail__nav a[href="/ru/reviews"]').count(), 1);
  assert.equal(await page.locator(".s-rail__topic").count(), 9);
  const selected = page.locator('.s-rail__lesson[aria-current="page"]');
  assert.match(await selected.innerText(), /State/);
  const search = page.getByRole("searchbox", { name: ruCopy.nav.searchProgramme });
  assert.equal(await search.count(), 0);
  await rail.getByRole("button", { name: ruCopy.nav.search, exact: true }).press("Enter");
  await search.fill("hooks");
  assert.equal(await page.locator(".s-rail__topic").count(), 1);
  const link = page.locator(".s-rail__lesson");
  assert.match(await link.innerText(), /Hooks/);
  assert.equal(await link.locator("mark").innerText(), "Hooks");
  await search.press("ArrowDown");
  assert.ok(await link.evaluate((el) => el === document.activeElement));
  await search.focus();
  assert.ok((await link.getAttribute("href")).endsWith("?track=" + track.slug));
  await checkRailToggle(page, search);
  await checkAccount(page);
  assert.ok(await selected.isVisible());
  const previous = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: ruCopy.nav.tracks, exact: true }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: ruCopy.nav.search, exact: true }).press("Enter");
  await panel.getByRole("searchbox").fill("STATE");
  assert.ok(await panel.locator('.s-rail__lesson[aria-current="page"]').isVisible());
  await panel.getByRole("searchbox").press("Escape");
  assert.equal(await panel.getByRole("searchbox").inputValue(), "");
  await panel.getByRole("searchbox").press("Escape");
  await panel.getByRole("button", { name: ruCopy.nav.search, exact: true }).waitFor();
  await shot?.("lesson-programme-ru-390", { fullPage: false });
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "hidden" });
  await checkAccount(page);
  await page.setViewportSize(previous);
  const documentStart = await page.evaluate(() => performance.timeOrigin);
  await page.locator(".lesson-end [data-mark-read]").click();
  await page.getByRole("dialog", { name: ruCopy.lesson.read, exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".lesson-end a.lesson-end__next").click();
  await page.waitForURL((url) => url.pathname !== "/ru/lessons/" + last.id);
  await railTrack.getByText("11%", { exact: true }).waitFor({ timeout: 5000 });
  assert.equal(await page.evaluate(() => performance.timeOrigin), documentStart);
  await page.goBack();
  await page.locator(".lesson-end").getByRole("status").getByText(ruCopy.lesson.read).waitFor();
}

async function walkthrough(owner, ru) {
  const topic = await owner.upsertTopic({
    slug: ru ? "read-ru" : "read-en",
    title: ru ? "Файлы" : "Files",
  });
  const title = ru ? "Как Node.js читает файл" : "How Node.js reads a file";
  const code = [
    "import { readFile } from 'node:fs/promises';",
    "import { path } from './file.mjs';",
    "",
    "function lines(text) {",
    "  return text.trim().split('\\n');",
    "}",
    "",
    "function report(text) {",
    "  const rows = lines(text);",
    "  console.log(rows.length);",
    "  console.log(rows[0]);",
    "}",
    "",
    "const data = await readFile(path, 'utf8');",
    "report(data);",
    "",
    ...Array.from({ length: 18 }, (_, i) => "console.log(lines(data)[" + (i + 1) + "]);"),
    "console.log('" + "x".repeat(160) + "');",
  ].join("\n");
  const notes = [
    {
      line: 1,
      text: ru
        ? "Функция `readFile` из модуля `node:fs/promises` возвращает промис."
        : "The `readFile` function from `node:fs/promises` returns a promise.",
    },
    {
      from: 14,
      to: 15,
      text: ru
        ? "Сначала `await` ждёт, пока Node.js прочитает файл. Затем `report` получает текст в кодировке UTF-8."
        : "First, `await` waits for Node.js to read the file. Then `report` receives the text decoded as UTF-8.",
    },
    ...[24, 25, 26, 27, 28, 29].map((line) => ({
      line,
      text: ru
        ? `Индексы начинаются с нуля. Под индексом ${line - 16} хранится строка ${line - 15} файла.`
        : `Indexes start at zero. Index ${line - 16} selects line ${line - 15} of the file.`,
    })),
  ];
  return owner.createLesson({
    topicId: topic.id,
    title,
    blocks: [
      {
        id: "read",
        type: "code",
        language: "js",
        runtime: "node-26",
        runnable: true,
        mode: "edit-code",
        entry: "read.mjs",
        files: [
          { path: "read.mjs", code, notes },
          {
            path: "file.mjs",
            code: "\n".repeat(24) + "export const path = new URL('./read.mjs', import.meta.url);",
            notes: [{ line: 25, text: ru ? "Путь к файлу." : "The file path." }],
          },
        ],
        explanation: ru
          ? "Проследите, как текст файла попадает в функцию `report`."
          : "Follow the file contents into `report`.",
      },
    ],
  });
}

async function checkCodeNotes({ page, owner, visit, shot }, locale) {
  const ru = locale === "ru";
  const lesson = await walkthrough(owner, ru);
  await visit((ru ? "/ru" : "") + "/lessons/" + lesson.id);
  const trigger = page.locator("#lesson-block-read .s-program__intro button");
  const panel = page.getByRole("dialog", { name: (ru ? ruCopy : en).block.code });
  const pre = panel.locator(".s-code__pre");
  const rail = panel.locator(".s-code__notes");
  const notes = rail.locator("button");
  const position = () =>
    panel.evaluate((el) => [
      scrollY,
      ...[".s-modal__body", "pre", "ol"].map((s) => el.querySelector(s).scrollTop),
    ]);
  const inView = async (target) => {
    assert.ok(
      await target.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return [el.closest("ol,pre"), el.closest(".s-modal__body")].every((pane) => {
          const rect = pane.getBoundingClientRect();
          return box.top >= rect.top - 1 && box.bottom <= rect.bottom + 1;
        });
      }),
      String(target) + " must be visible within its pane and the dialog",
    );
  };
  const visible = (line) => inView(pre.locator(`[data-line="${line}"].is-active`));
  // The viewer has 622 and 606 CSS pixels respectively at 704 and 688.
  for (const [width, theme] of [
    [1440, "light"],
    [1440, "dark"],
    [704, "light"],
    [688, "dark"],
    [390, "light"],
    [390, "dark"],
  ]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.emulateMedia({ colorScheme: theme });
    await trigger.click();
    await pre.locator("span[style]").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await panel.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    const code = await pre.boundingBox();
    const list = await rail.boundingBox();
    const wide = width >= 704;
    if (wide) {
      assert.ok(Math.abs(code.y - list.y) < 1 && code.x + code.width <= list.x);
      for (const pane of [pre, rail])
        assert.ok(
          await pane.evaluate(
            (el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth,
          ),
        );
    } else assert.ok(code.y + code.height <= list.y);
    const initial = await position();
    await notes.nth(1).hover();
    assert.deepEqual(await position(), initial);
    await notes.nth(1).click();
    await page.mouse.move(0, 0);
    await visible(14);
    await visible(15);
    if (width === 1440) assert.deepEqual(await position(), initial);
    await shot(`lesson-read-${locale}-${theme}-${width}`, { fullPage: false });
    await notes.nth(2).focus();
    // Return to the top without moving focus. Enter must follow the anchor on its own.
    await pre.evaluate((el) => (el.scrollTop = 0));
    await page.keyboard.press("Enter");
    await visible(24);
    const marker = pre.locator('[data-line="24"] button');
    if (wide) {
      assert.deepEqual((await position()).slice(0, 2), initial.slice(0, 2));
      await rail.evaluate((el) => (el.scrollTop = el.scrollHeight));
      const before = await position();
      await marker.hover();
      assert.deepEqual(await position(), before);
      await marker.click();
      const after = await position();
      assert.deepEqual(after.slice(0, 3), before.slice(0, 3));
      assert.ok(after[3] < before[3]);
    } else {
      await marker.and(page.locator(":focus")).waitFor();
      await page.keyboard.press("Enter");
      await notes.nth(2).and(page.locator(":focus")).waitFor();
    }
    await inView(notes.nth(2));
    await panel.getByRole("tab", { name: "file.mjs" }).click();
    await visible(25);
    assert.equal(await notes.count(), 1);
    await panel.getByRole("tab", { name: /read\.mjs/ }).click();
    await visible(1);
    assert.equal((await position())[0], initial[0]);
    await page.keyboard.press("Escape");
    await trigger.and(page.locator(":focus")).waitFor();
  }
  await page.emulateMedia({ colorScheme: null });
}

export async function checkCodePanel({ page, owner, visit, shot, runner }) {
  for (const locale of ["en", "ru"]) {
    const ru = locale === "ru";
    const { run } = ru ? ruCopy : en;
    const topic = await owner.upsertTopic({
      slug: "input-" + locale,
      title: ru ? "Ввод данных" : "Reading input",
    });
    const lesson = await owner.createLesson({
      topicId: topic.id,
      title: ru ? "Удвоение числа" : "Doubling a number",
      blocks: [
        {
          id: "double",
          type: "code",
          title: "double.py",
          language: "python",
          runtime: "python-3.15",
          runnable: true,
          mode: "predict-output",
          prediction: ru
            ? "Что выведет программа, если ввести 21?"
            : "What prints if you enter 21?",
          code: "n = int(input())\nprint(n * 2)",
          explanation: ru ? "Программа удваивает число." : "The program doubles the number.",
          notes: [
            {
              line: 1,
              text: ru
                ? "`int` превращает строку в число."
                : "`int` converts the text to a number.",
            },
            { line: 2, text: ru ? "`print` выводит результат." : "`print` displays the result." },
          ],
        },
        {
          id: "next",
          type: "theory",
          markdown: ru ? "Как результат зависит от `n`?" : "How does the result depend on `n`?",
        },
      ],
    });
    const [program, followUp] = lesson.blocks;
    for (const [mode, width] of [
      ["predict-output", 1440],
      ["predict-output", 390],
      ["run-only", 1440],
      ["edit-code", 1440],
    ]) {
      const predict = mode === "predict-output";
      if (!predict) {
        const example = { ...program, mode, prediction: undefined };
        if (mode === "run-only") {
          example.code = "n = 21\nprint(n * 2)";
          example.notes = [
            { line: 1, text: ru ? "Число 21 хранится в `n`." : "`n` holds the number 21." },
            program.notes[1],
          ];
        }
        await owner.updateLesson(lesson.id, { blocks: [example, followUp] });
      }
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await visit((ru ? "/ru" : "") + "/lessons/" + lesson.id);
      const preview = page.locator("#lesson-block-double .s-program__preview");
      const trigger = page
        .locator("#lesson-block-double")
        .getByRole("button", { name: run.tryIt, exact: true });
      const block = page.getByRole("dialog", { name: (ru ? ruCopy : en).block.code });
      const button = (name) => block.getByRole("button", { name, exact: true });
      const capture = async (state) => {
        await page.mouse.move(0, 0);
        await shot(`lesson-code-panel-${locale}-${state}-${width}`, { fullPage: false });
      };
      await preview.locator("pre span[style]").first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.getByRole("button", { name: run.start, exact: true }).count(), 0);
      const next = page.locator("#lesson-block-next");
      await trigger.scrollIntoViewIfNeeded();
      const before = await next.boundingBox();
      const y = await page.evaluate(() => scrollY);
      if (predict) await capture("collapsed");
      await trigger.click();
      await block.locator("pre span[style]").first().waitFor();
      assert.ok(await preview.isVisible());
      await block.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      assert.ok(
        await block.evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return (
            el.classList.contains("s-modal--code") &&
            rect.top > 0 &&
            rect.bottom <= innerHeight + 1 &&
            Math.abs(rect.x * 2 + rect.width - innerWidth) < 1 &&
            (innerWidth === 390
              ? rect.width === innerWidth && Math.abs(rect.bottom - innerHeight) < 1
              : rect.width === 1152 && Math.abs(rect.y * 2 + rect.height - innerHeight) < 1) &&
            el.scrollWidth <= el.clientWidth
          );
        }),
      );
      assert.equal((await next.boundingBox()).y, before.y);
      assert.equal(await block.locator(".s-program__status, .s-output").count(), 0);
      assert.equal(await block.getByRole("textbox", { name: run.stdin }).count(), 0);
      if (predict) await block.getByLabel(run.forecast).fill("42");
      else assert.equal(await block.getByLabel(run.forecast).count(), 0);
      if (mode === "edit-code") {
        await button(run.editCopy).click();
        await block.locator(".cm-content").waitFor();
      } else assert.equal(await button(run.editCopy).count(), 0);
      if (mode === "run-only") assert.equal(await block.getByRole("textbox").count(), 0);
      else {
        await button(run.stdin).click();
        await block.getByLabel(run.stdin).fill("21");
        await button(run.hideInput).click();
      }
      await capture(predict ? "before" : mode);
      runner.replies.push({ stdout: "42\n" });
      await button(run.start).click();
      await block.locator(".s-output__streams").getByText("42", { exact: true }).waitFor();
      assert.equal(runner.requests.at(-1).stdin, mode === "run-only" ? "" : "21");
      assert.equal((await next.boundingBox()).y, before.y);
      if (predict) {
        await capture("after");
        assert.ok(await button(width === 390 ? run.repeat : run.again).isEnabled());
        assert.equal(await block.locator(".s-program__prediction pre").textContent(), "42");
        await button(run.walkthrough).press("Enter");
        const notes = block.locator(".s-code__notes button");
        await notes.first().and(page.locator(":focus")).waitFor();
        await notes.last().press("Enter");
        assert.equal(await block.locator(".s-code__row.is-active").getAttribute("data-line"), "2");
        await block.locator('.s-code__row[data-line="1"]').click();
        assert.equal(await notes.first().getAttribute("aria-pressed"), "true");
      }
      assert.ok(await block.locator(".s-code__notes").isVisible());
      await button(predict ? run.walkthrough : run.notes).click();
      assert.equal(await block.locator(".s-code__notes").count(), 0);
      assert.equal((await next.boundingBox()).y, before.y);
      await page.keyboard.press("Escape");
      await block.waitFor({ state: "hidden" });
      await trigger.and(page.locator(":focus")).waitFor();
      assert.equal(await page.evaluate(() => scrollY), y);
      assert.equal((await next.boundingBox()).y, before.y);
    }
    await checkCodeNotes({ page, owner, visit, shot }, locale);
  }
}

export async function checkLessonInteractions({ page, owner, visit, shot }) {
  await owner.updateProfile({ onboardedAt: new Date() });
  for (const locale of ["en", "ru"]) {
    const ru = locale === "ru";
    const [topic] = await owner.upsertTopics([
      { slug: "counter-" + locale, title: ru ? "Счётчик" : "Counter" },
    ]);
    const track = await owner.createTrack({ title: topic.title, language: locale });
    await owner.attachTopics(track.id, [topic.slug]);
    const messages = ru ? ruCopy : en;
    const questions = [
      {
        prompt: ru
          ? "Что отобразит счётчик при первом рендере?"
          : "What does the counter show on its first render?",
        options: [{ text: "0" }, { text: "1" }, { text: "2" }],
        correctIndex: 0,
      },
      {
        prompt: ru
          ? "Какой хук сохранит значение между рендерами?"
          : "Which hook keeps the count between renders?",
        options: [{ text: "useState" }, { text: "useEffect" }, { text: "useMemo" }],
        correctIndex: 0,
      },
    ];
    const term = ru ? "рендер" : "render";
    const definition = ru
      ? "Построение представления компонента. Во время рендера React вычисляет, какое содержимое должно появиться на экране."
      : "Producing a view of the component. During a render, React calculates what the screen should display.";
    const lesson = await owner.createLesson({
      topicId: topic.id,
      title: ru ? "Первый рендер" : "First render",
      terms: [{ id: "render", term, definition }],
      blocks: [
        {
          id: "intro",
          type: "theory",
          markdown: [
            ru
              ? "Первый рендер создаёт представление. Следующий рендер обновляет его."
              : "The first call to `root.render(view)` displays the component. A later render updates it.",
            "",
            "```js",
            "const [count, setCount] = useState(0);",
            "const doubled = useMemo(() => count * 2, [count]);",
            "useEffect(() => { document.title = String(doubled); }, [doubled]);",
            "```",
          ].join("\n"),
        },
        { id: "state", type: "quiz", questions },
      ],
    });
    const next = await owner.createLesson({
      topicId: topic.id,
      title: ru ? "Обновление состояния" : "Updating state",
    });
    const prefix = ru ? "/ru" : "";
    const path = prefix + "/lessons/" + lesson.id + "?track=" + track.slug;
    const quiz = page.locator(".s-quiz");
    const footer = page.locator(".lesson__end");
    const status = footer.getByRole("status");
    const readLabel = messages.lesson.read + " · " + messages.lesson.quizPending;
    const forwardName = messages.lesson.nextLesson + " " + next.title;
    const forwardButton = footer.getByRole("button", {
      name: messages.lesson.markRead,
      exact: true,
    });
    const moment = page.getByRole("dialog", { name: messages.lesson.read, exact: true });

    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const capture = async (name, locator) => {
        await page.mouse.move(0, 0);
        await shot(`lesson-${name}-${locale}-${width}`, { locator });
      };
      const trigger = page.getByRole("button", {
        name: ru ? "Показать определение термина «рендер»" : "Show definition of render",
      });
      for (const [theme, key] of [
        ["dark", "Space"],
        ["light", "Enter"],
      ]) {
        await page
          .context()
          .addCookies([{ name: "startodel-theme", value: theme, url: new URL(page.url()).origin }]);
        await visit(path);
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await trigger.count(), 1);
        assert.equal(await trigger.textContent(), term);
        if (ru)
          assert.equal(await trigger.evaluate((el) => el.previousSibling?.textContent), "Первый ");
        else {
          assert.equal(
            await trigger.evaluate((el) => el.closest("code")?.textContent),
            "root.render(view)",
          );
          assert.equal(
            await trigger.evaluate((el) => getComputedStyle(el).textDecorationStyle),
            "dotted",
          );
        }
        await page
          .getByRole("region", { name: ru ? "Термины" : "Terms", exact: true })
          .getByText(definition)
          .waitFor();
        await trigger.press(key);
        const dialog = page.getByRole("dialog", { name: term, exact: true });
        await dialog.getByText(definition, { exact: true }).waitFor();
        assert.equal(await trigger.getAttribute("aria-expanded"), "true");
        const metrics = await dialog.evaluate((el) => {
          const content = el.querySelector(".s-popover__definition");
          const title = el.querySelector(".s-popover__title");
          const rect = el.getBoundingClientRect();
          const luminance = (color) => {
            const values = color
              .match(/[\d.]+/g)
              .slice(0, 3)
              .map(Number);
            return values.reduce((sum, value, i) => {
              const c = value / 255;
              const linear = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
              return sum + linear * [0.2126, 0.7152, 0.0722][i];
            }, 0);
          };
          const background = luminance(getComputedStyle(el).backgroundColor);
          const contrast = (text) => {
            const ink = luminance(getComputedStyle(text).color);
            return (Math.max(ink, background) + 0.05) / (Math.min(ink, background) + 0.05);
          };
          return {
            textSize: parseFloat(getComputedStyle(content).fontSize),
            titleSize: parseFloat(getComputedStyle(title).fontSize),
            bodyContrast: contrast(content.lastElementChild),
            titleContrast: contrast(title),
            border: getComputedStyle(el).borderTopStyle,
            fits:
              rect.left >= 0 &&
              rect.right <= innerWidth &&
              rect.top >= 0 &&
              rect.bottom <= innerHeight,
            textFits: content.scrollWidth <= content.clientWidth + 1,
          };
        });
        assert.ok(metrics.textSize >= 18, "definition remains at reading size");
        assert.ok(metrics.titleSize >= 20, "Term heading is substantial");
        assert.ok(
          metrics.bodyContrast >= 4.5 && metrics.titleContrast >= 4.5,
          JSON.stringify(metrics),
        );
        assert.equal(metrics.border, "solid");
        assert.ok(metrics.fits && metrics.textFits, JSON.stringify(metrics));
        await shot(`lesson-term-${locale}-${theme}-${width}`, { fullPage: false });
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
        await page.waitForFunction(
          (element) => document.activeElement === element,
          await trigger.elementHandle(),
        );
        assert.equal(await trigger.getAttribute("aria-expanded"), "false");
        await trigger.click();
        await dialog.getByText(definition, { exact: true }).waitFor();
        // Click the surrounding lesson, not another interactive control.
        await page.locator(".lesson__intro h1").click();
        await dialog.waitFor({ state: "hidden" });
        assert.equal(await trigger.getAttribute("aria-expanded"), "false");
      }
      const gaps = [];
      for (const [i, q] of questions.entries()) {
        const group = quiz.getByRole("group", { name: `0${i + 1} ${q.prompt}` });
        assert.equal(await group.getByRole("radio").count(), q.options.length + 1);
        const legend = group.locator("legend");
        const options = group.locator(".s-quiz__options");
        const promptBounds = await legend.boundingBox();
        gaps.push((await options.boundingBox()).y - promptBounds.y - promptBounds.height);
        assert.equal(await legend.evaluate((el) => getComputedStyle(el).alignItems), "baseline");
        if (i === 0) {
          await capture("quiz-alignment", quiz);
          await group.getByRole("radio").first().check();
          await quiz.getByRole("button", { name: messages.quiz.submitSure }).click();
          await quiz.getByRole("button", { name: messages.review.nextQuestion }).click();
        }
      }
      assert.ok(
        gaps[0] > 0 && Math.abs(gaps[0] - gaps[1]) <= 1,
        "Both legends have the same gap above their options",
      );
      assert.equal(await footer.getByRole("button").count(), 1);
      assert.ok(await forwardButton.isEnabled());
      await checkLessonDivider(page);
      assert.equal(await forwardButton.getAttribute("aria-describedby"), null);
      assert.equal(await footer.innerText(), messages.lesson.markRead);
      assert.equal(await footer.locator(".lesson-end__next").count(), 0);
      assert.equal(await footer.getByRole("link", { name: forwardName }).count(), 0);
      const navBox = await footer.getByRole("navigation").boundingBox();
      const nextBox = await forwardButton.boundingBox();
      assert.ok(Math.abs(navBox.x - nextBox.x) <= 1 && nextBox.height >= 44);
      assert.equal(nextBox.y, navBox.y);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await status.count(), 0);
      assert.equal(await forwardButton.evaluate((el) => el.tagName), "BUTTON");
      await capture("footer-unread", footer);
    }

    const readUrl = new URL("/api/lessons/" + lesson.id + "/read", page.url()).href;
    if (locale === "en") {
      const idle = await forwardButton.boundingBox();
      await page.route(
        readUrl,
        async (route) => {
          assert.ok(await forwardButton.isDisabled());
          assert.equal(await forwardButton.getAttribute("aria-busy"), "true");
          assert.equal((await forwardButton.boundingBox()).height, idle.height);
          await route.fulfill({ status: 503 });
        },
        { times: 1 },
      );
      await forwardButton.focus();
      await page.keyboard.press("Enter");
      await footer.getByRole("alert").getByText(messages.lesson.readError).waitFor();
      assert.equal(
        await forwardButton.getAttribute("aria-describedby"),
        await footer.getByRole("alert").getAttribute("id"),
      );
      assert.equal(new URL(page.url()).pathname, prefix + "/lessons/" + lesson.id);
      assert.ok(await forwardButton.isEnabled());
      await page.waitForFunction(() => document.activeElement?.hasAttribute("data-mark-read"));
    }
    const [read] = await Promise.all([
      page.waitForResponse(
        (response) => response.url() === readUrl && response.request().method() === "POST",
      ),
      forwardButton.click(),
    ]);
    assert.ok(read.ok());
    await moment.waitFor();
    assert.equal(new URL(page.url()).pathname, prefix + "/lessons/" + lesson.id);
    assert.ok(await moment.getByRole("link", { name: new RegExp(next.title) }).isVisible());
    await page.keyboard.press("Escape");
    await moment.waitFor({ state: "hidden" });
    await visit(path);
    assert.equal(await moment.count(), 0);
    const forward = footer.getByRole("link", { name: forwardName });
    assert.equal(await status.count(), 1);
    assert.equal(await footer.getByRole("button").count(), 0);
    assert.ok(await status.getByText(readLabel, { exact: true }).isVisible());
    await checkLessonDivider(page);
    assert.equal(await forward.getAttribute("aria-describedby"), null);
    assert.ok((await forward.getAttribute("href")).startsWith(prefix + "/lessons/" + next.id));
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await shot(`lesson-footer-read-${locale}-${width}`, { locator: footer });
    }
    await forward.click();
    const reviewName = messages.lesson.reviewDestination.replace("{title}", topic.title);
    await footer.getByRole("button", { name: messages.lesson.markRead, exact: true }).click();
    await moment.waitFor();
    await page.keyboard.press("Escape");
    await moment.waitFor({ state: "hidden" });
    const review = footer.getByRole("link", { name: reviewName, exact: true });
    await review.click();
    await page.waitForURL(
      (url) =>
        url.pathname === prefix + "/reviews/" + topic.id + "/practice" &&
        url.searchParams.get("track") === track.slug,
    );
  }
}

export async function checkTopicHeader({ db, page, owner, visit, shot, screenshotSlug, cascade }) {
  await owner.updateProfile({ onboardedAt: new Date() });
  for (const sample of contourTracks) {
    const {
      language,
      topics: [first],
    } = sample;
    const prefix = language === "ru" ? "/ru" : "";
    const messages = language === "ru" ? ruCopy : en;
    const slug = screenshotSlug(sample.slug);
    await publishTrack(db, owner, { ...sample, slug });
    const topic = await owner.getTopicBySlug(first.slug);
    const [lesson] = await owner.listLessonSummaries(topic.id);
    await owner.markLessonRead(lesson.id);
    await owner.recordQuizAttempt(lesson.id, "interval", [1], "ui");
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await visit(prefix + "/t/" + slug + "#programme");
      await page.evaluate(() => document.fonts.ready);
      const programme = page.getByRole("region", { name: messages.public.syllabus });
      await programme.getByText(first.summary, { exact: true }).waitFor();
      assert.equal(await programme.getByText(first.objectives[0], { exact: true }).count(), 0);
      await programme.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      if (cascade) await checkCascade(page, prefix + "/t/" + slug, [width]);
      await shot(`topic-syllabus-${language}-${width}`, { fullPage: false });

      const targets = page.locator(".s-footer__links a, .public__footer .report-link");
      assert.equal(await targets.count(), 7);
      assert.ok(
        await targets.evaluateAll((links) =>
          links.every((link) => link.getBoundingClientRect().height >= 44),
        ),
      );
      const route = page.locator("#route");
      assert.equal(await route.locator(".s-map").isVisible(), width === 1280);
      if (width === 390) {
        const links = route.getByRole("link");
        assert.deepEqual(
          await links.locator(".s-tracklist__title").allTextContents(),
          sample.topics.map((topic) => topic.title),
        );
        assert.equal(await route.locator(".s-mastery").count(), 0);
        await shot(`topic-route-${language}-390`, { locator: route });
        await links.last().tap();
        assert.equal(new URL(page.url()).hash, "#topic-" + sample.topics.at(-1).slug);
      }
      await visit(prefix + "/topics/" + topic.id);
      const button = page.getByRole("button", { name: messages.mastery.requirements });
      const hint = page.getByText(messages.mastery.evidence2, { exact: true });
      await button.waitFor();
      assert.equal(await hint.count(), 0);
      await shot(`topic-card-closed-${language}-${width}`, { fullPage: false });
      if (width === 390) await button.tap();
      else await button.click();
      await hint.waitFor();
      const bounds = await page
        .getByRole("dialog", { name: messages.mastery.requirements })
        .boundingBox();
      assert.ok(
        bounds &&
          bounds.x >= 0 &&
          bounds.x + bounds.width <= width &&
          bounds.y >= 0 &&
          bounds.y + bounds.height <= 900,
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (cascade) await checkCascade(page, prefix + "/topics/" + topic.id, [width]);
      await shot(`topic-card-open-${language}-${width}`, { fullPage: false });
    }
  }
}

export async function checkTopicCompletion({ page, owner, visit, shot }) {
  await owner.updateProfile({ onboardedAt: new Date() });
  const track = await owner.createTrack({ title: "Как устроена очередь событий", language: "ru" });
  const [delivery, events] = await owner.upsertTopics([
    { slug: "completion-delivery", title: "Доставка сообщений" },
    { slug: "completion-events", title: "Фазы event loop и таймеры" },
  ]);
  await owner.attachTopics(track.id, [events.slug, delivery.slug]);
  await owner.addEdge(events.id, delivery.id);
  const lesson = await owner.createLesson({
    topicId: events.id,
    title: "Запусти независимые операции и дождись группы",
    blocks: [
      {
        type: "theory",
        markdown:
          "Задачи в очереди выполняются в порядке поступления.\n\n`FIFO: A B C → A B C`\n\n`LIFO: A B C → C B A`",
      },
      {
        id: "q",
        type: "quiz",
        questions: [
          {
            prompt: "Какой элемент появится первым?",
            options: [{ text: "Первый добавленный" }, { text: "Последний добавленный" }],
            correctIndex: 0,
          },
          {
            prompt: "Как обозначают этот порядок?",
            options: [{ text: "FIFO" }, { text: "LIFO" }],
            correctIndex: 0,
          },
          {
            prompt: "Куда добавляется новое событие?",
            options: [{ text: "В конец" }, { text: "В начало" }],
            correctIndex: 0,
          },
        ],
      },
    ],
  });
  const next = await owner.createLesson({
    topicId: delivery.id,
    title: "Необработанное отклонение: подписывайся на отказ вовремя",
    blocks: [{ type: "theory", markdown: "Получатель обрабатывает сообщения из очереди." }],
  });
  const released = await owner.createTrackExercise(track.id, {
    unlockedBy: [lesson.id],
    body: {
      type: "exercise",
      title: "Потерянная квитанция загрузки",
      capstone: false,
      difficulty: "easy",
      introduction: "Проверь квитанцию.",
      statement: {
        goal: "Проверь квитанцию.",
        requirements: [],
        constraints: [],
        examples: [],
        estimatedMinutes: 3,
      },
      kind: "explain",
      files: [],
      checks: [],
      hints: [],
      rubric: ["Названа причина."],
      explanation: "Событие доставки приходит после записи.",
    },
  });
  await owner.recordQuizAttempt(lesson.id, "q", [0, 0, 1], "ui");
  const lessonPath = (id) => "/ru/lessons/" + id + "?track=" + track.slug;
  await visit(lessonPath(lesson.id));
  const quiz = page.locator(".quiz-result");
  await quiz.getByRole("button", { name: ruCopy.quiz.retry }).waitFor();
  assert.match(await quiz.getByRole("heading").innerText(), /2.*3/);
  const footer = page.locator(".lesson__end");
  const review = "/ru/reviews/" + events.id + "/practice?track=" + track.slug;
  const reviewName = ruCopy.lesson.reviewDestination.replace("{title}", events.title);
  const status = footer.getByRole("status");
  const primary = footer.getByRole("button", { name: ruCopy.lesson.markRead, exact: true });
  const nextLink = footer.locator("a.lesson-end__next");
  const modal = page.getByRole("dialog", { name: ruCopy.lesson.read, exact: true });
  for (const theme of ["light", "dark"]) {
    await page
      .context()
      .addCookies([{ name: "startodel-theme", value: theme, url: new URL(page.url()).origin }]);
    await visit(lessonPath(lesson.id));
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.equal(await nextLink.count(), 0);
      assert.equal(await footer.locator(".lesson-end__review").count(), 0);
      const mark = await primary.boundingBox();
      await checkLessonDivider(page);
      const bounds = await footer.boundingBox();
      assert.ok(mark.height >= 44 && Math.abs(bounds.x - mark.x) <= 1);
      assert.ok(mark.width <= bounds.width);
      assert.match(await primary.evaluate((el) => getComputedStyle(el).fontFamily), /Literata/);
      await shot(`lesson-end-unread-ru-${theme}-${width}`, { locator: footer });
    }
  }
  await primary.click();
  await modal.waitFor();
  await modal.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, lessonPath(lesson.id));
  const destination = modal.getByRole("link", { name: new RegExp(next.title) });
  assert.equal(await destination.getAttribute("href"), lessonPath(next.id));
  const exercise = modal.getByRole("link", { name: /Потерянная квитанция загрузки/ });
  assert.equal(await exercise.getAttribute("href"), "/ru/exercises/" + released.id);
  for (const theme of ["dark", "light"]) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [1280, 800],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      const rect = await modal.boundingBox();
      assert.ok(
        rect.x >= 0 &&
          rect.x + rect.width <= width &&
          rect.y >= 0 &&
          rect.y + rect.height <= height,
      );
      const card = await destination.boundingBox();
      const taskCard = await exercise.boundingBox();
      assert.ok(card.height >= 44 && taskCard.height >= 44);
      assert.ok(Math.abs(card.x - rect.x - (rect.x + rect.width - card.x - card.width)) < 2);
      assert.equal(taskCard.x, card.x);
      assert.equal(taskCard.width, card.width);
      await shot(`lesson-completion-ru-${theme}-${width}`, { fullPage: false });
    }
  }
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.activeElement?.classList.contains("lesson-end__next"));
  await visit(lessonPath(lesson.id));
  await status
    .getByText(ruCopy.lesson.read + " · " + ruCopy.lesson.quizPending, { exact: true })
    .waitFor();
  assert.equal(await footer.getByRole("link", { name: reviewName }).getAttribute("href"), review);
  assert.equal(await nextLink.getAttribute("href"), lessonPath(next.id));
  await shot("lesson-end-read-ru", { locator: footer });
  for (const prefix of ["", "/ru"]) {
    const ru = !!prefix;
    const { mastery } = ru ? ruCopy : en;
    const hint = page.getByText(mastery.evidence1, { exact: true });
    const help = page.getByRole("button", { name: mastery.requirements });
    await visit(prefix + "/topics/" + events.id);
    await help.click();
    await hint.waitFor();
    await visit(prefix + "/tracks/" + track.slug + "?topic=" + events.id);
    const header = page.locator(".s-next-lesson");
    assert.ok(
      await header.getByText(ru ? "Прочитано тем: 1 из 2" : "Topics read: 1 of 2").isVisible(),
    );
    assert.ok(await header.getByText(ru ? /Освоено \(уровень/ : /Mastered \(level/).isHidden());
    const complete = ru ? "пройдена" : "completed";
    await page.getByRole("button", { name: (ru ? ruCopy : en).track.graph }).click();
    const node = page.locator(".s-part").filter({ hasText: events.title });
    await node.getByText(complete, { exact: true }).waitFor();
    const topic = page.locator(".s-topic");
    await help.click();
    await hint.waitFor();
    assert.ok(await topic.getByText(complete, { exact: true }).isVisible());
  }
  await visit("/ru/tracks/" + track.slug);
  const go = page.getByRole("link", { name: "Продолжить", exact: true });
  assert.equal(await go.getAttribute("href"), lessonPath(next.id));
  await shot("track-header-topic-unlocked", { fullPage: false });
  await go.click();
  await page.waitForURL((url) => url.pathname + url.search === lessonPath(next.id));
  await primary.waitFor();
  assert.equal(await nextLink.count(), 0);
  await shot("lesson-end-last-unread-ru", { locator: footer });
  await primary.click();
  await modal.waitFor();
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, lessonPath(next.id));
  const programme = modal.getByRole("link", { name: new RegExp(track.title) });
  assert.equal(
    await programme.getByText(ruCopy.lesson.completionProgramme, { exact: true }).count(),
    1,
  );
  assert.equal(await modal.getByText(ruCopy.lesson.completionTask).count(), 0);
  await shot("lesson-completion-last-ru", { fullPage: false });
  await programme.click();
  await page.waitForURL((url) => url.pathname === "/ru/tracks/" + track.slug);
  // Return to the completed Topic after passing its Quiz. Its Review is still due.
  await owner.recordQuizAttempt(lesson.id, "q", [0, 0, 0], "ui");
  await visit(lessonPath(lesson.id));
  await status
    .getByText(ruCopy.lesson.read + " · " + ruCopy.lesson.topicComplete, { exact: true })
    .waitFor();
  assert.equal(await footer.getByRole("link", { name: reviewName }).getAttribute("href"), review);
  assert.equal(await nextLink.getAttribute("href"), "/ru/tracks/" + track.slug);
  await visit("/ru/tracks/" + track.slug);
  // This fixture now has a genuine Exercise to unlock. Reading and practice
  // finish separately; keep both programme states covered.
  await page.getByText(ruCopy.track.allRead, { exact: true }).waitFor();
  await page.getByRole("link", { name: ruCopy.track.openPractice, exact: true }).waitFor();
  assert.equal((await owner.revealTrackExerciseSolution(released.id)).outcome, "solved-with-help");
  await visit("/ru/tracks/" + track.slug);
  await page.getByText("Трек пройден", { exact: true }).first().waitFor();
  await shot("track-header-finished", { fullPage: false });
  await visit("/tracks/" + track.slug);
  assert.ok(
    await page
      .locator(".s-next-lesson")
      .getByText("Topics read: 2 of 2", { exact: true })
      .isVisible(),
  );
}
