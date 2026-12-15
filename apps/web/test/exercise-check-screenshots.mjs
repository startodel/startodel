import assert from "node:assert/strict";
import { exerciseV2, incrementReport } from "./exercise-v2.ts";
import en from "../i18n/locales/en.json" with { type: "json" };
import { checkCascade } from "./cascade.mjs";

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

export async function checkExercisePanel({ page, owner, visit, shot, runner, cascade }) {
  await owner.updateProfile({ onboardedAt: new Date() });
  const topic = await owner.upsertTopic({ slug: "arithmetic", title: "Arithmetic" });
  const track = await owner.createTrack({ title: "Working with numbers", language: "en" });
  const sequence = await owner.upsertTopic({ slug: "sequences", title: "Number sequences" });
  await owner.attachTopics(track.id, [topic.slug, sequence.slug]);
  const lesson = await owner.createLesson({
    topicId: topic.id,
    title: "Adding integers",
    blocks: [exercise],
  });
  const path = "/lessons/" + lesson.id;
  await visit(path);
  const dialog = page.getByRole("dialog", { name: exercise.statement.goal });
  const button = (name) => dialog.getByRole("button", { name, exact: true });
  await page.getByRole("button", { name: en.exercisePractice.solve, exact: true }).click();
  await dialog.locator(".cm-content").waitFor();
  await page.evaluate(() => document.fonts.ready);
  async function capture(state) {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const body = dialog.locator(".s-modal__body");
      await body.evaluate((el, state) => {
        const form = el.querySelector("form");
        el.scrollTop = 0;
        if (state === "history") {
          const history = el.querySelector(".s-history__entry").closest(".s-collapsible");
          el.scrollTop = history.getBoundingClientRect().top - el.getBoundingClientRect().top - 10;
        } else if (state !== "open" && el.clientWidth < 500)
          el.scrollTop = form.getBoundingClientRect().top - el.getBoundingClientRect().top - 10;
      }, state);
      await page.mouse.move(0, 0);
      if (cascade) await checkCascade(page, path, [width]);
      for (const theme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: theme });
        await shot(`lesson-check-${state}-${theme}-${width}`, { fullPage: false });
        assert.ok(
          await body.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth &&
              document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        if (width === 390) {
          const small = await dialog
            .locator("button:visible")
            .evaluateAll((els) =>
              els
                .filter((el) => el.offsetWidth < 44 || el.offsetHeight < 44)
                .map((el) => el.textContent),
            );
          assert.deepEqual(small, []);
        }
      }
    }
  }
  await capture("open");
  await button(en.lesson.showHint).click();
  await button(en.exercisePractice.nextHint).click();
  await dialog.getByText(/operator to move/).waitFor();
  await capture("hints");
  await button(en.exercisePractice.hideHints).click();
  for (const pass of [false, true]) {
    if (pass) {
      await button(en.lesson.solution).click();
      await button(en.exercisePractice.insert).click();
      await dialog
        .locator(".cm-content")
        .getByText(/return n \+ 1/)
        .waitFor();
    }
    runner.replies.push(incrementReport(pass));
    await button(en.exercisePractice.check).click();
    await dialog
      .locator(".s-runner")
      .getByText(pass ? en.practiceQueue.solved : en.practiceQueue.unsolved, { exact: true })
      .waitFor();
    assert.doesNotMatch(await dialog.innerText(), /private-|SECRET|solutionViewed/);
    await capture(pass ? "passing" : "failing");
  }
  await button(en.exercisePractice.history).click();
  const entry = dialog.locator(".s-history__entry").first();
  await entry.getByRole("button", { name: en.exercisePractice.addNote }).click();
  const note = "The function is pure. A name like nextInteger would make its purpose clearer.";
  await entry.getByLabel(en.exercisePractice.note).fill(note);
  await entry.getByRole("button", { name: en.common.save }).click();
  await entry.getByText(note).waitFor();
  await capture("history");
  assert.equal(runner.requests.length, 2);
  const next = await owner.createLesson({
    topicId: sequence.id,
    title: "Constant differences",
    blocks: [
      {
        type: "quiz",
        id: "difference",
        questions: [
          {
            prompt: "Which number follows 2, 5, 8?",
            options: [{ text: "10" }, { text: "11" }],
            correctIndex: 1,
          },
        ],
      },
      ...["Find the common difference", "Extend a sequence", "Compare two sequences"].map(
        (prompt, i) => ({
          type: "exercise",
          id: "sequence-" + i,
          prompt,
          solution: "Compare adjacent terms.",
        }),
      ),
    ],
  });
  await owner.markLessonRead(lesson.id);
  await owner.markLessonRead(next.id);
  await owner.recordQuizAttempt(next.id, "difference", [{ choice: 0 }], "ui");
  await owner.deferExercise(next.id, "sequence-1");
  const attempt = await owner.saveExerciseAttempt(next.id, "sequence-0", "Three", track.id);
  await owner.assessExerciseAttempt(next.id, "sequence-0", attempt.id, "got-it");
  await visit("/tracks/" + track.slug);
  await page.getByRole("button", { name: en.trackProgress.title }).click();
  const summary = page.locator(".s-track-progress");
  const panel = page.locator(".s-collapsible").filter({ has: summary });
  await summary.getByText("Extend a sequence", { exact: true }).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (cascade) await checkCascade(page, "/tracks/" + track.slug, [width]);
    // Leave room for both sticky navigation bars around the expanded panel.
    const height = Math.max(900, (await panel.evaluate((el) => el.offsetHeight)) + 200);
    await page.setViewportSize({ width, height });
    await panel.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      await shot(`lesson-track-progress-${theme}-${width}`, { fullPage: false });
      assert.ok(
        await summary.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      assert.doesNotMatch(await summary.innerText(), /private-|SECRET|solutionViewed/);
    }
  }
}
