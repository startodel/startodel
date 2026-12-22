import { nextStep } from "../server/lib/next-step";
import { explanation, referenceBody } from "../../../packages/db/test/exercise-lesson.ts";
import { randomUUID } from "node:crypto";
import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";
import { chromePath, chromium } from "./browser";
import { checkFinalFeedback, checkIndependentQuizzes } from "./lesson-screenshots.mjs";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";

type Request = (
  path: string,
  cookie?: string,
  method?: string,
  body?: unknown,
) => Promise<Response>;

const theory = (id: string, markdown: string) => ({ type: "theory", id, markdown }) as const;
const quiz = {
  type: "quiz" as const,
  id: "check",
  questions: [
    {
      prompt: "Which stops?",
      options: [{ text: "break" }, { text: "continue" }],
      correctIndex: 0,
      explanation: "break leaves the loop.",
    },
  ],
};
const exercise = {
  type: "exercise" as const,
  id: "try",
  prompt: "Stop the loop.",
  starterCode: "for (;;) {}",
  language: "js",
  solution: "break",
  hints: ["Leave the loop."],
};

export function readingHttpTests(
  env: () => { db: Database; origin: string },
  request: Request,
  signIn: (name: string, language?: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
) {
  test("short answers in a Session are verified privately, with unlimited Attempts and explicit help", async () => {
    const cookie = (await signIn("exercise-answer", "ru")) + "; startodel_language=ru";
    const { user } = await (await request("/api/me", cookie)).json();
    const owner = forUser(env().db, user.id);
    const track = await owner.createTrack({
      title: "Cities",
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await owner.upsertTopic({ slug: "cities", title: "Cities" });
    await owner.attachTopics(track.id, [topic.slug]);
    const lesson = (await owner.createLesson({
      topicId: topic.id,
      title: "Cities",
      blocks: [quiz],
    }))!;
    const shared = {
      kind: "answer" as const,
      checks: [],
      files: [],
      explanation: "Follow the map.",
      hints: [{ tier: "nudge" as const, text: "Read the legend." }],
    };
    const input = {
      unlockedBy: [lesson.id],
      body: {
        type: "exercise" as const,
        capstone: false,
        difficulty: "easy" as const,
        title: "Map",
        introduction: "Read.",
        statement: {
          goal: "Check your map.",
          requirements: [],
          constraints: [],
          estimatedMinutes: 3,
          examples: [],
        },
        steps: [
          {
            ...shared,
            id: "capital",
            mode: "text" as const,
            instructions: "Capital?",
            acceptedAnswers: ["Athens"],
          },
          {
            ...shared,
            id: "distance",
            mode: "number" as const,
            instructions: "Distance?",
            value: 249.232,
            tolerance: 0.0345,
          },
        ],
      },
      translation: {
        language: "ru" as const,
        exercise: {
          title: "Карта",
          steps: [
            { id: "capital", instructions: "Столица?", acceptedAnswers: ["Афины"] },
            { id: "distance", instructions: "Расстояние?" },
          ],
        },
      },
    };
    const create = async () =>
      "/api/exercises/" + (await owner.createTrackExercise(track.id, input))!.id;
    const url = await create();
    const post = (path: string, body: unknown) => request(path, cookie, "POST", body);
    const check = async (stepId: string, answer: string) =>
      (await post(url + "/check", { stepId, answer })).json();
    expect((await request(url, cookie)).status).toBe(404);
    await owner.markLessonRead(lesson.id);
    const view = await (await request(url, cookie)).json();
    expect(view.body).toMatchObject({
      title: "Карта",
      steps: [{ instructions: "Столица?", mode: "text" }, { mode: "number" }],
    });
    expect(
      (await post(url + "/check", { stepId: "capital", answer: "x", assessment: "got-it" })).status,
    ).toBe(400);
    const wrong = await check("capital", "Rome");
    expect(wrong).toMatchObject({ assessment: "not-yet", serverVerified: true, feedback: null });
    expect((await post(url + "/check", { attemptId: wrong.id, assessment: "got-it" })).status).toBe(
      404,
    );
    expect((await check("capital", "афины!")).assessment).toBe("got-it");
    expect((await check("distance", "249,3 km")).assessment).toBe("not-yet");
    expect((await check("distance", "249,24")).assessment).toBe("got-it");
    const final = await (await request(url, cookie)).json();
    expect(final.outcome).toBe("solved");
    const history = await (await request(url + "/attempts", cookie)).json();
    expect(history).toHaveLength(4);
    expect(JSON.stringify([view, wrong, final, history])).not.toMatch(
      /acceptedAnswers|Athens|Афины|249\.232|tolerance|0\.0345/,
    );
    const second = await create();
    expect(
      await (await post(second + "/hint", { stepId: "distance", tier: "nudge" })).json(),
    ).toMatchObject({ hint: { text: "Read the legend." } });
    expect(
      await (await post(second + "/solution", { stepId: "capital", confirmed: true })).json(),
    ).toEqual({
      outcome: "solved-with-help",
      solution: { explanation: "Follow the map.", files: [] },
    });
    expect((await post(second + "/check", { stepId: "distance", answer: "249" })).status).toBe(409);
  }, 15000);

  test("an order Step rejects invalid submissions without attempts and closes on explicit help", async () => {
    const cookie = await signIn("exercise-sequence");
    const { user } = await (await request("/api/me", cookie)).json();
    const owner = forUser(env().db, user.id);
    const track = await owner.createTrack("Itinerary");
    const topic = await owner.upsertTopic({ slug: "stops", title: "Stops" });
    await owner.attachTopics(track.id, [topic.slug]);
    const lesson = (await owner.createLesson({
      topicId: topic.id,
      title: "Route",
      blocks: [quiz],
    }))!;
    const order = ["park", "lake", "bridge", "square"];
    const exercise = (await owner.createTrackExercise(track.id, {
      unlockedBy: [lesson.id],
      body: {
        type: "exercise",
        kind: "order",
        difficulty: "easy",
        capstone: false,
        introduction: "Follow the path.",
        statement: {
          goal: "Put the stops in order.",
          estimatedMinutes: 3,
          requirements: [],
          examples: [],
          constraints: [],
        },
        files: [],
        checks: [],
        items: order.map((id) => ({ id, text: id.toUpperCase() })),
        hints: [{ tier: "nudge", text: "Look at the map." }],
        explanation: "Follow the arrows.",
      },
    }))!;
    const url = "/api/exercises/" + exercise.id;
    const post = (path: string, body: unknown) => request(url + path, cookie, "POST", body);
    expect((await post("/check", { order })).status).toBe(404);
    await owner.markLessonRead(lesson.id);
    const view = await (await request(url, cookie)).json();
    expect(view.body.items.map((item: { id: string }) => item.id)).not.toEqual(order);
    const { token } = await owner.mcpTokens.create("Order learner");
    const read = await rpc(
      "tools/call",
      { name: "read_track_exercise", arguments: { exerciseId: exercise.id } },
      { authorization: "Bearer " + token },
    );
    expect((await read.json()).result.structuredContent.body.items).toEqual(view.body.items);
    for (const invalid of [
      { order: order.slice(1) },
      { order: [...order, "extra"] },
      { order: [...order.slice(1), "square"] },
      { order: [...order.slice(1), "unknown"] },
      { order, answer: "foo" },
      { order, assessment: "got-it" },
      { answer: JSON.stringify(order) },
    ])
      expect((await post("/check", invalid)).status).toBe(400);
    expect(await (await request(url + "/attempts", cookie)).json()).toEqual([]);
    const input = { order: [...order].reverse(), submissionId: randomUUID() };
    const wrong = await (await post("/check", input)).json();
    expect(wrong).toMatchObject({
      inPlace: 0,
      order: input.order,
      assessment: "not-yet",
      feedback: "0 of 4 in place",
    });
    expect((await post("/check", { ...input, order })).status).toBe(409);
    expect(await (await request(url + "/attempts", cookie)).json()).toEqual([wrong]);
    expect(await (await post("/hint", { tier: "nudge" })).json()).toMatchObject({
      hint: { text: "Look at the map." },
    });
    expect(await (await post("/solution", { confirmed: true })).json()).toEqual({
      outcome: "solved-with-help",
      solution: { explanation: "Follow the arrows.", files: [] },
    });
    expect((await post("/check", { order })).status).toBe(409);
  }, 15000);

  test("Track Exercise Session routes require access and all reads, keep help private and reject new work after closure", async () => {
    const cookie = await signIn("exercise-reader");
    const other = await signIn("exercise-stranger");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    const track = await data.createTrack("Loops");
    const topic = await data.upsertTopic({ slug: "loops", title: "Loops" });
    await data.attachTopics(track.id, [topic.slug]);
    const lesson = (await data.createLesson({ topicId: topic.id, title: "Stop", blocks: [quiz] }))!;
    const input = {
      unlockedBy: [lesson.id],
      body: {
        type: "exercise" as const,
        kind: "explain" as const,
        difficulty: "easy" as const,
        capstone: false,
        introduction: "Follow a loop.",
        statement: {
          goal: "Explain break.",
          estimatedMinutes: 3,
          requirements: [],
          examples: [],
          constraints: [],
        },
        files: [],
        checks: [],
        hints: [{ tier: "nudge" as const, text: "private clue" }],
        rubric: ["private rubric"],
        explanation: "private solution",
      },
    };
    const path = "/api/exercises/" + (await data.createTrackExercise(track.id, input))!.id;
    const submission = {
      answer: "Exit the loop.",
      assessment: "got-it",
      submissionId: randomUUID(),
    };
    const post = (path: string, body: unknown) => request(path, cookie, "POST", body);
    async function denied(session: string) {
      expect((await request(path, session)).status).toBe(404);
      for (const [suffix, body] of [
        ["check", submission],
        ["hint", { tier: "nudge" }],
        ["solution", { confirmed: true }],
      ] as const)
        expect((await request(path + "/" + suffix, session, "POST", body)).status).toBe(404);
    }
    const retired = "/api/lessons/" + lesson.id + "/exercise/try";
    for (const [method, suffix] of [
      ["GET", "solution"],
      ["GET", "attempts"],
      ["GET", "attempts/" + randomUUID()],
      ["POST", "attempts"],
      ["PATCH", "attempts/" + randomUUID()],
      ["PUT", "attempts/" + randomUUID() + "/review-note"],
      ["POST", "check"],
    ] as const) {
      expect(
        (await request(retired + "/" + suffix, cookie, method, method === "GET" ? undefined : {}))
          .status,
      ).toBe(404);
    }
    const lessonPage = await (await request("/api/lessons/" + lesson.id, cookie)).json();
    expect(lessonPage.lesson.blocks.map((block: { type: string }) => block.type)).toEqual(["quiz"]);
    for (const key of ["exercisePractice", "exerciseAttempts", "solutionBlockIds"])
      expect(lessonPage).not.toHaveProperty(key);
    await denied(cookie);
    await data.markLessonRead(lesson.id);
    await denied(other);
    expect(await (await request(path, cookie)).text()).not.toContain("private");
    expect(await (await post(path + "/hint", { tier: "nudge" })).json()).toEqual({
      hint: { tier: "nudge", text: "private clue" },
    });
    expect(await (await post(path + "/check", { rubric: true })).json()).toEqual({
      rubric: ["private rubric"],
    });
    expect((await post(path + "/solution", {})).status).toBe(400);
    const check = () => post(path + "/check", submission);
    const saved = await (await check()).json();
    expect(saved).toMatchObject({ answer: submission.answer, assessment: "got-it" });
    expect(await (await check()).json()).toEqual(saved);
    expect(
      (await post(path + "/check", { ...submission, submissionId: randomUUID() })).status,
    ).toBe(409);
    expect(await (await post(path + "/solution", { confirmed: true })).json()).toMatchObject({
      outcome: "solved",
      solution: { explanation: "private solution" },
    });
    const second = "/api/exercises/" + (await data.createTrackExercise(track.id, input))!.id;
    expect(await (await post(second + "/solution", { confirmed: true })).json()).toMatchObject({
      outcome: "solved-with-help",
    });
    expect(
      (await post(second + "/check", { ...submission, submissionId: randomUUID() })).status,
    ).toBe(409);
  });

  test.runIf(!!chromePath())(
    "the Exercise page recovers a lost check response without recording a second Attempt",
    async () => {
      const { db, origin } = env();
      const cookie = await signIn("exercise-retry");
      const { user } = await (await request("/api/me", cookie)).json();
      const owner = forUser(db, user.id);
      await owner.updateProfile({ onboardedAt: new Date() });
      const track = await owner.createTrack("Cities");
      const topic = await owner.upsertTopic({ slug: "city-map", title: "City map" });
      await owner.attachTopics(track.id, [topic.slug]);
      const lesson = (await owner.createLesson({
        topicId: topic.id,
        title: "Greece",
        blocks: [quiz],
      }))!;
      const exercise = (await owner.createTrackExercise(track.id, {
        unlockedBy: [lesson.id],
        body: {
          type: "exercise",
          kind: "answer",
          mode: "text",
          acceptedAnswers: ["Athens"],
          difficulty: "easy",
          capstone: false,
          introduction: "Read the map.",
          statement: {
            goal: "Name the capital of Greece.",
            estimatedMinutes: 3,
            requirements: [],
            examples: [],
            constraints: [],
          },
          files: [],
          checks: [],
          hints: [],
          explanation: "Athens is the capital.",
        },
      }))!;
      await owner.markLessonRead(lesson.id);

      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(7500);
        const [name, value] = cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        await page.goto(origin + "/exercises/" + exercise.id);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const form = page.locator("form.s-exercise-step");
        const submit = form.locator('button[type="submit"]');
        const ids: string[] = [];
        let drop = false;
        await page.route("**/api/exercises/" + exercise.id + "/check", async (route) => {
          ids.push(route.request().postDataJSON().submissionId);
          const response = await route.fetch();
          // The real handler has committed before the browser loses the response.
          if (drop) await route.abort("failed");
          else await route.fulfill({ response });
        });

        for (const [answer, assessment] of [
          ["Rome", "not-yet"],
          ["Athens", "got-it"],
        ] as const) {
          await form.getByRole("textbox").fill(answer);
          drop = true;
          await submit.click();
          await form.getByText(en.run.unavailable, { exact: true }).waitFor();
          const saved = await owner.trackExerciseHistory(exercise.id);
          expect(saved![0]).toMatchObject({ answer, assessment });
          drop = false;
          if (assessment === "got-it") {
            // Recover the receipt even if reloading the now-closed Exercise fails.
            await page.route("**/api/exercises/" + exercise.id, (route) =>
              route.fulfill({ status: 503, body: "Temporary read failure" }),
            );
          }
          await submit.click();
          const message =
            assessment === "got-it" ? en.exercisePractice.correct : en.exercisePractice.incorrect;
          await form.getByText(message, { exact: true }).waitFor();
          expect(await owner.trackExerciseHistory(exercise.id)).toEqual(saved);
          expect(ids.at(-1)).toBe(ids.at(-2));
        }
        expect(new Set(ids).size).toBe(2);
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "a migrated write saves a text answer before showing its reference and self-assessment",
    async () => {
      const cookie = await signIn("exercise-migrated");
      const { user } = await (await request("/api/me", cookie)).json();
      const { db, origin } = env();
      const owner = forUser(db, user.id);
      await owner.updateProfile({ onboardedAt: new Date() });
      const topic = await owner.upsertTopic({ slug: "loops", title: "Loops" });
      const track = await owner.createTrack("Stop a loop");
      await owner.attachTopics(track.id, [topic.slug]);
      const lesson = (await owner.createLesson({
        topicId: topic.id,
        title: "Stop",
        blocks: [quiz],
      }))!;
      await owner.markLessonRead(lesson.id);
      // Scope the fixture to this one exercise, never run the operator on a shared test DB.
      const body = referenceBody({ ...exercise, solution: "reference-token" });
      const saved = (await owner.createTrackExercise(track.id, {
        unlockedBy: [lesson.id],
        body: {
          type: "exercise",
          kind: "explain",
          difficulty: "easy",
          introduction: "Explain.",
          statement: {
            goal: "Explain.",
            requirements: [],
            constraints: [],
            examples: [],
            estimatedMinutes: 5,
          },
          files: [],
          capstone: false,
          hints: [],
          checks: [],
          rubric: ["Compare."],
          explanation: "Explain.",
        },
      }))!;
      await db.$client.query(
        "update track_exercises set migration='legacy',body=$1 where user_id=$2 and id=$3",
        [JSON.stringify(body), user.id, saved.id],
      );
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        page.setDefaultTimeout(7500);
        const [name, value] = cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        await page.goto(origin + "/exercises/" + saved.id);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const button = (name: string) => page.getByRole("button", { name, exact: true });
        const screen = page.locator(".s-track-exercise");
        expect(await screen.innerText()).not.toContain("reference-token");
        expect(await screen.innerText()).not.toContain(en.exercisePractice.easy);
        expect(await button(en.trackExercise.run).count()).toBe(0);
        await screen.locator("textarea").fill("break");
        await button(en.trackExercise.compare).click();
        await button(en.exercisePractice.solved).waitFor();
        expect(await screen.innerText()).toContain("reference-token");
        expect((await owner.readTrackExercise(saved.id))!.outcome).toBe("not-started");
        async function expectUnlocked() {
          expect(await screen.innerText()).toContain("reference-token");
          expect(await button(en.lesson.solution).count()).toBe(0);
        }
        async function reload() {
          await page.reload();
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
          await expectUnlocked();
        }
        await button(en.exercisePractice.unsolved).click();
        await button(en.exercisePractice.unsolved).waitFor({ state: "detached" });
        await expectUnlocked();
        await screen.locator("textarea").fill("break;");
        expect(await button(en.exercisePractice.solved).count()).toBe(0);
        await expectUnlocked();
        await reload();
        expect(await screen.locator("textarea").inputValue()).toBe("break;");
        expect(await button(en.exercisePractice.solved).count()).toBe(0);
        await button(en.trackExercise.compare).click();
        await button(en.exercisePractice.solved).waitFor();
        await reload();
        await button(en.exercisePractice.solved).click();
        await screen.getByText(en.trackExercise.closed, { exact: true }).waitFor();
        await expectUnlocked();
        await reload();
        expect((await owner.readTrackExercise(saved.id))!.outcome).toBe("solved");
        expect(await owner.trackExerciseHistory(saved.id)).toMatchObject([
          { answer: "break;", assessment: "got-it", assessmentMethod: "self" },
          { answer: "break", assessment: "not-yet", assessmentMethod: "self" },
        ]);
      } finally {
        await browser.close();
      }
    },
    20_000,
  );

  test("the Lesson payload follows the selected Track before and after a read, including due Reviews", async () => {
    const cookie = await signIn("reader-next-step");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    await data.updateProfile({ onboardedAt: new Date() });
    const first = await data.createTrack("Queues");
    const second = await data.createTrack("Consumers");
    const topic = await data.upsertTopic({ slug: "events", title: "Events" });
    for (const track of [first, second]) await data.attachTopics(track.id, [topic.slug]);
    const current = (await data.createLesson({
      topicId: topic.id,
      title: "Send",
      blocks: [
        {
          ...quiz,
          questions: Array.from({ length: 5 }, (_, i) => ({
            prompt: `Which number follows ${i}?`,
            options: [{ text: String(i) }, { text: String(i + 1) }],
            correctIndex: 1,
          })),
        },
      ],
    }))!;
    const next = (await data.createLesson({ topicId: topic.id, title: "Receive" }))!;
    await data.startGrill({ trackId: second.id, title: "Recall" });
    const path = "/api/lessons/" + current.id;
    const view = async (track: string) =>
      (
        await fetch(env().origin + path, { headers: { cookie, "x-startodel-track": track } })
      ).json();
    const step = { kind: "study", lessonId: next.id, title: next.title };
    expect(await view(first.slug)).toMatchObject({ readAt: null, nextStep: step });
    expect((await view(second.id)).nextStep).toEqual(step);
    expect((await request(path + "/read", cookie, "POST")).status).toBe(200);
    expect(await view(first.id)).toMatchObject({ readAt: expect.any(String), nextStep: step });
    const footer = async () => {
      const html = await (
        await request("/lessons/" + current.id + "?track=" + first.slug, cookie)
      ).text();
      return html.match(/<footer[^>]*class="lesson__end"[^>]*>([\s\S]*?)<\/footer>/)?.[1];
    };
    await data.recordQuizAttempt(current.id, quiz.id, [1, 1, 1, 0, 0], "ui");
    expect(await footer()).toContain(en.lesson.quizPending);
    await data.recordQuizAttempt(current.id, quiz.id, [1, 1, 1, 1, 0], "ui");
    const passed = await footer();
    expect(passed).toContain(en.lesson.read);
    expect(passed).not.toContain(en.lesson.quizPending);
    await data.recordReviewResult(topic.id, "weak");
    await env().db.$client.query(
      "update review_items set due_at=now() where user_id=$1 and topic_id=$2",
      [user.id, topic.id],
    );
    expect(await view(first.slug)).toMatchObject({
      nextStep: step,
      secondaryReview: {
        title: topic.title,
        href: "/reviews/" + topic.id + "/practice?track=" + first.slug,
      },
    });
  });

  test("the Lesson-end and Dashboard Reviews open shared Topic Practice in the chosen Track's Reading Language", async () => {
    const cookie = await signIn("shared-review");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    await data.updateProfile({ onboardedAt: new Date() });
    const first = await data.createTrack({ title: "Loops", language: "en" });
    const second = await data.createTrack({
      title: "Control flow",
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    await data.setReadingLanguage(first.id, "en");
    await data.setReadingLanguage(second.id, "ru");
    const topic = await data.upsertTopic({ slug: "loops", title: "Loops", language: "en" });
    await data.updateTopic(topic.id, { language: "ru", title: "Циклы" });
    for (const track of [first, second]) await data.attachTopics(track.id, [topic.slug]);
    const lesson = (await data.createLesson({ topicId: topic.id, title: "Stop", blocks: [quiz] }))!;
    const prompt = "Какой оператор завершает цикл?";
    await data.updateLessonBlock(
      lesson.id,
      quiz.id,
      {
        questions: [{ ...quiz.questions[0]!, prompt, explanation: "break завершает цикл." }],
      },
      "ru",
    );
    const path = "/api/lessons/" + lesson.id;
    const view = async () =>
      (
        await fetch(env().origin + path, {
          headers: { cookie, "x-startodel-track": second.slug },
        })
      ).json();
    const { nextStep, secondaryReview } = await view();
    expect(nextStep).toEqual({ kind: "plan" });
    expect(secondaryReview).toEqual({
      title: "Циклы",
      href: "/reviews/" + topic.id + "/practice?track=" + second.slug,
    });
    expect((await request(path + "/read", cookie, "POST")).status).toBe(200);
    expect(await view()).toMatchObject({ nextStep, secondaryReview });
    const practice = await request(secondaryReview.href, cookie);
    expect(practice.status).toBe(200);
    expect(await practice.text()).toMatch(/<h1\b[^>]*>\s*Циклы\s*<\/h1>/);

    const nextTopic = await data.upsertTopic({ slug: "conditions", title: "Conditions" });
    await data.attachTopics(second.id, [nextTopic.slug]);
    const dashboard = await (await request("/dashboard", cookie)).text();
    const hero = dashboard.match(/<section class="s-agenda__step"[^>]*>[\s\S]*?<\/section>/)?.[0];
    const href = hero?.match(/<a\b[^>]*\bhref="([^"]+)"/)?.[1];
    expect(href).toBe("/reviews/" + topic.id + "/practice?track=" + second.slug);
    const dashboardPractice = await (await request(href!, cookie)).text();
    expect(dashboardPractice).toMatch(/<h1\b[^>]*>\s*Циклы\s*<\/h1>/);
    expect(dashboardPractice).toContain(">" + prompt + "<");

    // Conditions still has no Lesson. Put a different Review first in the
    // active Track and an even older Review outside it.
    const intro = await data.upsertTopic({ slug: "intro", title: "Introduction" });
    const outside = await data.upsertTopic({ slug: "outside", title: "Other Track only" });
    await data.attachTopics(second.id, [intro.slug]);
    await data.attachTopics(first.id, [outside.slug]);
    const start = await data.createLesson({ topicId: intro.id, title: "Start", blocks: [quiz] });
    await data.markLessonRead(start!.id);
    for (const [index, item] of [outside, intro].entries()) {
      await data.recordReviewResult(item.id, "weak");
      await env().db.$client.query(
        "update review_items set due_at=now()-$3 * interval '1 day' where user_id=$1 and topic_id=$2",
        [user.id, item.id, 2 - index],
      );
    }
    expect(await (await request("/api/dashboard", cookie)).json()).toMatchObject({
      continueTrack: null,
      nextStep: { kind: "review", href: "/reviews/" + intro.id + "/practice?track=" + second.slug },
      secondaryReview: { count: 1, href: "/reviews" },
    });
    const page = await (await request("/ru/dashboard", cookie)).text();
    const queue = page.match(/<ul class="s-agenda__queue"[^>]*>([\s\S]*?)<\/ul>/)?.[1];
    const links = Array.from(queue?.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g) ?? [], (m) => m[1]);
    expect(links).toEqual(["/ru/reviews/" + topic.id + "/practice?track=" + second.slug]);
    const queuedPractice = await (await request(links[0]!, cookie)).text();
    expect(queuedPractice).toMatch(/<h1\b[^>]*>\s*Циклы\s*<\/h1>/);
    expect(queuedPractice).toContain(">" + prompt + "<");
  });

  test.runIf(!!chromePath())(
    "an only standalone Lesson is marked in place and the named action returns to its Topic",
    async () => {
      const cookie = await signIn("standalone-reader", "ru");
      const { user } = await (await request("/api/me", cookie)).json();
      const { db, origin } = env();
      const data = forUser(db, user.id);
      await data.updateProfile({ onboardedAt: new Date() });
      const topic = await data.upsertTopic({ slug: "loops", title: "Циклы", language: "ru" });
      const lesson = (await data.createLesson({
        topicId: topic.id,
        title: "Условие выхода",
        language: "ru",
        blocks: [theory("stop", "Цикл завершается, когда условие продолжения становится ложным.")],
      }))!;
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        await page.goto(origin + "/ru/lessons/" + lesson.id);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const footer = page.locator(".lesson-end");
        await footer.getByRole("button", { name: ru.lesson.markRead, exact: true }).click();
        const dialog = page.getByRole("dialog", { name: ru.lesson.read, exact: true });
        await dialog.waitFor();
        expect(new URL(page.url()).pathname).toBe("/ru/lessons/" + lesson.id);
        const next = dialog.getByRole("link", { name: new RegExp(topic.title) });
        await next.getByText(ru.lesson.topicDestination, { exact: true }).waitFor();
        await next.click();
        await page.waitForURL((url) => !url.pathname.includes("/lessons/"));
        expect(new URL(page.url()).pathname).toBe("/ru/topics/" + topic.id);
        await page.getByRole("heading", { name: topic.title, level: 1 }).waitFor();
        const row = page.getByRole("link").filter({ hasText: lesson.title });
        expect(await row.innerText()).toContain(ru.topic.read);
        expect((await (await request("/api/dashboard", cookie)).json()).nextStep.kind).toBe(
          "first-track",
        );
      } finally {
        await browser.close();
      }
    },
  );

  test.runIf(!!chromePath())(
    "the first enrolled read celebrates once in place without inventing access or quiz credit",
    async () => {
      const ownerCookie = await signIn("enroll-author");
      const learnerCookie = await signIn("enroll-learner");
      const { user, handle } = await (await request("/api/me", ownerCookie)).json();
      const { user: learner } = await (await request("/api/me", learnerCookie)).json();
      const { db, origin } = env();
      const authorData = forUser(db, user.id);
      const learnerData = forUser(db, learner.id);
      await learnerData.updateProfile({ onboardedAt: new Date() });
      const track = await authorData.createTrack("Review after the first read");
      const other = await authorData.createTrack("Other track");
      const topic = await authorData.upsertTopic({
        slug: "first-enrolled-review",
        title: "Review after the first read",
      });
      const lesson = (await authorData.createLesson({
        topicId: topic.id,
        title: "Reading before Practice",
        blocks: [quiz],
      }))!;
      const followup = await authorData.upsertTopic({
        slug: "after-first-read",
        title: "Next topic",
      });
      const last = (await authorData.createLesson({
        topicId: followup.id,
        title: "Next Lesson",
        blocks: [theory("next", "Finish the programme.")],
      }))!;
      await authorData.attachTopics(track.id, [topic.slug, followup.slug]);
      await authorData.attachTopics(other.id, [topic.slug]);
      const open = (await authorData.createTrackExercise(track.id, {
        unlockedBy: [lesson.id],
        body: { ...explanation, title: "A named exercise" },
      }))!;
      const locked = (await authorData.createTrackExercise(track.id, {
        unlockedBy: [lesson.id, last.id],
        body: { ...explanation, title: "Not yet open" },
      }))!;
      await authorData.createTrackExercise(other.id, {
        unlockedBy: [lesson.id],
        body: { ...explanation, title: "Other track exercise" },
      });
      for (const trackToJoin of [track, other]) {
        await authorData.setTrackVisibility(trackToJoin.id, "public", true);
        expect(await learnerData.enrollTrack(handle, trackToJoin.slug)).toBeTruthy();
      }
      const path = "/api/lessons/" + lesson.id;
      const view = await request(path, learnerCookie);
      expect(await view.json()).toMatchObject({
        readAt: null,
        secondaryReview: { title: topic.title, href: null },
      });
      expect((await request("/api/exercises/" + open.id, learnerCookie)).status).toBe(404);

      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const context = await browser.newContext({ viewport: { width: 390, height: 720 } });
        const [name, value] = learnerCookie.split("=");
        await context.addCookies([{ name: name!, value: value!, url: origin }]);
        const page = await context.newPage();
        const second = await context.newPage();
        const href = origin + "/lessons/" + lesson.id + "?track=" + track.slug;
        await Promise.all([page.goto(href), second.goto(href)]);
        for (const tab of [page, second])
          await tab.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const footer = page.locator(".lesson-end");
        const mark = footer.getByRole("button", { name: en.lesson.markRead, exact: true });
        expect(await mark.getAttribute("aria-describedby")).toBeNull();
        expect(await footer.evaluate((el) => getComputedStyle(el).borderBlockStartWidth)).toBe(
          "0px",
        );
        expect(
          await page
            .locator(".lesson__end")
            .evaluate((el) => getComputedStyle(el).borderBlockStartWidth),
        ).toBe("1px");
        expect(await footer.locator(".lesson-end__review").count()).toBe(0);
        const firstPost = page.waitForResponse(
          (response) =>
            response.url() === origin + path + "/read" && response.request().method() === "POST",
        );
        await mark.press("Enter");
        const confirmed = await firstPost;
        expect(await confirmed.json()).toMatchObject({
          firstRead: true,
          exercise: { id: open.id, title: "A named exercise" },
        });
        expect(page.url()).toBe(href);
        const modal = page.getByRole("dialog", { name: en.lesson.read, exact: true });
        await modal.waitFor();
        expect(await modal.getByText(en.lesson.quizPending, { exact: true }).isVisible()).toBe(
          true,
        );
        expect(
          await modal.getByRole("link", { name: new RegExp(last.title) }).getAttribute("href"),
        ).toBe("/lessons/" + last.id + "?track=" + track.slug);
        expect(
          await modal.getByRole("link", { name: /A named exercise/ }).getAttribute("href"),
        ).toBe("/exercises/" + open.id);
        expect(await modal.getByText(/Not yet open|Other track exercise/).count()).toBe(0);
        expect((await request("/api/exercises/" + locked.id, learnerCookie)).status).toBe(404);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        await page.emulateMedia({ reducedMotion: "reduce" });
        const window = (await modal.boundingBox())!;
        const card = (await modal
          .getByRole("link", { name: new RegExp(last.title) })
          .boundingBox())!;
        const taskCard = (await modal
          .getByRole("link", { name: /A named exercise/ })
          .boundingBox())!;
        expect(
          Math.abs(card.x - window.x - (window.x + window.width - card.x - card.width)),
        ).toBeLessThan(2);
        expect(taskCard.x).toBe(card.x);
        expect(taskCard.width).toBe(card.width);
        expect(await modal.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
        expect(
          await modal.locator(".orbit-draw").evaluate((el) => getComputedStyle(el).animationName),
        ).toBe("none");
        await page.keyboard.press("Tab");
        const close = modal.getByRole("button", { name: en.lesson.completionDismiss, exact: true });
        expect(await close.evaluate((el) => el === document.activeElement)).toBe(true);
        expect(await close.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
        await page.keyboard.press("Escape");
        await modal.waitFor({ state: "hidden" });
        await page.waitForFunction(() =>
          document.activeElement?.classList.contains("lesson-end__next"),
        );
        const again = second.waitForResponse(
          (response) => response.url() === origin + path + "/read",
        );
        await second
          .locator(".lesson-end")
          .getByRole("button", { name: en.lesson.markRead })
          .click();
        expect(await (await again).json()).toMatchObject({ firstRead: false });
        await second.locator(".lesson-end__status").waitFor();
        expect(await second.getByRole("dialog", { name: en.lesson.read }).count()).toBe(0);

        await page.reload();
        expect(await modal.count()).toBe(0);
        const anchor = (await learnerData.getTopicBySlug(topic.slug))!;
        expect(
          await footer
            .getByRole("link", {
              name: en.lesson.reviewDestination.replace("{title}", topic.title),
              exact: true,
            })
            .getAttribute("href"),
        ).toBe("/reviews/" + anchor.id + "/practice?track=" + track.slug);

        // A dropped reply is not a second first read. If the following GET
        // also fails, retry the status check rather than submitting again.
        const lastHref = origin + "/lessons/" + last.id + "?track=" + track.slug;
        await page.goto(lastHref);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        let posts = 0;
        await page.route("**/api/lessons/" + last.id + "/read", async (route) => {
          posts++;
          expect((await route.fetch()).ok()).toBe(true);
          await route.abort("connectionreset");
        });
        await page.route("**/api/lessons/" + last.id, (route) => route.abort("connectionreset"), {
          times: 1,
        });
        await mark.click();
        const verify = footer.getByRole("button", { name: en.lesson.verifyRead, exact: true });
        await verify.waitFor();
        const alert = footer.getByRole("alert");
        expect(await alert.innerText()).toContain(en.lesson.verifyReadError);
        expect(await verify.getAttribute("aria-describedby")).toBe(await alert.getAttribute("id"));
        expect(await modal.count()).toBe(0);
        await verify.click();
        await footer.locator(".lesson-end__status").waitFor();
        expect(posts).toBe(1);
        expect(page.url()).toBe(lastHref);
        expect(await modal.count()).toBe(0);
      } finally {
        await browser.close();
      }
    },
    45000,
  );

  test("Lesson Quiz checks disclose one answer to its Owner and only final submission records it", async () => {
    const cookie = await signIn("lesson-viewer");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    const topic = await data.upsertTopic({ slug: "lesson-quiz-check", title: "Loops" });
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Loop control",
      blocks: [quiz],
    }))!;
    const path = "/api/lessons/" + lesson.id;
    const url = path + "/quiz/check";
    const view = async () => (await request(path, cookie)).json();
    const { quizRevision: revision } = await view();
    const body = {
      lessonId: lesson.id,
      blockId: quiz.id,
      revision,
      questionIndex: 0,
      response: { choice: 1, confidence: "unsure" },
    };
    const check = (input: unknown, session = cookie) =>
      request(url + "/check", session, "POST", input);
    expect((await check(body, "")).status).toBe(401);
    expect((await check(body, await signIn("reader"))).status).toBe(404);
    expect(
      (await request(path + "/quiz/try/check", cookie, "POST", { ...body, blockId: "try" })).status,
    ).toBe(404);
    expect((await check({ ...body, questionIndex: 1 })).status).toBe(400);
    expect((await check({ ...body, response: { choice: 2 } })).status).toBe(400);
    expect((await check({ ...body, response: { unknown: true, confidence: "sure" } })).status).toBe(
      400,
    );
    expect(await (await check(body)).json()).toEqual({
      correct: false,
      correctIndex: 0,
      explanation: quiz.questions[0]!.explanation,
    });
    expect(
      (await (await check({ ...body, response: { unknown: true } })).json()).correct,
    ).toBeNull();
    await data.updateLesson(lesson.id, { summary: "Updated" });
    expect((await check(body)).status).toBe(409);
    const submit = (revision: string) =>
      request(url, cookie, "POST", { revision, answers: [body.response] });
    expect((await submit(revision)).status).toBe(409);
    expect(await data.latestQuizAttempts(lesson.id)).toEqual([]);
    expect(await (await submit((await view()).quizRevision)).json()).toMatchObject({
      correct: 0,
      total: 1,
      perQuestion: [false],
      questionResults: [{ confidence: "unsure" }],
    });
    expect(
      (await data.getProgress()).recentQuizAttempts.filter((a) => a.lessonId === lesson.id),
    ).toHaveLength(1);
  });

  test.runIf(!!chromePath())(
    "the final Lesson check submits once and a failed submission retains the checked answers",
    async () => {
      const cookie = await signIn("lesson-viewer");
      const { user } = await (await request("/api/me", cookie)).json();
      const { db, origin } = env();
      const owner = forUser(db, user.id);
      await owner.updateProfile({ onboardedAt: new Date() });
      const topic = await owner.upsertTopic({ slug: "counting", title: "Counting" });
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        async function visit(path: string) {
          await page.goto(origin + path);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        }
        await checkIndependentQuizzes({ page, owner, visit, topicId: topic.id });
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  async function countingQuiz(name: string) {
    const cookie = await signIn(name);
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    const track = await data.createTrack({
      title: "Counting",
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await data.upsertTopic({ slug: "sums", title: "Sums", language: "en" });
    await data.attachTopics(track.id, [topic.slug]);
    await data.setReadingLanguage(track.id, "ru");
    const sum = {
      prompt: "What is 2 + 2?",
      options: [{ text: "4" }, { text: "5" }],
      correctIndex: 0,
      explanation: "Two pairs make four.",
      variants: [{ prompt: "Count two pairs." }],
    };
    const next = {
      prompt: "What follows 5?",
      options: [{ text: "5" }, { text: "6" }],
      correctIndex: 1,
      explanation: "Add one.",
    };
    const lesson = (await data.createLesson({
      title: "Count",
      topicId: topic.id,
      blocks: [{ ...quiz, questions: [sum, next] }],
    }))!;
    const texts = [
      {
        ...sum,
        prompt: "Сколько будет 2 + 2?",
        explanation: "Две пары дают четыре.",
        variants: [{ prompt: "Посчитайте две пары." }],
      },
      { ...next, prompt: "Что идёт после 5?", explanation: "Прибавьте один." },
    ];
    await data.updateLessonBlock(lesson.id, quiz.id, { questions: texts }, "ru");
    const lessonPath = "/api/lessons/" + lesson.id;
    const reordered = { ...sum, options: [{ text: "5" }, { text: "4" }], correctIndex: 1 };
    return { data, cookie, track, lesson, topic, sum, next, texts, reordered, lessonPath };
  }

  test.runIf(!!chromePath())(
    "the Lesson shows the final explanation once answered and restores a collapsed translated Quiz",
    async () => {
      const { data, cookie, lesson, next, texts, reordered, lessonPath } =
        await countingQuiz("quiz-lang");
      await data.updateProfile({ onboardedAt: new Date() });
      const translated = {
        prompt: texts[1]!.prompt,
        options: [{ text: "пять" }, { text: "шесть" }],
      };
      await data.updateLessonBlock(lesson.id, quiz.id, { questions: [texts[0], translated] }, "ru");
      await data.updateLesson(lesson.id, { blocks: [{ ...quiz, questions: [reordered, next] }] });

      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage({ viewport: { width: 320, height: 568 } });
        const { origin } = env();
        let submissions = 0;
        page.on("request", (req) => {
          if (req.method() === "POST" && req.url() === origin + lessonPath + "/quiz/" + quiz.id)
            submissions++;
        });
        const [name, value] = cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        await page.goto(origin + "/lessons/" + lesson.id);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const block = page.locator("#lesson-block-check");
        async function expectLanguage(text: string, lang: string) {
          const element = block.getByText(text, { exact: true }).first();
          expect
            .soft(await element.evaluate((el) => el.closest("[lang]")?.getAttribute("lang")), text)
            .toBe(lang);
        }
        const questions = [
          [reordered, "en"],
          [translated, "ru"],
        ] as const;
        for (const [i, [q, lang]] of questions.entries()) {
          await expectLanguage(q.prompt, lang);
          await expectLanguage(q.options[1]!.text, lang);
          await expectLanguage(en.quiz.unknown, "en");
          await block.getByRole("radio").nth(1).check();
          await block.getByRole("button", { name: en.quiz.submitSure }).press("Enter");
          if (i === 0) {
            await expectLanguage(reordered.explanation, "en");
            await block.getByRole("button", { name: en.review.nextQuestion }).click();
          }
        }
        await block.locator(".quiz-result").waitFor();
        const rows = block.locator("details");
        const expanded = () => rows.evaluateAll((els) => els.map((el) => el.hasAttribute("open")));
        expect(await expanded()).toEqual([false, true]);
        const explanation = rows.last().getByText(next.explanation, { exact: true });
        expect(await explanation.isVisible()).toBe(true);
        await checkFinalFeedback(rows.last(), en.quiz.right);
        expect(await block.locator(".quiz-result h3").innerText()).toMatch(/2 of 2/i);
        expect(submissions).toBe(1);
        await page.goto(origin + "/ru/lessons/" + lesson.id);
        expect(await expanded()).toEqual([false, false]);
        expect(await explanation.isVisible()).toBe(false);
        expect(submissions).toBe(1);
        for (const row of await block.locator("summary").all()) await row.click();
        for (const [q, lang] of questions) {
          await expectLanguage(q.prompt, lang);
          await expectLanguage(q.options[1]!.text, lang);
        }
        await expectLanguage(reordered.explanation, "en");
        await expectLanguage(next.explanation, "en");
        await expectLanguage(ru.quiz.sure, "ru");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test("concurrent Quiz submissions share one result and a new submission ID starts another Attempt", async () => {
    const { data, cookie, lesson, topic, texts, lessonPath } = await countingQuiz("lesson-viewer");
    const { quizRevision: revision } = await (await request(lessonPath, cookie)).json();
    const submissionId = crypto.randomUUID();
    const submit = async (id: string, version?: string) => {
      const response = await request(lessonPath + "/quiz/check", cookie, "POST", {
        submissionId: id,
        answers: [0, 1],
        revision: version,
      });
      expect(response.status).toBe(200);
      return response.json();
    };
    const attempts = async () =>
      (await data.getProgress()).recentQuizAttempts.filter((a) => a.lessonId === lesson.id);
    const [first, concurrent] = await Promise.all([
      submit(submissionId, revision),
      submit(submissionId, revision),
    ]);
    expect(first).toMatchObject({
      correct: 2,
      mastery: 2,
      feedback: texts.map(({ explanation }) => ({ explanation })),
    });
    expect(concurrent).toEqual(first);
    expect(await attempts()).toHaveLength(1);

    await data.updateLessonBlock(
      lesson.id,
      quiz.id,
      {
        questions: texts.map((q) => ({ ...q, explanation: "Новое объяснение." })),
      },
      "ru",
    );
    const assessment = await data.setMastery(topic.id, 1, "Reassessed after submission");
    expect(await submit(submissionId, revision)).toEqual(first);
    expect(await data.getMastery(topic.id)).toEqual(assessment);
    expect(await attempts()).toHaveLength(1);
    expect(await submit(crypto.randomUUID())).toMatchObject({ correct: 2, mastery: 2 });
    expect(await attempts()).toHaveLength(2);
  });

  test("reloading a translated Quiz shows feedback only for a matching original snapshot", async () => {
    const { data, cookie, lesson, next, texts, reordered, lessonPath } =
      await countingQuiz("saved-quiz");
    const view = async () => (await (await request(lessonPath, cookie)).json()).quizAttempts;
    await data.updateProfile({ onboardedAt: new Date() });
    await data.markLessonRead(lesson.id);
    const saved = (await data.recordQuizAttempt(lesson.id, quiz.id, [1, 1], "ui"))!;
    expect(await view()).toMatchObject([
      {
        correct: 1,
        total: 2,
        perQuestion: [false, true],
        feedback: texts.map(({ correctIndex, explanation }) => ({ correctIndex, explanation })),
      },
    ]);
    const scoreOnly = [{ lessonId: lesson.id, blockId: quiz.id, correct: 1, total: 2 }];
    await data.updateLesson(lesson.id, { blocks: [{ ...quiz, questions: [reordered, next] }] });
    expect(await view()).toEqual(scoreOnly);
    const html = await (await request("/lessons/" + lesson.id, cookie)).text();
    const footer = html.match(/<footer[^>]*class="lesson__end"[^>]*>([\s\S]*?)<\/footer>/)?.[1];
    expect(footer).toContain(en.lesson.quizPending);
    expect((await data.getLessonDetails(lesson.id))?.mastery).toBe(1);
    await data.updateLesson(lesson.id, { blocks: lesson.blocks });
    // Older Attempts can have an empty snapshot or an unknown Question Hash.
    for (const snapshot of [
      [],
      saved.questionResults.map((q, i) => (i ? q : { ...q, hash: null })),
    ]) {
      await env().db.$client.query("update quiz_attempts set question_results=$1 where id=$2", [
        JSON.stringify(snapshot),
        saved.id,
      ]);
      expect(await view()).toEqual(scoreOnly);
    }
  });

  test("translated option feedback follows the checked answer and a feedback edit stales the Translation", async () => {
    const { data, cookie, track, lesson, sum, next, texts, lessonPath } =
      await countingQuiz("choice-feedback");
    const options = [
      { text: "4" },
      { text: "5", feedback: "Counting the starting point adds one." },
    ];
    const translatedOptions = [
      { text: "Четыре" },
      { text: "Пять", feedback: "Начальная точка не добавляет единицу." },
    ];
    await data.updateLessonBlock(lesson.id, quiz.id, {
      ...quiz,
      questions: [{ ...sum, options }, next],
    });
    await data.updateLessonBlock(
      lesson.id,
      quiz.id,
      { questions: [{ ...texts[0], options: translatedOptions }, texts[1]] },
      "ru",
    );
    const view = await (await request(lessonPath, cookie)).json();
    expect(view.lesson.blocks[0].questions[0].options).toEqual(["Четыре", "Пять"]);
    const checked = await request(lessonPath + "/quiz/check/check", cookie, "POST", {
      lessonId: lesson.id,
      blockId: quiz.id,
      revision: view.quizRevision,
      questionIndex: 0,
      response: { choice: 1 },
    });
    expect(await checked.json()).toMatchObject({
      correct: false,
      optionFeedback: translatedOptions[1]!.feedback,
      explanation: texts[0]!.explanation,
    });
    await data.editLessonBlocks(lesson.id, [
      {
        op: "patch",
        blockId: quiz.id,
        set: { "questions[0].options[1].feedback": "Start from zero." },
      },
    ]);
    expect((await data.getTranslationStatus(track.id, "ru"))?.lessons[0]?.languages).toMatchObject([
      { status: "stale" },
    ]);
    const stale = await (await request(lessonPath, cookie)).json();
    expect(stale.lesson.blocks[0].questions[0].options).toEqual(["4", "5"]);
  });

  test.each(["options", "questions"])(
    "Lesson checks and stores original answers after reordering %s",
    async (order) => {
      const { data, cookie, lesson, sum, next, texts, reordered, lessonPath } = await countingQuiz(
        "lesson-order-" + order,
      );
      const view = async () => (await request(lessonPath, cookie)).json();
      const before = await view();
      expect(before.lesson.blocks[0].questions).toMatchObject(
        texts.map(({ prompt, options }) => ({ prompt, options: options.map((o) => o.text) })),
      );
      const questions = order === "options" ? [reordered, next] : [next, sum];
      await data.updateLesson(lesson.id, { blocks: [{ ...quiz, questions }] });
      const shown = await view();
      const expected = order === "options" ? [reordered, texts[1]!] : questions;
      expect(shown.lesson.blocks[0].questions).toEqual(
        expected.map(({ prompt, options }, i) => ({
          prompt,
          options: options.map((o) => o.text),
          lang: order === "options" && i === 1 ? "ru" : "en",
        })),
      );
      const answers = questions.map((q) => q.correctIndex);
      const endpoint = lessonPath + "/quiz/check";
      expect(
        (await request(endpoint, cookie, "POST", { revision: before.quizRevision, answers }))
          .status,
      ).toBe(409);
      for (const [questionIndex, q] of expected.entries()) {
        const result = await request(endpoint + "/check", cookie, "POST", {
          lessonId: lesson.id,
          blockId: quiz.id,
          revision: shown.quizRevision,
          questionIndex,
          response: { choice: answers[questionIndex] },
        });
        expect(await result.json()).toMatchObject({
          correct: true,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
        });
      }
      const result = await request(endpoint, cookie, "POST", {
        revision: shown.quizRevision,
        answers,
      });
      expect(await result.json()).toMatchObject({
        correct: 2,
        total: 2,
        questionResults: questions.map((q) => ({
          prompt: q.prompt,
          chosen: q.options[q.correctIndex]!.text,
          correct: true,
        })),
      });
      expect(await data.latestQuizAttempts(lesson.id)).toMatchObject([
        { answers, correct: 2, total: 2 },
      ]);
      const refreshed =
        order === "options"
          ? [{ ...texts[0]!, options: reordered.options, correctIndex: 1 }, texts[1]!]
          : [texts[1]!, texts[0]!];
      await data.updateLesson(lesson.id, { blocks: [{ ...quiz, questions: refreshed }] }, "ru");
      expect((await view()).lesson.blocks[0].questions).toEqual(
        refreshed.map(({ prompt, options }) => ({
          prompt,
          options: options.map((o) => o.text),
          lang: "ru",
        })),
      );
    },
  );

  test("Practice checks a reordered Quiz and records first responses separately from its Re-ask", async () => {
    const { data, cookie, lesson, topic, reordered, next, texts } =
      await countingQuiz("practice-order");
    await data.markLessonRead(lesson.id);
    const path = "/api/reviews/" + topic.id + "/practice";
    const view = async () => (await request(path, cookie)).json();
    const before = await view();
    expect(before.questions).toContainEqual(expect.objectContaining({ prompt: texts[0]!.prompt }));
    await data.editLessonBlocks(lesson.id, [
      { op: "update", blockId: quiz.id, block: { ...quiz, questions: [reordered, next] } },
    ]);
    const shown = await view();
    expect(shown.questions).toContainEqual(
      expect.objectContaining({
        index: 0,
        prompt: reordered.prompt,
        options: ["5", "4"],
        lang: "en",
      }),
    );
    expect(shown.questions).toContainEqual(
      expect.objectContaining({ index: 1, prompt: texts[1]!.prompt, lang: "ru" }),
    );
    const answer = {
      lessonId: lesson.id,
      blockId: quiz.id,
      questionIndex: 0,
      response: { choice: 0 },
    };
    const check = (revision: string, choice: number) =>
      request(path + "/check", cookie, "POST", { ...answer, revision, response: { choice } });
    const reask = { questionIndex: 0, variant: 0, response: { choice: 1 } };
    const submit = (revision: string) =>
      request(path, cookie, "POST", {
        revision,
        answers: [{ lessonId: lesson.id, blockId: quiz.id, answers: [0, 1], reasks: [reask] }],
      });
    expect((await check(before.revision, 0)).status).toBe(409);
    expect((await submit(before.revision)).status).toBe(409);
    expect(await (await check(shown.revision, 0)).json()).toEqual({
      correct: false,
      correctIndex: 1,
      explanation: reordered.explanation,
      variant: { index: 0, prompt: "Count two pairs." },
    });
    expect(await (await check(shown.revision, 1)).json()).toMatchObject({
      correct: true,
      correctIndex: 1,
    });
    expect(await data.latestQuizAttempts(lesson.id)).toEqual([]);
    expect(await (await submit(shown.revision)).json()).toMatchObject({
      correct: 1,
      total: 2,
      mastery: 1,
      verdict: "partial",
      results: [
        {
          perQuestion: [false, true],
          reasks: [{ ...reask, correct: true }],
          questionResults: [
            { prompt: reordered.prompt, chosen: "5", correct: false },
            { prompt: next.prompt, chosen: "6", correct: true },
          ],
        },
      ],
    });
    expect(await data.latestQuizAttempts(lesson.id)).toMatchObject([
      { answers: [0, 1], correct: 1, total: 2 },
    ]);
    const reviews = await data.listReviews();
    expect([...reviews.due, ...reviews.upcoming]).toContainEqual(
      expect.objectContaining({
        topicId: topic.id,
        lastResult: "partial",
        practiceCorrect: 1,
        practiceTotal: 2,
      }),
    );
    const previousRevision = (await view()).revision;
    const refreshed = { ...texts[0]!, options: reordered.options, correctIndex: 1 };
    await data.updateLessonBlock(lesson.id, quiz.id, { questions: [refreshed, texts[1]] }, "ru");
    expect((await check(previousRevision, 0)).status).toBe(409);
    expect((await submit(previousRevision)).status).toBe(409);
    const fresh = await view();
    expect(fresh.questions).toContainEqual(
      expect.objectContaining({
        index: 0,
        prompt: refreshed.prompt,
        options: reordered.options.map((o) => o.text),
      }),
    );
    expect(await (await check(fresh.revision, 0)).json()).toMatchObject({
      correct: false,
      correctIndex: 1,
      explanation: refreshed.explanation,
      variant: { index: 0, prompt: "Посчитайте две пары." },
    });

    const variants = [{ prompt: "Count the shoes in two pairs." }];
    await data.updateLessonBlock(lesson.id, quiz.id, {
      ...quiz,
      questions: [{ ...reordered, variants }, next],
    });
    const withReask = await view();
    expect(withReask.questions).toContainEqual(
      expect.objectContaining({ prompt: refreshed.prompt, lang: "ru" }),
    );
    expect(await (await check(withReask.revision, 0)).json()).toMatchObject({
      variant: { prompt: variants[0]!.prompt, promptLang: "en" },
    });
  });

  test("the reader keeps a Reading Language per Track and shows translation banners", async () => {
    const cookie = await signIn("reading-lang");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    const other = await signIn("reading-lang-other");
    await data.updateProfile({ onboardedAt: new Date(), preferredLanguage: "en" });
    const track = await data.createTrack({
      title: "Loops",
      language: "en",
      description:
        "How loops stop. Trace the exit.\n- Identify a condition\n- Explain a break\n\nBring a debugger.",
      availableLanguages: ["en", "ru"],
    });
    await data.updateTrack(track.id, {
      translation: { language: "ru", title: "Циклы", description: "Как остановить цикл." },
    });
    const topic = await data.upsertTopic({
      slug: "loops-" + track.id.slice(0, 8),
      title: "Loops",
      summary: "Stopping a loop.",
      language: "en",
    });
    await data.updateTopic(topic.id, {
      language: "ru",
      title: "Циклы",
      summary: "Как остановить цикл.",
    });
    await data.attachTopics(track.id, [topic.slug]);
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Stop",
      blocks: [
        theory("one", "The original paragraph."),
        theory("two", "Still the original."),
        quiz,
      ],
    }))!;
    await data.updateLesson(
      lesson.id,
      {
        title: "Остановка",
        blocks: [{ id: "one", type: "theory", markdown: "Переведённый абзац." }],
      },
      "ru",
    );
    const staleLesson = (await data.createLesson({
      topicId: topic.id,
      title: "Drift",
      blocks: [theory("body", "The original drifted.")],
    }))!;
    await data.updateLesson(
      staleLesson.id,
      {
        title: "Смещение",
        blocks: [{ id: "body", type: "theory", markdown: "Переведённый сдвиг." }],
      },
      "ru",
    );
    await data.updateLesson(staleLesson.id, { summary: "The original moved on." });
    const missing = (await data.createLesson({
      topicId: topic.id,
      title: "Gap",
      blocks: [theory("gap", "Nobody translated this.")],
    }))!;
    const single = await data.createTrack({ title: "Only English", language: "en" });
    await data.attachTopics(single.id, [topic.slug]);

    const headers = (locale: "ru" | "en", trackRef?: string) => ({
      cookie,
      accept: "application/json",
      "content-type": "application/json",
      "x-startodel-locale": locale,
      ...(trackRef ? { "x-startodel-track": trackRef } : {}),
    });
    async function api(
      path: string,
      locale: "ru" | "en" = "ru",
      trackRef?: string,
      method = "GET",
      body?: unknown,
    ) {
      const response = await fetch(env().origin + path, {
        method,
        headers: headers(locale, trackRef),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      expect(response.status, path).toBeLessThan(500);
      return response;
    }

    const englishDefault = await (await api("/api/tracks/" + track.slug + "/graph", "en")).json();
    expect(englishDefault.readingLanguage).toBe("en");
    expect(englishDefault.track.title).toBe("Loops");
    const graph = await (await api("/api/tracks/" + track.slug + "/graph")).json();
    expect(graph.readingLanguage).toBe("ru");
    expect(graph.track).toMatchObject({
      title: "Циклы",
      description: "Как остановить цикл.",
      language: "en",
      translation: "up_to_date",
      lang: "ru",
    });
    expect(graph.topics[0]).toMatchObject({
      title: "Циклы",
      translation: "up_to_date",
      lang: "ru",
    });
    const outline = [
      { id: lesson.id, title: "Остановка", lang: "ru" },
      { id: staleLesson.id, title: "Смещение", lang: "ru" },
      { id: missing.id, title: "Gap", lang: "en" },
    ];
    expect(graph.programme).toMatchObject(outline);
    const defaultPage = await fetch(env().origin + "/ru/tracks/" + track.slug, {
      headers: { cookie, accept: "text/html" },
    });
    expect(defaultPage.status).toBe(200);
    expect(await defaultPage.text()).toContain("Циклы");

    const viewed = await (await api("/api/lessons/" + lesson.id, "ru", track.slug)).json();
    expect(viewed.readingLanguage).toBe("ru");
    expect(viewed.programme).toMatchObject(outline);
    expect(viewed.lesson).toMatchObject({
      title: "Остановка",
      translation: "up_to_date",
      lang: "ru",
      language: "en",
    });
    expect(viewed.lesson.blocks[0].markdown).toBe("Переведённый абзац.");
    expect(viewed.lesson.blocks[1].markdown).toBe("Still the original.");
    expect(viewed.lesson.blocks[2].questions[0].prompt).toBe("Which stops?");
    expect(viewed.lesson.blockLanguages).toMatchObject({
      one: "ru",
      two: "en",
      check: "en",
    });
    expect(viewed.lesson.blocks).toHaveLength(3);
    expect(viewed.topic.title).toBe("Циклы");

    const checkPath = "/api/lessons/" + lesson.id + "/quiz/check/check";
    const checkBody = {
      revision: viewed.quizRevision,
      lessonId: lesson.id,
      blockId: "check",
      questionIndex: 0,
      response: { choice: 0, confidence: "sure" },
    };
    expect((await api(checkPath, "ru", track.slug, "POST", checkBody)).status).toBe(200);
    await data.updateLesson(lesson.id, { title: viewed.lesson.title }, "ru");
    expect((await api(checkPath, "ru", track.slug, "POST", checkBody)).status).toBe(409);
    expect(
      (
        await api("/api/lessons/" + lesson.id + "/quiz/check", "ru", track.slug, "POST", {
          revision: viewed.quizRevision,
          answers: [0],
        })
      ).status,
    ).toBe(409);
    const stale = await (await api("/api/lessons/" + staleLesson.id, "ru", track.slug)).json();
    expect(stale.lesson).toMatchObject({
      title: "Смещение",
      translation: "stale",
      lang: "ru",
    });
    expect(stale.lesson.blocks[0].markdown).toBe("Переведённый сдвиг.");

    const gap = await (await api("/api/lessons/" + missing.id, "ru", track.slug)).json();
    expect(gap.lesson).toMatchObject({
      title: "Gap",
      translation: "missing",
      lang: "en",
    });
    expect(gap.lesson.blocks[0].markdown).toBe("Nobody translated this.");

    const read = await data.markLessonRead(lesson.id);
    const attempt = await data.recordQuizAttempt(lesson.id, "check", [0], "ui");
    await data.setMastery(topic.id, 2, "showed the trace");
    const before = await env().db.$client.query(
      `select revision, reading_language,
         (select count(*) from quiz_attempts where user_id = $1 and lesson_id = $2) as attempts,
         (select count(*) from lesson_progress where user_id = $1 and lesson_id = $2) as progress,
         (select level from topic_mastery where user_id = $1 and topic_id = $3) as mastery
       from tracks where id = $4`,
      [user.id, lesson.id, topic.id, track.id],
    );

    expect(
      (
        await api("/api/tracks/" + track.id + "/reading-language", "ru", undefined, "PATCH", {
          language: "nope",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api("/api/tracks/" + track.id + "/reading-language", "ru", undefined, "PATCH", {
          language: "pt-br",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await fetch(env().origin + "/api/tracks/" + track.id + "/reading-language", {
          method: "PATCH",
          headers: { ...headers("en"), cookie: other },
          body: JSON.stringify({ language: "ru" }),
        })
      ).status,
    ).toBe(404);

    const saved = await api(
      "/api/tracks/" + track.slug + "/reading-language",
      "ru",
      undefined,
      "PATCH",
      { language: "en" },
    );
    expect(saved.status).toBe(200);
    const remembered = await (await api("/api/tracks/" + track.slug + "/graph", "ru")).json();
    expect(remembered.readingLanguage).toBe("en");
    expect(remembered.track.title).toBe("Loops");
    const after = await env().db.$client.query(
      `select revision, reading_language,
         (select count(*) from quiz_attempts where user_id = $1 and lesson_id = $2) as attempts,
         (select count(*) from lesson_progress where user_id = $1 and lesson_id = $2) as progress,
         (select level from topic_mastery where user_id = $1 and topic_id = $3) as mastery
       from tracks where id = $4`,
      [user.id, lesson.id, topic.id, track.id],
    );
    expect(after.rows[0]).toEqual({ ...before.rows[0], reading_language: "en" });
    expect(read?.readAt).toBeInstanceOf(Date);
    expect(attempt?.correct).toBe(1);

    await api("/api/tracks/" + track.id + "/reading-language", "en", undefined, "PATCH", {
      language: "ru",
    });
    await data.recordReviewResult(topic.id, "weak");
    const practice = await (
      await api("/api/reviews/" + topic.id + "/practice", "en", track.slug)
    ).json();
    expect(practice.readingLanguage).toBe("ru");
    expect(practice.questions.map((question: { prompt: string }) => question.prompt)).toContain(
      "Which stops?",
    );
    expect(JSON.stringify(practice)).not.toMatch(/"correctIndex"|"explanation"|leaves the loop/);
    expect(practice.title).toBe("Циклы");
    const practiceResult = await api(
      "/api/reviews/" + topic.id + "/practice",
      "ru",
      track.slug,
      "POST",
      {
        revision: practice.revision,
        answers: [
          {
            lessonId: lesson.id,
            blockId: "check",
            answers: [{ unknown: true }],
          },
        ],
      },
    );
    expect(practiceResult.status).toBe(200);
    expect(await practiceResult.json()).toMatchObject({
      correct: 0,
      total: 1,
      results: [
        {
          blockId: "check",
          perQuestion: [null],
          questionResults: [{ unknown: true, correct: null }],
          feedback: [{ correctIndex: 0, explanation: "break leaves the loop." }],
        },
      ],
    });

    const scored = await api(
      "/api/lessons/" + lesson.id + "/quiz/check",
      "ru",
      track.slug,
      "POST",
      { answers: [0] },
    );
    expect(scored.status).toBe(200);
    const judgment = await scored.json();
    expect(judgment.perQuestion).toEqual([true]);
    expect(judgment.feedback[0].explanation).toBe("break leaves the loop.");

    async function page(path: string) {
      const response = await fetch(env().origin + path, {
        headers: { cookie, accept: "text/html" },
        redirect: "manual",
      });
      expect(response.status, path).toBe(200);
      return (await response.text()).split('<script type="application/json"')[0]!;
    }

    const russianTrack = await page("/ru/tracks/" + track.slug);
    expect(russianTrack).toContain("Циклы");
    expect(russianTrack).not.toContain(ru.reading.label);
    expect(russianTrack).toContain('lang="ru"');

    const russianPractice = await page("/ru/tracks/" + track.slug + "/exercises");
    expect(russianPractice).toContain("Циклы");
    expect(russianPractice).not.toContain(ru.reading.label);

    const missingPage = await page("/ru/lessons/" + missing.id + "?track=" + track.slug);
    expect(missingPage).toContain(ru.reading.missingTitle);
    expect(missingPage).toContain(ru.reading.missing);
    expect(missingPage).toContain("Nobody translated this.");
    expect(missingPage).toContain('lang="en"');
    expect(missingPage).not.toContain(ru.reading.staleTitle);

    const stalePage = await page("/ru/lessons/" + staleLesson.id + "?track=" + track.slug);
    expect(stalePage).toContain("Переведённый сдвиг.");
    expect(stalePage).toContain(ru.reading.staleTitle);
    expect(stalePage).toContain(ru.reading.original);
    expect(stalePage).toContain("language=en");

    const mixedPage = await page("/ru/lessons/" + lesson.id + "?track=" + track.slug);
    expect(mixedPage).toContain("Переведённый абзац.");
    expect(mixedPage).toContain("Still the original.");
    expect(mixedPage).toContain('lang="ru"');
    expect(mixedPage).toContain('lang="en"');
    expect(mixedPage).toContain(ru.lesson.read);
    expect(mixedPage).not.toContain(ru.reading.missingTitle);

    const singlePage = await page("/ru/tracks/" + single.slug);
    expect(singlePage).not.toContain(ru.reading.label);
    expect(singlePage).toContain("Only English");

    const switching = await fetch(env().origin + "/tracks/" + track.slug + "?language=en", {
      headers: { cookie, accept: "text/html" },
      redirect: "manual",
    });
    expect([200, 302]).toContain(switching.status);
    const followed = await page("/tracks/" + track.slug);
    expect(followed).toContain("Loops");
    const header = followed.match(/<div[^>]*class="s-track-about"[^>]*>[\s\S]*?<\/div>/)?.[0];
    expect(header).toMatch(
      /<p\b[^>]*\slang="en"[^>]*>\s*(?:<!--\[-->)?How loops stop\. Trace the exit\.(?:<!--\]-->)?\s*<\/p>/,
    );
    expect(header).not.toMatch(/Identify a condition|Explain a break|Bring a debugger/);
    expect(followed).not.toContain(en.reading.label);
    expect(followed).not.toContain("Циклы");
  });

  test("the dashboard separates a finished Track, a blocked Track and a Review due today", async () => {
    const cookie = await signIn("finished-dashboard");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack("Queues");
    const topic = await data.upsertTopic({ slug: "events", title: "Events" });
    await data.attachTopics(track.id, [topic.slug]);
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Send",
      blocks: [quiz],
    }))!;
    await data.markLessonRead(lesson.id);
    const exercise = (await data.createTrackExercise(track.id, {
      unlockedBy: [lesson.id],
      body: {
        type: "exercise",
        introduction: "Name the order.",
        statement: {
          goal: "Explain the order.",
          requirements: [],
          examples: [],
          constraints: [],
          estimatedMinutes: 5,
        },
        difficulty: "easy",
        capstone: false,
        kind: "explain",
        files: [],
        checks: [],
        hints: [],
        rubric: ["Names the order."],
        explanation: "Send, then receive.",
      },
    }))!;

    async function page(path: string) {
      const response = await request(path, cookie);
      expect(response.status, path).toBe(200);
      return (await response.text()).split('<script type="application/json"')[0]!;
    }

    const due = await page("/ru/dashboard");
    expect(due).toContain(ru.next.reviewKind);
    expect(due).toContain(">" + topic.title + "</h2>");
    expect(due).not.toContain(ru.next.plan);
    expect(due).not.toContain(ru.track.allRead);

    await data.recordReviewResult(topic.id, "strong");
    const queue = await (await request("/api/reviews", cookie)).json();
    const upcoming = queue.upcoming[0];
    expect(upcoming?.topicId).toBe(topic.id);
    expect(nextStep(await data.getNextStepState())).toMatchObject({
      href: "/tracks/" + track.slug + "/exercises",
      unsolvedExercises: 1,
    });
    const date = new Intl.DateTimeFormat("ru", {
      day: "numeric",
      month: "long",
      timeZone: queue.timeZone,
    }).format(new Date(upcoming.dueAt));
    for (const [prefix, messages, formatted] of [
      ["/ru", ru, date],
      [
        "",
        en,
        new Intl.DateTimeFormat("en", {
          day: "numeric",
          month: "long",
          timeZone: queue.timeZone,
        }).format(new Date(upcoming.dueAt)),
      ],
    ] as const) {
      const html = await page(prefix + "/dashboard");
      const card = html.match(/<section class="s-next"[\s\S]*?<\/section>/)?.[0] ?? "";
      expect(card).toContain(messages.track.allRead);
      expect(card).toContain(messages.track.openPractice);
      expect(card).toContain(prefix ? "Осталась 1 задача" : "1 exercise still open");
      expect(card).toContain(prefix + "/tracks/" + track.slug + "/exercises");
      expect(card).toContain(messages.next.completeReview.replace("{date}", formatted));
      expect(card).not.toContain(messages.next.plan);
      expect(card).not.toContain(messages.next.planPrompt);
      expect(card).not.toContain(messages.dashboard.completed);
    }

    await env().db.$client.query(
      "insert into track_exercise_outcomes(user_id, exercise_owner_id, exercise_id, outcome) values ($1,$1,$2,'solved')",
      [user.id, exercise.id],
    );
    for (const [prefix, messages] of [
      ["/ru", ru],
      ["", en],
    ] as const) {
      const html = await page(prefix + "/dashboard");
      const card = html.match(/<section class="s-next"[\s\S]*?<\/section>/)?.[0] ?? "";
      expect(card).toContain(messages.dashboard.completed);
      expect(card).toContain(messages.homeStart.browse);
      expect(card).not.toContain(messages.track.allRead);
      expect(card).not.toContain(messages.track.openPractice);
    }

    await env().db.$client.query(
      "update review_items set due_at=now() where user_id=$1 and topic_id=$2",
      [user.id, topic.id],
    );
    const again = await page("/dashboard");
    expect(again).toContain(en.next.reviewKind);
    expect(again).not.toContain(en.track.allRead);

    const gate = await data.upsertTopic({ slug: "gate", title: "Gate" });
    const held = await data.upsertTopic({ slug: "held", title: "Held" });
    const blocked = await data.createTrack("Locks");
    await data.createLesson({ topicId: gate.id, title: "Closed" });
    await data.attachTopics(blocked.id, [held.slug]);
    await data.createLesson({ topicId: held.id, title: "Waiting" });
    await data.addEdge(gate.id, held.id);
    await data.recordReviewResult(topic.id, "strong");
    const plan = await page("/ru/dashboard");
    expect(plan).toContain(ru.next.plan);
    expect(plan).toContain(ru.next.planPrompt);
    expect(plan).not.toContain(ru.track.allRead);
  });

  test("TrackOverview separates read Lessons, solved Exercises and a Track with none", async () => {
    const cookie = await signIn("finished-overview");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    const track = await data.createTrack("Queues");
    const topic = await data.upsertTopic({ slug: "events", title: "Events" });
    await data.attachTopics(track.id, [topic.slug]);
    const lesson = (await data.createLesson({ topicId: topic.id, title: "Send" }))!;
    const first = (await data.createTrackExercise(track.id, {
      unlockedBy: [lesson.id],
      body: {
        type: "exercise",
        introduction: "Name the order.",
        statement: {
          goal: "Explain the first step.",
          requirements: [],
          examples: [],
          constraints: [],
          estimatedMinutes: 5,
        },
        difficulty: "easy",
        capstone: false,
        kind: "explain",
        files: [],
        checks: [],
        hints: [],
        rubric: ["Names the step."],
        explanation: "Send.",
      },
    }))!;
    const second = (await data.createTrackExercise(track.id, {
      unlockedBy: [lesson.id],
      body: {
        type: "exercise",
        introduction: "Name the rest.",
        statement: {
          goal: "Explain the second step.",
          requirements: [],
          examples: [],
          constraints: [],
          estimatedMinutes: 5,
        },
        difficulty: "easy",
        capstone: false,
        kind: "explain",
        files: [],
        checks: [],
        hints: [],
        rubric: ["Names the step."],
        explanation: "Receive.",
      },
    }))!;
    await data.markLessonRead(lesson.id);

    async function page(path: string) {
      const response = await request(path, cookie);
      expect(response.status, path).toBe(200);
      // Check rendered elements without the inline component styles in the head.
      return (await response.text())
        .split("</head>")[1]!
        .split('<script type="application/json"')[0]!;
    }

    for (const [prefix, messages] of [
      ["/ru", ru],
      ["", en],
    ] as const) {
      const path = prefix + "/tracks/" + track.slug;
      const open = await page(path);
      expect(open).not.toContain("s-track-exercises");
      expect(open.split('href="' + path + '/exercises"')).toHaveLength(4);
      const practice = await page(path + "/exercises");
      expect(practice).toContain("s-track-exercises");
      expect(practice).toContain(messages.trackProgress.exercises + '<span class="s-tabs__count"');
      expect(practice).toMatch(/<span class="s-tabs__count"[^>]*> · 2<\/span>/);
      expect(practice).toContain('href="' + prefix + "/exercises/" + first.id + '"');
      expect(practice).not.toMatch(/s-next-lesson|s-course__row|s-track-summary/);
      expect(open).toContain(messages.track.allRead);
      expect(open).toContain(messages.track.openPractice);
      expect(open).not.toContain(messages.dashboard.completed);
    }

    await env().db.$client.query(
      "insert into track_exercise_outcomes(user_id, exercise_owner_id, exercise_id, outcome) values ($1,$1,$2,'solved'),($1,$1,$3,'solved-with-help')",
      [user.id, first.id, second.id],
    );
    for (const [prefix, messages] of [
      ["/ru", ru],
      ["", en],
    ] as const) {
      const solved = await page(prefix + "/tracks/" + track.slug);
      expect(solved).toContain(messages.dashboard.completed);
      expect(solved).not.toContain(messages.track.allRead);
    }

    const bare = await data.createTrack("Notes");
    const note = await data.upsertTopic({ slug: "notes", title: "Notes" });
    await data.attachTopics(bare.id, [note.slug]);
    const written = (await data.createLesson({ topicId: note.id, title: "Write" }))!;
    await data.markLessonRead(written.id);
    for (const [prefix, messages] of [
      ["/ru", ru],
      ["", en],
    ] as const) {
      const empty = await page(prefix + "/tracks/" + bare.slug);
      expect(empty).toContain(messages.dashboard.completed);
      expect(empty).not.toContain(messages.track.allRead);
      expect(empty).not.toContain(messages.track.openPractice);
      expect(empty).not.toMatch(/href="[^"]*\/exercises"/);
      const direct = await page(prefix + "/tracks/" + bare.slug + "/exercises");
      expect(direct).toContain(messages.trackPractice.empty);
      expect(direct).toContain(messages.track.backToProgramme);
      expect(direct.split('class="s-empty__actions"')[1]).toContain(
        'href="' + prefix + "/tracks/" + bare.slug + '"',
      );
      expect(direct).not.toMatch(/href="[^"]*\/exercises"|s-track-exercises/);
    }
  });
}
