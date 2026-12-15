import { CallToolResultSchema } from "@modelcontextprotocol/core";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { quizAnswersMessage } from "@startodel/core";
import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity";

import { practiceFailure } from "../app/utils/practice-failure";
import { chromePath, chromium } from "./browser";
import { exerciseV2 } from "./exercise-v2";
import { sidebarProgressFixture } from "./sidebar-progress";
import { checkSidebarProgress } from "./lesson-screenshots.mjs";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";

type Request = (
  path: string,
  cookie?: string,
  method?: string,
  body?: unknown,
) => Promise<Response>;

function expectShellNavigation(html: string, href: string, label: string, parentCrumb = false) {
  const links = html.match(/<a\b[^>]*\bs-rail__item\b[^>]*>/g) ?? [];
  const current = links.filter((link) => link.includes("is-current"));
  expect(current, href).toHaveLength(1);
  expect(current[0]).toContain('href="' + href + '"');
  expect(links.filter((link) => link.includes('aria-current="page"'))).toEqual(current);

  const topBar = html.match(/<header\b[^>]*class="s-topbar"[^>]*>([\s\S]*?)<\/header>/)?.[1];
  if (href.startsWith("/tracks/")) {
    expect(topBar).not.toContain("s-crumbs");
    expect(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1]).toContain(label);
  } else if (parentCrumb) {
    const link = topBar?.match(/<a\b[^>]*class="s-crumbs__link"[^>]*>([^<]*)<\/a>/);
    expect(link?.[0]).toContain('href="' + href + '"');
    expect(link?.[1]).toBe(label);
  } else {
    expect(topBar?.match(/class="s-crumbs__here"[^>]*>([^<]*)</)?.[1]).toBe(label);
  }
}

function initialQuizForm(html: string) {
  const form = html.split('class="s-quiz"')[1]!.split("</form>")[0]!.replaceAll("&#39;", "'");
  expect(form.match(/<fieldset\b/g)).toHaveLength(1);
  const buttons = [...form.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)].map(
    ([button]) => button,
  );
  expect(buttons).toHaveLength(2);
  for (const [i, label] of [en.quiz.submitSure, en.quiz.submitUnsure].entries()) {
    expect(buttons[i]).toContain(label);
    expect(buttons[i]).toMatch(/<button\b[^>]*\bdisabled\b/);
  }
  return form;
}

export function practiceHttpTests(
  env: () => { db: Database; origin: string },
  request: Request,
  signIn: (name: string) => Promise<string>,
  setServerTime: (time: string | null) => Promise<void>,
) {
  async function owner(name: string) {
    const cookie = await signIn(name);
    const { user } = await (await request("/api/me", cookie)).json();
    return { cookie, data: forUser(env().db, user.id), id: user.id as string };
  }
  test("Dashboard continues the most recently studied Track at its next unread Lesson", async () => {
    const { cookie, data } = await owner("continue-track");
    await data.updateProfile({ onboardedAt: new Date() });
    const dashboard = async () =>
      (await (await request("/api/dashboard", cookie)).json()).continueTrack;
    expect(await dashboard()).toBeNull();
    const first = await data.createTrack("First Track");
    const second = await data.createTrack("Second Track");
    const topic = await data.upsertTopic({ slug: "events", title: "Events" });
    await data.attachTopics(first.id, [topic.slug]);
    const one = (await data.createLesson({ topicId: topic.id, title: "First", position: 0 }))!;
    const two = (await data.createLesson({ topicId: topic.id, title: "Second", position: 1 }))!;
    expect(await dashboard()).toBeNull();
    const timers = await data.upsertTopic({ slug: "timers", title: "Timers" });
    await data.attachTopics(second.id, [timers.slug]);
    const tick = (await data.createLesson({ topicId: timers.id, title: "Delay" }))!;
    const later = (await data.createLesson({
      topicId: timers.id,
      title: "Interval",
      position: 1,
    }))!;
    await data.markLessonRead(tick.id);
    expect(await dashboard()).toMatchObject({ slug: second.slug, completed: 0, total: 1 });
    await data.markLessonRead(one.id);
    expect(await dashboard()).toEqual({
      title: first.title,
      slug: first.slug,
      completed: 0,
      total: 1,
      lessonId: two.id,
    });
    const page = await (await request("/dashboard", cookie)).text();
    expect(page).toContain('href="/lessons/' + two.id + "?track=" + first.slug + '"');
    await data.markLessonRead(two.id);
    expect(await dashboard()).toMatchObject({ slug: second.slug, lessonId: later.id });
    const empty = await data.upsertTopic({ slug: "planned", title: "Planned" });
    await data.attachTopics(first.id, [empty.slug]);
    expect((await data.getTrackGraph(first.id))?.nextAction.kind).toBe("awaiting_author");
    expect(await dashboard()).toBeNull();
    expect(await dashboardStep(cookie)).toMatchObject({
      kind: "awaiting_author",
      topic: { trackId: first.id, id: empty.id },
    });
    await data.markLessonRead(later.id);
    expect(await dashboard()).toBeNull();
  });

  test("private Track bookmarks resolve within the Session Owner in both locales", async () => {
    const own = await owner("slug-owner");
    const other = await owner("slug-reader");
    await own.data.updateProfile({ onboardedAt: new Date() });
    await other.data.updateProfile({ onboardedAt: new Date() });
    const id = crypto.randomUUID();
    // Rows created before slug routing may have both v4 IDs and UUID-shaped slugs.
    const slug = fixtureIdentity("legacy-track");
    const legacySlug = crypto.randomUUID();
    await env().db.$client.query(
      "insert into tracks (user_id, id, language, title, slug, available_languages) values ($1,$2,'en','Legacy Track',$6,'{en}'), ($1,$3,'en','UUID slug',$2::uuid::text,'{en}'), ($1,$4,'en','Another legacy Track',$5,'{en}')",
      [own.id, id, crypto.randomUUID(), crypto.randomUUID(), legacySlug, slug],
    );
    const query = "?topic=one&filter=a%20b&filter=two";
    for (const prefix of ["", "/ru"]) {
      const base = prefix + "/tracks/";
      const bookmark = base + id + query;
      const redirect = await request(bookmark, own.cookie);
      expect(redirect.status).toBe(301);
      expect(redirect.headers.get("location")).toBe(base + slug + query);
      expect(redirect.headers.get("cache-control")).toBe("private, no-store");
      for (const [trackSlug, title] of [
        [slug, "Legacy Track"],
        [legacySlug, "Another legacy Track"],
      ]) {
        const page = await request(base + trackSlug, own.cookie);
        expect(page.status).toBe(200);
        expect(await page.text()).toContain(title);
      }
      for (const ref of [id, slug, crypto.randomUUID()]) {
        const foreign = await request(base + ref, other.cookie);
        expect(foreign.status).toBe(404);
        expect(foreign.headers.get("location")).toBeNull();
      }
      const anonymous = await request(bookmark);
      expect(anonymous.status).toBe(302);
      expect(anonymous.headers.get("location")).toBe(prefix || "/");
    }
  });

  test("private learning pages link Track, Topic and Lesson and reflect read and Grill transitions", async () => {
    const { cookie, data } = await owner("learning-pages");
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack("Delivery");
    const topic = await data.upsertTopic({ slug: "delivery", title: "Delivery modes" });
    await data.attachTopicToTrack(track.id, topic.id, 0);
    const prerequisite = await data.upsertTopic({ slug: "queues", title: "Queues" });
    await data.attachTopicToTrack(track.id, prerequisite.id, 1);
    await data.addEdge(prerequisite.id, topic.id);
    await data.setMastery(prerequisite.id, 2);
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Redelivery",
      blocks: [
        {
          id: "quiz",
          type: "quiz",
          questions: [
            {
              prompt: "Choose",
              options: [{ text: "A" }, { text: "B" }],
              correctIndex: 0,
              explanation: "Private explanation",
            },
            { prompt: "Choose again", options: [{ text: "X" }, { text: "Y" }], correctIndex: 1 },
          ],
        },
        {
          id: "exercise",
          type: "exercise",
          prompt: "Build",
          starterCode: "select 42",
          language: "sql",
          solution: "Private solution",
        },
      ],
    }))!;
    const grill = (await data.startGrill({ title: "Delivery recall", trackId: track.id }))!;
    const question = (await data.addGrillQuestion(grill.id, {
      topicId: topic.id,
      prompt: "What repeats?",
    }))!;
    async function page(path: string, prefix = "") {
      const response = await request(prefix + path, cookie);
      expect(response.status, path).toBe(200);
      return (await response.text()).split('<script type="application/json"')[0]!;
    }
    expectShellNavigation(await page("/progress", "/ru"), "/ru/progress", ru.nav.progress);
    expectShellNavigation(await page("/progress"), "/progress", en.nav.progress);
    const lessonPath = "/lessons/" + lesson.id + "?track=" + track.slug;
    const trackPath = "/tracks/" + track.slug + "?topic=" + topic.id;
    const board = await page(trackPath);
    expectShellNavigation(board, "/tracks/" + track.slug, track.title);
    expect(board).toContain('href="' + lessonPath + '"');
    expect(board).toContain('href="/tracks/' + track.slug + "?topic=" + prerequisite.id + '"');
    expect(board).toContain('class="s-course"');
    expect(board).not.toContain('class="s-board');
    for (const prefix of ["", "/ru"]) {
      for (const path of ["/dashboard", "/progress"]) {
        const html = await page(path, prefix);
        const strip = html.match(/<a\b[^>]*\bs-trackstrip--link\b[^>]*>/)?.[0];
        expect(strip).toContain('href="' + prefix + "/tracks/" + track.slug + '"');
      }
    }
    expect(await page("/topics/" + topic.id)).toContain('href="/lessons/' + lesson.id + '"');
    const lessonPage = await page(lessonPath);
    expect(lessonPage).toContain('href="' + trackPath + '"');
    expect(await page("/lessons/" + lesson.id + "?track=" + track.id, "/ru")).toContain(
      'href="/ru' + trackPath + '"',
    );
    expect(initialQuizForm(lessonPage)).not.toContain("Choose again");
    expect(lessonPage).toContain(en.lesson.markHint);
    expect(lessonPage).toMatch(/<pre\b[^>]*\bs-editor__fallback\b[^>]*>select 42<\/pre>/);
    expect(lessonPage).not.toMatch(/Private explanation|Private solution|class="s-quiz__feedback"/);
    expect((await request("/api/lessons/" + lesson.id + "/read", cookie, "POST")).status).toBe(200);
    const readPage = await page(lessonPath);
    expect(readPage).toContain(en.lesson.read);
    expect(readPage).not.toContain(en.lesson.markHint);
    expect(await page(trackPath)).toContain("is-read");

    const grillPath = "/grills/" + grill.id;
    expect(await page("/grills")).toContain('href="' + grillPath + '"');
    const grillPage = await page(grillPath);
    expectShellNavigation(grillPage, "/grills", en.nav.grills, true);
    expect(grillPage).toContain('href="/tracks/' + track.slug + '"');
    expect(grillPage).toContain("What repeats?");
    const renamed = "Delivery guarantees";
    await data.updateGrill(grill.id, renamed);
    for (const prefix of ["", "/ru"]) {
      for (const [path, heading] of [
        [grillPath, "h1"],
        ["/grills", "h2"],
      ]) {
        const response = await request(prefix + path, cookie);
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toContain("no-store");
        const html = await response.text();
        expect(html).toMatch(new RegExp("<" + heading + "[^>]*>" + renamed + "</" + heading + ">"));
        if (path === grillPath) expect(html).toContain("<title>" + renamed);
      }
    }
    expect(
      (
        await request(
          "/api" + grillPath + "/questions/" + question.id + "/answer",
          cookie,
          "POST",
          { answer: "The message" },
        )
      ).status,
    ).toBe(200);
    const waiting = await page(grillPath);
    expect(waiting).toContain("The message");
    expect(waiting).toContain(en.grill.feedback);
    expect(waiting).not.toContain('class="s-tally"');
    await data.judgeGrillQuestion(question.id, "partial", "Trace the delivery");
    expect(await (await request("/api/grills", cookie)).json()).toContainEqual(
      expect.objectContaining({ id: grill.id, strong: 0, partial: 1, weak: 0 }),
    );
    const summary = await page(grillPath);
    expect(summary).toContain('class="s-tally"');
    expect(summary).toContain('href="/topics/' + topic.id + '"');
    expect(summary).toContain("Trace the delivery");
  });

  test("the Track counts reading and only level-1 Practice shows how to reach level 2", async () => {
    const { cookie, data } = await owner("review-level-one");
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack("Queues");
    const topic = await data.upsertTopic({ slug: "jobs", title: "Jobs" });
    await data.attachTopics(track.id, [topic.slug]);
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Ordering",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            { prompt: "When?", options: [{ text: "Now" }, { text: "Later" }], correctIndex: 1 },
          ],
        },
      ],
    }))!;
    await data.markLessonRead(lesson.id);
    const practice = "/reviews/" + topic.id + "/practice";
    const locales = [
      {
        prefix: "",
        metric: "Topics read: 1 of 1",
        oldMetric: "Mastered (level 2+)",
        hint: en.review.levelTwoHint,
      },
      {
        prefix: "/ru",
        metric: "Прочитано тем: 1 из 1",
        oldMetric: "Освоено (уровень 2+)",
        hint: ru.review.levelTwoHint,
      },
    ];
    async function html(path: string) {
      const response = await request(path, cookie);
      expect(response.status, path).toBe(200);
      return (await response.text()).split('<script type="application/json"')[0]!;
    }
    for (const { prefix, metric, oldMetric, hint } of locales) {
      const trackPage = await html(prefix + "/tracks/" + track.slug);
      const header = trackPage.match(
        /<section class="s-next-lesson"[^>]*>[\s\S]*?<\/section>/,
      )?.[0];
      expect(header).toContain(metric);
      expect(header).not.toContain(oldMetric);
      for (const path of ["/dashboard", "/reviews", practice])
        expect(await html(prefix + path), path).toContain(hint);
    }
    async function submit(answer: number) {
      const quiz = (await data.getPractice(topic.id))!;
      return data.submitPractice(topic.id, quiz.revision, [
        { lessonId: lesson.id, blockId: "q", answers: [answer] },
      ]);
    }
    await submit(0);
    for (const { prefix, hint } of locales) expect(await html(prefix + "/reviews")).toContain(hint);
    await submit(1);
    for (const { prefix, hint } of locales)
      for (const path of ["/reviews", practice])
        expect(await html(prefix + path)).not.toContain(hint);
  });

  test("the final Lesson read moves one of nine Topics into the sidebar's mastered count", async () => {
    const { cookie, data } = await owner("sidebar");
    const { track, last } = await sidebarProgressFixture(data);
    const tracks = async () => (await (await request("/api/dashboard", cookie)).json()).tracks;
    expect(await tracks()).toEqual([
      expect.objectContaining({ trackId: track.id, completed: 0, total: 9, percent: 0 }),
    ]);
    const read = await request("/api/lessons/" + last.id + "/read", cookie, "POST");
    expect(read.status).toBe(200);
    expect(await read.json()).toMatchObject({ mastery: 2 });
    expect(await tracks()).toEqual([
      expect.objectContaining({ trackId: track.id, completed: 1, total: 9, percent: 11 }),
    ]);
  });

  test("the mounted sidebar refreshes on the final Lesson read", async ({ skip }) => {
    const executablePath = chromePath();
    if (!executablePath) {
      const reason = "Skipping the mounted sidebar test because no Chromium executable was found";
      console.warn(reason);
      skip(reason);
    }
    const { cookie, data } = await owner("sidebar-browser");
    await data.updateProfile({ onboardedAt: new Date() });
    const browser = await chromium.launch({ executablePath });
    try {
      const { origin } = env();
      const page = await browser.newPage();
      const separator = cookie.indexOf("=");
      await page
        .context()
        .addCookies([
          { url: origin, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) },
        ]);
      await checkSidebarProgress(page, data, origin);
    } finally {
      await browser.close();
    }
  }, 30_000);

  const dashboardLocales = [
    ["/ru", ru],
    ["", en],
  ] as const;
  async function dashboardHero(
    cookie: string,
    prefix: string,
    mode: string,
    title: string,
    primaryPath: string,
  ) {
    const response = await request(prefix + "/dashboard", cookie);
    expect(response.status).toBe(200);
    const html = await response.text();
    const cards = html.match(
      /<section class="(?:s-next|s-agenda__step)"[^>]*>[\s\S]*?<\/section>/g,
    );
    expect(cards).toHaveLength(1);
    const hero = cards![0]!;
    expect(hero).not.toMatch(/<ul\b/i);
    if (hero.startsWith('<section class="s-agenda__step"')) {
      const eyebrow = hero.match(
        /<div class="s-agenda__mode"[^>]*>\s*<p class="s-eyebrow"[^>]*>([\s\S]*?)<\/p>/,
      )?.[1];
      expect(eyebrow?.match(/^<svg\b[^>]*>[\s\S]*?<\/svg>([^<]+)$/)?.[1]).toBe(mode);
    } else {
      const kicker = hero.match(/<p class="s-eyebrow s-next__kicker"[^>]*>([\s\S]*?)<\/p>/)?.[1];
      expect(kicker?.match(/<span\b[^>]*> · ([^<]+)<\/span>$/)?.[1]).toBe(mode);
    }
    expect(hero).toContain(">" + title + "</h2>");
    const primary = hero.match(/<a\b[^>]*\bs-button--primary\b[^>]*>/g);
    expect(primary).toHaveLength(1);
    expect(primary![0]).toContain('href="' + prefix + primaryPath + '"');
    return html.match(/<main\b[^>]*>[\s\S]*?<\/main>/)![0];
  }

  async function dashboardStep(cookie: string) {
    const response = await request("/api/dashboard", cookie);
    expect(response.status).toBe(200);
    return (await response.json()).nextStep;
  }

  test("Next Step opens the first unread Lesson for one ready Topic", async () => {
    const { cookie, data } = await owner("hero");
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack("Reactivity");
    const topic = await data.upsertTopic({
      slug: "react/snapshot",
      title: "Снимок состояния React vs Vue Proxy",
    });
    await data.attachTopicToTrack(track.id, topic.id, 0);
    const other = await data.upsertTopic({ slug: "vue/refs", title: "Refs" });
    await data.attachTopicToTrack(track.id, other.id, 1);
    expect(await dashboardStep(cookie)).toMatchObject({
      kind: "awaiting_author",
      topic: { id: topic.id, trackId: track.id },
    });
    for (const [prefix, messages] of dashboardLocales) {
      const card = await dashboardHero(
        cookie,
        prefix,
        messages.track.awaitingAuthor,
        topic.title,
        "/tracks/" + track.slug,
      );
      expect(card).toContain(messages.next.noLessons);
      expect(card).toContain(messages.next.openTrack);
      expect(card).toContain('class="s-prompt"');
      expect(card).toContain(messages.next.lessonPrompt.replace("{slug}", topic.slug));
      expect(card).toMatch(/class="s-prompt__text"[^>]*>[^<]*create_lesson/);
    }
    const read = (await data.createLesson({
      topicId: topic.id,
      title: "Introduction",
      blocks: [],
    }))!;
    const unread = (await data.createLesson({
      topicId: topic.id,
      title: "State updates",
      blocks: [],
    }))!;
    await data.markLessonRead(read.id);
    for (const [prefix, messages] of dashboardLocales) {
      const hero = await dashboardHero(
        cookie,
        prefix,
        messages.next.study,
        topic.title,
        "/lessons/" + unread.id + "?track=" + track.slug,
      );
      expect(hero).toContain(messages.next.lessonReady);
      expect(hero).toContain(messages.next.openLesson);
      expect(hero).not.toContain(other.title);
      expect(hero).not.toContain('class="s-prompt"');
    }
    expect(await dashboardStep(cookie)).toMatchObject({
      kind: "study",
      topic: {
        id: topic.id,
        slug: topic.slug,
        title: topic.title,
        trackId: track.id,
        firstLessonId: unread.id,
      },
    });
    await data.markLessonRead(unread.id);
    expect(await dashboardStep(cookie)).toMatchObject({
      kind: "awaiting_author",
      topic: { id: other.id },
    });
    await data.createLesson({ topicId: other.id, title: "Refs" });
    expect(await dashboardStep(cookie)).toMatchObject({ kind: "study", topic: { id: other.id } });
  });

  test("Next Step opens the due Review or active Grill and offers reviews alongside study", async () => {
    const { cookie, data, id } = await owner("hero-schedule");
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack("Delivery");
    const topic = await data.upsertTopic({ slug: "queues", title: "Queues" });
    await data.attachTopicToTrack(track.id, topic.id, 0);
    await data.recordReviewResult(topic.id, "weak");
    await env().db.$client.query("update review_items set due_at=now() where user_id=$1", [id]);
    expect(await dashboardStep(cookie)).toMatchObject({
      kind: "review",
      title: topic.title,
      topicId: topic.id,
      href: "/reviews",
    });
    for (const [prefix, messages] of dashboardLocales) {
      const card = await dashboardHero(
        cookie,
        prefix,
        messages.next.reviewKind,
        topic.title,
        "/reviews",
      );
      expect(card).toContain(prefix ? ">Повторить тему<" : ">Review due topic<");
    }
    await data.createLesson({
      topicId: topic.id,
      title: "Queue practice",
      blocks: [
        {
          id: "recall",
          type: "quiz",
          questions: [
            {
              prompt: "Which serves the first item added?",
              options: [{ text: "Queue" }, { text: "Stack" }],
              correctIndex: 0,
              explanation: "A queue.",
            },
          ],
        },
      ],
    });
    await dashboardHero(
      cookie,
      "",
      en.next.reviewKind,
      topic.title,
      "/reviews/" + topic.id + "/practice",
    );

    const ready = await data.upsertTopic({ slug: "streams", title: "Streams" });
    const current = await data.createTrack("Node");
    const intro = await data.upsertTopic({ slug: "intro", title: "Introduction" });
    await data.attachTopics(current.id, [intro.slug, ready.slug]);
    await data.addEdge(intro.id, ready.id);
    const start = (await data.createLesson({ topicId: intro.id, title: "Runtime" }))!;
    const streamsLesson = (await data.createLesson({ topicId: ready.id, title: "Read streams" }))!;
    await data.markLessonRead(start.id);
    for (const [prefix, messages] of dashboardLocales) {
      const mixed = await dashboardHero(
        cookie,
        prefix,
        messages.next.study,
        ready.title,
        "/lessons/" + streamsLesson.id + "?track=" + current.slug,
      );
      expect(mixed).toContain(prefix ? "Прочитана 1 тема из 2" : "1 of 2 Topics read");
      const secondary = mixed.match(/<a\b[^>]*\bs-button--ghost\b[^>]*>[\s\S]*?<\/a>/)?.[0];
      expect(secondary).toContain('href="' + prefix + '/reviews"');
      expect(secondary).toContain(
        prefix === "/ru"
          ? ">Повторить 1 тему вне активного трека<"
          : ">1 due topic outside the active Track<",
      );
      expect(secondary).not.toMatch(/first|сначала/i);
    }

    const grill = (await data.startGrill({ title: "Recall" }))!;
    await data.addGrillQuestion(grill.id, { prompt: "Explain delivery" });
    expect(await dashboardStep(cookie)).toMatchObject({
      kind: "grill",
      id: grill.id,
      title: grill.title,
      unanswered: 1,
      waiting: 0,
    });
    for (const [prefix, messages] of dashboardLocales) {
      const card = await dashboardHero(
        cookie,
        prefix,
        messages.next.grill,
        grill.title,
        "/grills/" + grill.id,
      );
      expect(card).toContain(messages.next.continue);
      expect(card).toContain(messages.grill.unanswered.replace("{count}", "1"));
    }
  });

  test("the agenda groups due Topics by membership and keeps the Track on Practice links", async () => {
    const { cookie, data, id } = await owner("agenda");
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack("Active track");
    const other = await data.createTrack("Another track");
    const topic = (slug: string) => data.upsertTopic({ slug, title: slug + " topic" });
    const [outside, first, quiz] = await Promise.all([
      topic("outside"),
      topic("first"),
      topic("quiz"),
    ]);
    await data.attachTopics(track.id, [first.slug, quiz.slug]);
    await data.attachTopics(other.id, [outside.slug]);
    const read = await data.createLesson({ topicId: first.id, title: "Introduction" });
    await data.createLesson({
      topicId: quiz.id,
      title: "Quiz",
      blocks: [
        {
          type: "quiz",
          questions: [
            {
              prompt: "Which?",
              options: [{ text: "A" }, { text: "B" }],
              correctIndex: 0,
              explanation: "A.",
            },
          ],
        },
      ],
    });
    await data.markLessonRead(read!.id);
    for (const [index, item] of [outside, first, quiz].entries()) {
      await data.recordReviewResult(item.id, "weak");
      await env().db.$client.query(
        "update review_items set due_at=now()-$3 * interval '1 day' where user_id=$1 and topic_id=$2",
        [id, item.id, 3 - index],
      );
    }
    for (const [prefix] of dashboardLocales) {
      const page = await (await request(prefix + "/dashboard", cookie)).text();
      const step = page.match(/<section class="s-agenda__step"[^>]*>[\s\S]*?<\/section>/)?.[0];
      expect(step).toContain(">" + first.title + "</h2>");
      expect(step?.split(first.title)).toHaveLength(2);
      expect(step).not.toContain(outside.title);
      expect(step).toContain(
        'href="' + prefix + "/reviews/" + quiz.id + "/practice?track=" + track.slug + '"',
      );
      expect(step?.match(/s-button--primary/g)).toHaveLength(1);
    }
  });

  test("dashboard, Next Step API and get_guide agree on priority and secondary Reviews", async () => {
    const { cookie, data, id } = await owner("guide");
    const { token } = await data.mcpTokens.create("Guide parity");
    const client = new Client({ name: "learner", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/mcp", env().origin), {
        requestInit: { headers: { authorization: "Bearer " + token } },
      }),
    );
    async function step(id: string, guideWhy?: string) {
      const browser = await (await request("/api/next-step", cookie)).json();
      const response = CallToolResultSchema.parse(
        await client.callTool({ name: "get_guide", arguments: {} }),
      );
      const content = response.content[0];
      if (content?.type !== "text") throw new Error("Missing guide");
      const guide = JSON.parse(content.text);
      const board = await (await request("/api/dashboard", cookie)).json();
      expect(guide.secondaryReview).toEqual(board.secondaryReview);
      expect(browser.secondaryReview).toEqual(board.secondaryReview);
      if (board.nextStep.kind === "study") {
        expect(browser).toMatchObject({
          trackId: board.nextStep.topic.trackId,
          topicId: board.nextStep.topic.id,
          lessonId: board.nextStep.topic.firstLessonId,
        });
        expect(guide.nextSteps[0]).toMatchObject({
          trackId: browser.trackId,
          topicId: browser.topicId,
          lessonId: browser.lessonId,
        });
      } else if (board.nextStep.kind === "awaiting_author" && board.nextStep.topic) {
        expect(browser).toMatchObject({
          trackId: board.nextStep.topic.trackId,
          topicId: board.nextStep.topic.id,
        });
        expect(guide.nextSteps[0]).toMatchObject({
          trackId: browser.trackId,
          topicId: browser.topicId,
        });
      } else if (board.nextStep.kind === "awaiting_author") {
        expect(browser).toMatchObject({ trackId: board.nextStep.track.id });
        expect(guide.nextSteps[0]).toMatchObject({ trackId: browser.trackId, href: browser.href });
      } else if (board.nextStep.kind === "review") {
        expect(browser).toMatchObject({
          topicId: board.nextStep.topicId,
          href: board.nextStep.href,
        });
        expect(guide.nextSteps[0]).toMatchObject({ topicId: browser.topicId, href: browser.href });
      }
      expect(browser.id).toBe(id);
      expect(guide.state).toEqual(browser.state);
      expect(guide.nextSteps[0]).toMatchObject({ id, why: guideWhy ?? browser.why });
      return browser;
    }
    try {
      await step("first-steps");
      await data.updateProfile({ onboardedAt: new Date() });
      expect((await step("build-track-technology")).prompt).toContain("Public Track");

      await data.updateProfile({ goals: ["Understand internals", "queues"] });
      const dashboard = await (await request("/ru/dashboard", cookie)).text();
      expect(dashboard).toContain(ru.onboarding.internals + ", queues");
      expect((await step("build-track-technology")).prompt).toContain("queues");
      const track = await data.createTrack("Delivery");
      expect((await step("agent-workflow")).why).toContain("No Track Topics");
      const topic = await data.upsertTopic({ slug: "queues", title: "Queues" });
      await data.attachTopicToTrack(track.id, topic.id, 0);
      expect((await step("agent-workflow")).suggestions).toBeUndefined();
      const lesson = await data.createLesson({ topicId: topic.id, title: "Queue delivery" });
      await data.updateProfile({ goals: [] });
      expect(await step("agent-workflow")).toMatchObject({
        state: { onboarded: true },
        lessonId: lesson!.id,
        suggestions: [{ id: topic.id }],
      });
      await data.recordReviewResult(topic.id, "weak");
      await env().db.$client.query("update review_items set due_at=now() where user_id=$1", [id]);
      expect(await step("review-loop")).toMatchObject({
        label: "Review due topic",
        why: "1 topic is due for review.",
      });
      const current = await data.createTrack("Node");
      const streams = await data.upsertTopic({ slug: "streams", title: "Streams" });
      await data.attachTopics(current.id, [streams.slug]);
      const intro = (await data.createLesson({ topicId: streams.id, title: "Reading" }))!;
      const next = (await data.createLesson({ topicId: streams.id, title: "Writing" }))!;
      await data.markLessonRead(intro.id);
      expect(await step("agent-workflow")).toMatchObject({
        lessonId: next.id,
        secondaryReview: { count: 1, href: "/reviews" },
      });
      const studyHero = await dashboardHero(
        cookie,
        "/ru",
        ru.next.study,
        streams.title,
        "/lessons/" + next.id + "?track=" + current.slug,
      );
      expect(studyHero).toContain(">Повторить 1 тему вне активного трека<");
      await data.recordReviewResult(streams.id, "weak");
      await env().db.$client.query(
        "update review_items set due_at=now() where user_id=$1 and topic_id=$2",
        [id, streams.id],
      );
      expect(await step("review-loop")).toMatchObject({
        topicId: streams.id,
        state: { dueReviews: 2 },
        why: "1 topic is due for review.",
        secondaryReview: { count: 1, href: "/reviews" },
      });
      const reviewPage = await (await request("/dashboard", cookie)).text();
      expect(reviewPage).toContain(": 2 due</span>");
      expect(reviewPage).toContain(">1 Topic</p>");
      expect(reviewPage).toContain(">Review due topic<");
      expect(reviewPage).toContain(">1 due topic outside the active Track<");
      const continueLink = reviewPage
        .match(/<a\b[^>]*>/g)
        ?.find((link) =>
          link.includes('href="/lessons/' + next.id + "?track=" + current.slug + '"'),
        );
      expect(continueLink).toContain("s-button--secondary");
      await data.updateProfile({ preferredLanguage: "ru" });
      await step("review-loop", "Пора повторить темы: 1.");
      await data.updateProfile({ preferredLanguage: "en" });
      const grill = (await data.startGrill({ title: "Recall" }))!;
      expect(await step("grill-session")).toMatchObject({
        href: "/grills/" + grill.id,
        label: "Continue grill session",
      });
      const q = (await data.addGrillQuestion(grill.id, { prompt: "Explain delivery" }))!;
      await step("grill-session");
      await data.answerGrillQuestion(q.id, "at least once", "ui");
      expect((await step("grill-session")).waiting).toBe(1);
      await data.judgeGrillQuestion(q.id, "strong");
      await step("review-loop");
      await data.markLessonRead(next.id);
      expect(await step("review-loop")).toMatchObject({
        topicId: topic.id,
        secondaryReview: null,
        why: "2 topics are due for review.",
      });
      const pipeline = await data.upsertTopic({ slug: "pipeline", title: "Pipeline" });
      await data.attachTopics(current.id, [pipeline.slug]);
      await data.addEdge(streams.id, pipeline.id);
      await data.recordReviewResult(streams.id, "strong");
      expect(await step("agent-workflow")).toMatchObject({
        authorTopic: pipeline.slug,
        secondaryReview: { count: 1, href: "/reviews" },
      });
      await data.addEdge(topic.id, pipeline.id);
      expect(await step("agent-workflow")).toMatchObject({
        href: "/tracks/" + current.slug,
        why: en.track.awaitingExplanation,
        secondaryReview: { count: 1, href: "/reviews" },
      });
    } finally {
      await client.close();
    }
  });

  test("Reviews lists overdue Topics in order and only the next seven days, including Topics without Quizzes", async () => {
    const { cookie, data, id } = await owner("schedule");
    for (const [slug, days] of [
      ["oldest", -2],
      ["later", -1],
      ["soon", 6],
      ["outside", 8],
    ] as const) {
      const topic = await data.upsertTopic({ slug, title: slug });
      await data.recordReviewResult(topic.id, "partial", "Recall from memory");
      await env().db.$client.query(
        "update review_items set due_at=now()+$3 * interval '1 day' where user_id=$1 and topic_id=$2",
        [id, topic.id, days],
      );
      expect((await request("/api/reviews/" + topic.id + "/practice", cookie)).status).toBe(404);
    }
    expect(await (await request("/api/reviews", cookie)).json()).toMatchObject({
      due: [
        { title: "oldest", hasQuiz: false },
        { title: "later", hasQuiz: false },
      ],
      upcoming: [
        {
          title: "soon",
          level: 0,
          box: 0,
          lastResult: "partial",
          reason: "Recall from memory",
          hasQuiz: false,
        },
      ],
    });
    await data.updateProfile({ onboardedAt: new Date() });
    const html = (await (await request("/reviews", cookie)).text()).split(
      '<script type="application/json"',
    )[0]!;
    const groups = html.split('class="s-eyebrow s-section__title"');
    expect(groups[1]).toContain("oldest");
    expect(groups[1]).toContain("later");
    expect(groups[1]).not.toContain(">soon<");
    expect(groups[1]).not.toContain("Last result");
    expect(groups[1]).not.toContain("Practice Quiz:");
    expect(groups[2]).toContain(">soon<");
    expect(groups[2]).toMatch(/\d/);
    expect(groups[2]).not.toContain("Ask your agent");
    expect(groups[2]).not.toContain("record_review_result");
    expect(groups[2]).not.toContain("Practice Quiz");
    expect(html).not.toContain(">outside<");
  });
  test("today's column in the Review strip counts an overdue Review on the Dashboard and the Reviews page", async () => {
    const { cookie, data, id } = await owner("overdue-strip");
    await data.updateProfile({ onboardedAt: new Date() });
    const topic = await data.upsertTopic({ slug: "overdue", title: "Overdue" });
    await env().db.$client.query(
      "insert into review_items(user_id, topic_id, box, due_at) values ($1,$2,0,now() - interval '2 days')",
      [id, topic.id],
    );
    for (const path of ["/dashboard", "/reviews"]) {
      const html = await (await request(path, cookie)).text();
      const today = html.match(
        /<li[^>]*class="[^"]*\bis-today\b[^"]*"[^>]*>[\s\S]*?<span class="s-sr"[^>]*>([^<]*)/,
      )?.[1];
      expect(today, path).toMatch(/: 1 due$/);
    }
  });

  test("the mounted Review strip and queue advance together at local midnight and on resume", async ({
    skip,
  }) => {
    const executablePath = chromePath();
    skip(!executablePath, "Chromium is required to exercise the mounted Reviews page");
    const browser = await chromium.launch({ executablePath });
    const evening = "2026-03-08T04:59:00Z"; // March 7 in New York
    try {
      await setServerTime(evening);
      const { cookie, data, id } = await owner("review-midnight");
      await data.updateProfile({ onboardedAt: new Date(evening) });
      const topic = await data.upsertTopic({ slug: "timers", title: "Timers" });
      await env().db.$client.query(
        "insert into review_items(user_id, topic_id, box, due_at) values ($1,$2,0,$3)",
        [id, topic.id, "2026-03-08T16:00:00Z"],
      );
      const page = await browser.newPage({ timezoneId: "America/New_York" });
      const { origin } = env();
      const separator = cookie.indexOf("=");
      await page
        .context()
        .addCookies([
          { url: origin, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) },
        ]);
      const hydrationErrors: string[] = [];
      page.on("console", (message) => {
        if (/hydration.*mismatch/i.test(message.text())) hydrationErrors.push(message.text());
      });
      await page.clock.install({ time: new Date(evening) });
      const response = await page.goto(origin + "/reviews");
      // The first request has no zone cookie. It is already March 8 in UTC.
      expect(await response!.text()).toMatch(/class="s-review__title"[^>]*>Timers</);
      await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
      const today = page.locator(".s-week__day.is-today .s-sr");
      const due = page.getByRole("heading", { name: "Timers", exact: true });
      const upcoming = page.getByRole("table").getByRole("link", { name: "Timers" });
      await expect.poll(() => today.textContent()).toBe("Today 7: 0 due");
      expect(await upcoming.count()).toBe(1);
      expect(await due.count()).toBe(0);
      expect(hydrationErrors).toEqual([]);

      let stripDuringRefresh: string | null = null;
      await page.route(
        "**/api/reviews",
        async (route) => {
          stripDuringRefresh = await today.textContent();
          await route.continue();
        },
        { times: 1 },
      );
      await setServerTime("2026-03-08T05:00:00Z");
      await page.clock.fastForward(60_000);
      await expect.poll(() => today.textContent()).toBe("Today 8: 1 due");
      expect(stripDuringRefresh).toBe("Today 7: 0 due");
      expect(await due.count()).toBe(1);
      expect(await upcoming.count()).toBe(0);
      expect(await page.locator(".s-review.is-overdue").count()).toBe(0);
      const badge = page.locator('.s-rail__item[href="/reviews"] .s-rail__count');
      await expect.poll(() => badge.allTextContents()).toEqual(["1 " + en.nav.pending]);

      // Jump over the next (23-hour) day without firing the midnight timer.
      const resumed = "2026-03-09T04:05:00Z";
      await setServerTime(resumed);
      await page.clock.setSystemTime(new Date(resumed));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect.poll(() => today.textContent()).toBe("Today 9: 1 due");
      expect(await page.locator(".s-review.is-overdue").getByRole("heading").textContent()).toBe(
        "Timers",
      );
    } finally {
      await setServerTime(null);
      await browser.close();
    }
  }, 30_000);

  test("the Session Practice Queue respects local midnight and leaves Reviews and Next Step alone", async () => {
    try {
      await setServerTime("2026-03-08T00:01:00Z");
      const { cookie, data } = await owner("steps");
      const other = await owner("other-steps");
      await data.updateProfile({ onboardedAt: new Date() });
      const topic = await data.upsertTopic({ slug: "events", title: "Events" });
      const track = await data.createTrack("Events");
      await data.attachTopics(track.id, [topic.slug]);
      const lesson = (await data.createLesson({
        topicId: topic.id,
        title: "Order",
        blocks: ["first", "second", "third"].map((id) => ({
          type: "exercise",
          id,
          prompt: "What runs first?",
          solution: "Private solution",
        })),
      }))!;
      const exercise = (id: string) => `/api/lessons/${lesson.id}/exercise/${id}`;
      const defer = (id: string, action: string, session = cookie) =>
        request(exercise(id) + "/practice", session, "POST", { action });
      const queue = async (session = cookie) =>
        (await request("/api/practice-queue", session)).json();
      const dashboard = async (session = cookie) =>
        (await request("/api/dashboard", session)).json();
      const pageHtml = async (path: string) =>
        (await (await request(path, cookie)).text()).split('<script type="application/json"')[0]!;
      const before = await dashboard();
      expect(await pageHtml("/dashboard")).not.toContain('href="/progress#practice"');
      expect(await pageHtml("/progress")).toContain(en.practiceQueue.empty);
      expect((await request("/api/practice-queue")).status).toBe(401);
      expect((await defer("first", "later", "")).status).toBe(401);
      expect((await defer("first", "later", other.cookie)).status).toBe(404);
      expect((await defer("missing", "later")).status).toBe(404);
      expect((await defer("first", "skip")).status).toBe(400);
      expect((await defer("first", "done-for-now")).status).toBe(200);
      expect((await data.getProgress()).recentExerciseAttempts).toEqual([]);
      const answer = await (
        await request(exercise("first") + "/attempts", cookie, "POST", { answer: "A" })
      ).json();
      expect(
        (
          await request(exercise("first") + "/attempts/" + answer.id, cookie, "PATCH", {
            assessment: "not-yet",
          })
        ).status,
      ).toBe(200);
      expect(await pageHtml("/dashboard")).not.toContain('href="/progress#practice"');
      expect(await pageHtml("/progress")).toContain('#lesson-block-first"');
      await setServerTime("2026-03-08T23:58:00Z");
      await defer("second", "later");
      await setServerTime("2026-03-08T23:59:00Z");
      await defer("third", "done-for-now");
      await defer("first", "done-for-now");
      await defer("second", "later");
      const due = [{ blockId: "second", dueAt: "2026-03-08T23:58:00.000Z" }, { blockId: "third" }];
      const first = { blockId: "first", box: 0, solved: false, dueAt: "2026-03-09T00:01:00.000Z" };
      const utc = await queue();
      expect(utc).toMatchObject({ due, upcoming: [first] });
      expect(JSON.stringify(utc)).not.toMatch(/Private solution|solutionViewed|solution_viewed/);
      expect(await queue(other.cookie)).toMatchObject({ due: [], upcoming: [] });
      const ny = cookie + "; startodel_timezone=America/New_York";
      expect(await queue(ny)).toMatchObject({ due: [...due, first], upcoming: [] });
      expect(await dashboard(ny)).toMatchObject({
        duePracticeCount: 3,
        dueReviewsCount: 0,
        nextStep: before.nextStep,
      });
      expect(await dashboard()).toMatchObject({
        duePracticeCount: 2,
        dueReviewsCount: 0,
        nextStep: before.nextStep,
      });
      const html = await pageHtml("/dashboard");
      expect(html).toContain('href="/progress#practice"');
      expect(html).toContain("Practice due today · 2");
      const progress = await pageHtml("/progress");
      expect(progress).toContain('href="/lessons/' + lesson.id + '#lesson-block-second"');
      expect(progress).not.toContain("Private solution");
      await setServerTime("2026-03-09T00:00:00Z");
      expect(await queue()).toMatchObject({ due: [...due, first], upcoming: [] });
      expect((await data.getProgress()).recentExerciseAttempts).toHaveLength(1);
      expect(await data.getMastery(topic.id)).toBeUndefined();
      expect(await data.markLessonRead(lesson.id)).toMatchObject({ mastery: 1 });
      expect(await data.getTrackGraph(track.id)).toMatchObject({
        nextAction: { kind: "finished" },
      });
    } finally {
      await setServerTime(null);
    }
  });

  test("v2 steps have independent schedules across the learner's midnight", async () => {
    try {
      await setServerTime("2026-01-02T05:01:00Z");
      const { cookie, data } = await owner("step-calendar");
      const ny = cookie + "; startodel_timezone=America/New_York";
      const topic = await data.upsertTopic({ slug: "addition", title: "Addition" });
      const lesson = (await data.createLesson({
        topicId: topic.id,
        title: "Increment",
        blocks: [
          {
            ...exerciseV2,
            steps: [...exerciseV2.steps, { ...exerciseV2.steps[0]!, id: "second" }],
          },
        ],
      }))!;
      const base = `/api/lessons/${lesson.id}/exercise/increment`;
      const queue = async () => (await request("/api/practice-queue", ny)).json();
      const solution = await fetch(env().origin + base + "/solution", {
        headers: { cookie: ny, "x-startodel-step": "first" },
      });
      expect(solution.status).toBe(200);
      await setServerTime("2026-01-03T04:59:59Z");
      const later = await request(base + "/practice", ny, "POST", {
        action: "later",
        stepId: "second",
      });
      expect(later.status).toBe(200);
      const first = { stepId: "first", dueAt: "2026-01-03T05:01:00.000Z" };
      const second = { stepId: "second", dueAt: "2026-01-03T04:59:59.000Z" };
      expect(await queue()).toMatchObject({ due: [second], upcoming: [first] });
      await setServerTime("2026-01-03T05:00:00Z");
      expect(await queue()).toMatchObject({ due: [second, first], upcoming: [] });
    } finally {
      await setServerTime(null);
    }
  });

  test("a Review scheduled later today is due", async () => {
    try {
      await setServerTime("2026-03-08T23:30:00Z");
      const { cookie, data, id } = await owner("afternoon");
      const topic = await data.upsertTopic({ slug: "jsx", title: "JSX and components" });
      await data.recordReviewResult(topic.id, "partial", "Recall from memory");
      await env().db.$client.query(
        "update review_items set due_at='2026-03-08T23:59:00Z' where user_id=$1 and topic_id=$2",
        [id, topic.id],
      );
      expect(await (await request("/api/reviews", cookie)).json()).toMatchObject({
        due: [{ title: "JSX and components" }],
        upcoming: [],
      });
      expect(
        (await request("/api/reviews", cookie + "; startodel_timezone=Europe/Berlin")).status,
      ).toBe(200);
      expect(
        (await request("/api/reviews", cookie + "; startodel_timezone=Not/A_Zone")).status,
      ).toBe(200);
      await data.updateProfile({ onboardedAt: new Date() });
      const html = (await (await request("/reviews", cookie)).text()).split(
        '<script type="application/json"',
      )[0]!;
      expect(html).toContain("JSX and components");
      expect(html).not.toContain(en.review.done);
    } finally {
      await setServerTime(null);
    }
  });
  test("Practice checks a single answer without writing and validates Re-asks on final submission", async () => {
    const { data, cookie } = await owner("practice-reask");
    const topic = await data.upsertTopic({ slug: "practice-reasks", title: "Loops" });
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Counting",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            {
              prompt: "How many?",
              options: [
                { text: "One", feedback: "One counts only half the pair." },
                { text: "Two" },
              ],
              correctIndex: 1,
              explanation: "Count both.",
              variants: [{ prompt: "Count the pair." }],
            },
          ],
        },
      ],
    }))!;
    await data.markLessonRead(lesson.id);
    const url = "/api/reviews/" + topic.id + "/practice";
    const quiz = await (await request(url, cookie)).json();
    expect(JSON.stringify(quiz)).not.toMatch(
      /Count the pair|Count both|half the pair|correctIndex/,
    );
    const answer = {
      revision: quiz.revision,
      lessonId: lesson.id,
      blockId: "q",
      questionIndex: 0,
      response: { unknown: true },
    };
    expect((await request(url + "/check", "", "POST", answer)).status).toBe(401);
    expect(
      (await request(url + "/check", (await owner("reader")).cookie, "POST", answer)).status,
    ).toBe(404);
    expect(await (await request(url + "/check", cookie, "POST", answer)).json()).toMatchObject({
      correct: null,
      correctIndex: 1,
      explanation: "Count both.",
      variant: { index: 0, prompt: "Count the pair." },
    });
    const presented = quiz.questions[0];
    const display = presented.optionOrder.map((i: number) => presented.options[i]);
    const wrong = {
      ...answer,
      response: { choice: presented.optionOrder[display.indexOf("One")] },
    };
    expect(await (await request(url + "/check", cookie, "POST", wrong)).json()).toMatchObject({
      correct: false,
      optionFeedback: "One counts only half the pair.",
      explanation: "Count both.",
    });
    const repeat = { questionIndex: 0, variant: 0, response: { choice: 1 } };
    const submit = (answers: number[], reasks: unknown[]) =>
      request(url, cookie, "POST", {
        revision: quiz.revision,
        answers: [{ lessonId: lesson.id, blockId: "q", answers, reasks }],
      });
    for (const reasks of [
      [{ ...repeat, questionIndex: 1 }],
      [{ ...repeat, variant: 1 }],
      [repeat, repeat],
      Array(11).fill(repeat),
      [{ ...repeat, response: { choice: 2 } }],
    ])
      expect((await submit([0], reasks)).status).toBe(400);
    expect((await submit([1], [repeat])).status).toBe(400);
    expect((await data.getProgress()).recentQuizAttempts).toHaveLength(0);
    expect(await (await submit([0], [repeat])).json()).toMatchObject({
      correct: 0,
      total: 1,
      mastery: 1,
      results: [{ perQuestion: [false], reasks: [{ ...repeat, correct: true }] }],
    });
    expect((await request(url + "/check", cookie, "POST", answer)).status).toBe(409);
  });
  test("every practice route requires a Session and isolates GrillSessions, answers, ReviewItems, practice, solutions and Activity", async () => {
    const a = await owner("reader"),
      b = await owner("practice");
    const track = await b.data.createTrack("Private Track");
    const topic = await b.data.upsertTopic({ slug: "delivery", title: "Delivery" });
    await b.data.attachTopicToTrack(track.id, topic.id, 0);
    const otherTrack = await b.data.createTrack("Shared Topic");
    await b.data.attachTopicToTrack(otherTrack.id, topic.id, 0);
    const lesson = (await b.data.createLesson({
      topicId: topic.id,
      title: "Delivery modes",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            {
              prompt: "Which is a duplicate?",
              options: [{ text: "redelivery" }, { text: "first delivery" }],
              correctIndex: 0,
              explanation: "private key",
            },
          ],
        },
        {
          type: "quiz",
          id: "second",
          questions: [
            {
              prompt: "Select first delivery",
              options: [{ text: "A" }, { text: "B" }],
              correctIndex: 1,
            },
          ],
        },
        { type: "exercise", id: "exercise", prompt: "Explain", solution: "private solution" },
      ],
    }))!;
    const grill = (await b.data.startGrill({ title: "Private grill", trackId: track.id }))!;
    const question = (await b.data.addGrillQuestion(grill.id, {
      topicId: topic.id,
      prompt: "What repeats?",
    }))!;
    const unjudged = (await b.data.addGrillQuestion(grill.id, { prompt: "What is lost?" }))!;
    await b.data.recordReviewResult(topic.id, "weak", "initial");
    const practiceUrl = (id: string) => `/api/reviews/${id}/practice`;
    const answerUrl = (g: string, q: string) => `/api/grills/${g}/questions/${q}/answer`;
    const solutionUrl = (id: string) => `/api/lessons/${id}/exercise/exercise/solution`;
    const quiz = await (await request(practiceUrl(topic.id), b.cookie)).json();
    expect(quiz.questions).toHaveLength(2);
    const answer = { answer: "The message" };
    const submission = {
      revision: quiz.revision,
      answers: [
        { lessonId: lesson.id, blockId: "q", answers: [0] },
        { lessonId: lesson.id, blockId: "second", answers: [1] },
      ],
    };
    const routes = (g: string, q: string, t: string, l: string) =>
      [
        ["/api/grills/" + g, "GET"],
        [answerUrl(g, q), "POST", answer],
        [practiceUrl(t), "GET"],
        [practiceUrl(t), "POST", submission],
        [solutionUrl(l), "GET"],
      ] as const;
    const own = routes(grill.id, question.id, topic.id, lesson.id);
    const lists = ["/api/next-step", "/api/grills", "/api/reviews", "/api/progress"];
    for (const [url, method, body] of [
      ...lists.map((url) => [url, "GET", undefined] as const),
      ...own,
    ])
      expect((await request(url, "", method, body)).status, url).toBe(401);
    const otherSession = (await b.data.startGrill({ title: "Second GrillSession" }))!;
    expect(
      (await request(answerUrl(otherSession.id, question.id), b.cookie, "POST", answer)).status,
    ).toBe(404);
    const mine = (await a.data.startGrill({ title: "Reader grill" }))!;
    const missing = crypto.randomUUID();
    for (const [url, method, body] of [
      ...own,
      ...routes(missing, missing, missing, missing),
      [answerUrl(mine.id, question.id), "POST", answer],
    ] as const)
      expect((await request(url, a.cookie, method, body)).status, url).toBe(404);
    expect(await (await request("/api/grills", a.cookie)).json()).toMatchObject([
      { id: mine.id, total: 0 },
    ]);
    expect(await (await request("/api/reviews", a.cookie)).json()).toEqual({
      today: expect.any(String),
      timeZone: "UTC",
      due: [],
      upcoming: [],
    });
    expect(await (await request("/api/progress", a.cookie)).json()).toEqual({
      masteryDistribution: [0, 0, 0, 0, 0],
      perTrack: [],
      perTopic: [],
      edges: [],
      grill: { answers: 0, strong: 0, partial: 0, weak: 0 },
      reviews: { scheduled: 0, onTime: 0 },
      recentVerdicts: { strong: 0, partial: 0, weak: 0 },
      activity: [],
    });
    expect((await (await request("/api/next-step", a.cookie)).json()).state).toMatchObject({
      tracks: 0,
      topics: 0,
      openGrills: 1,
      dueReviews: 0,
    });
    expect((await b.data.getGrill(grill.id))?.questions[0]).toEqual(question);
    expect(await b.data.listReviews()).toMatchObject({
      upcoming: [{ reason: "initial", box: 0, hasQuiz: true }],
    });
    expect((await b.data.getProgress()).recentQuizAttempts).toEqual([]);

    for (const path of [practiceUrl(topic.id), "/api/lessons/" + lesson.id]) {
      const payload = await (await request(path, b.cookie)).text();
      expect(payload).not.toMatch(
        /"correctIndex"|"explanation"|"solution"|private key|private solution/,
      );
    }
    const exercise = "/api/lessons/" + lesson.id + "/exercise/exercise";
    expect((await request(solutionUrl(lesson.id), b.cookie)).status).toBe(404);
    for (const [cookie, status] of [
      ["", 401],
      [a.cookie, 404],
    ] as const) {
      expect((await request(exercise + "/attempts", cookie, "POST", answer)).status).toBe(status);
    }
    expect(
      (await request(exercise + "/attempts", b.cookie, "POST", { answer: "x".repeat(10001) }))
        .status,
    ).toBe(400);
    const save = async (text: string) => {
      const response = await request(exercise + "/attempts", b.cookie, "POST", { answer: text });
      expect(response.status).toBe(200);
      return response.json();
    };
    await save("First answer");
    const latest = await save("My revised answer");
    const assess = (cookie: string) =>
      request(exercise + "/attempts/" + latest.id, cookie, "PATCH", { assessment: "got-it" });
    expect((await assess(a.cookie)).status).toBe(404);
    const self = await (await assess(b.cookie)).json();
    expect(self.attempt).not.toHaveProperty("evidence");
    expect((await b.data.getProgress()).recentExerciseAttempts[0]).toMatchObject({
      id: latest.id,
      assessmentMethod: "self",
    });
    expect(
      (await (await request("/api/lessons/" + lesson.id, b.cookie)).json()).exerciseAttempts,
    ).toMatchObject([{ id: latest.id, answer: "My revised answer", assessment: "got-it" }]);
    await b.data.updateProfile({ onboardedAt: new Date() });
    const revisit = (await (await request("/lessons/" + lesson.id, b.cookie)).text()).split(
      '<script type="application/json"',
    )[0]!;
    expect(revisit).toContain("My revised answer");
    expect(revisit).not.toContain("First answer");
    expect(revisit).toMatch(/aria-pressed="true"[^>]*>[\s\S]*?Got it/);
    expect((await b.data.getMastery(topic.id))?.level ?? 0).toBeLessThan(2);
    expect((await request("/api/lessons/" + lesson.id, a.cookie)).status).toBe(404);
    expect(await (await request(solutionUrl(lesson.id), b.cookie)).json()).toEqual({
      solution: "private solution",
    });
    const path = answerUrl(grill.id, question.id);
    const simultaneous = await Promise.all([
      request(path, b.cookie, "POST", answer),
      request(path, b.cookie, "POST", answer),
    ]);
    expect(simultaneous.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect((await b.data.getGrill(grill.id))?.questions[0]).toMatchObject({
      answerSource: "ui",
      answer: answer.answer,
    });
    await b.data.judgeGrillQuestion(question.id, "weak", "Trace the delivery");
    expect((await request(path, b.cookie, "POST", { answer: "replacement" })).status).toBe(409);
    await b.data.finishGrill(grill.id);
    expect((await request(answerUrl(grill.id, unjudged.id), b.cookie, "POST", answer)).status).toBe(
      409,
    );
    expect(await (await request("/api/grills", b.cookie)).json()).toMatchObject([
      { id: otherSession.id, status: "open", total: 0 },
      {
        id: grill.id,
        status: "finished",
        track: "Private Track",
        total: 2,
        answered: 1,
        judged: 1,
      },
    ]);
    expect(await (await request("/api/grills/" + grill.id, b.cookie)).json()).toMatchObject({
      reinforce: [{ id: topic.id, dueAt: expect.any(String) }],
      questions: [
        { answer: answer.answer, verdict: "weak", feedback: "Trace the delivery" },
        { answer: null },
      ],
    });
    const ruPracticeMessage = (key: string) =>
      ru.review[key.slice("review.".length) as keyof typeof ru.review];
    const stale = await request(practiceUrl(topic.id), b.cookie, "POST", submission);
    expect(stale.status).toBe(409);
    expect(practiceFailure(stale.status, ruPracticeMessage)).toEqual({
      stale: true,
      message: ru.review.stale,
    });
    const current = await (await request(practiceUrl(topic.id), b.cookie)).json();
    submission.revision = current.revision;
    const readerTopic = await a.data.upsertTopic({ slug: "private", title: "Reader Topic" });
    const readerLesson = (await a.data.createLesson({
      topicId: readerTopic.id,
      title: "Reader Lesson",
    }))!;
    for (const lessonId of [readerLesson.id, missing]) {
      const mixed = structuredClone(submission);
      mixed.answers[1]!.lessonId = lessonId;
      expect((await request(practiceUrl(topic.id), b.cookie, "POST", mixed)).status).toBe(404);
    }
    const invalid = structuredClone(submission);
    invalid.answers[1]!.answers = [9];
    for (const answer of [
      { unknown: true, confidence: "sure" },
      { choice: 0, unknown: true },
      { unknown: true, reasoning: "A guess" },
      { choice: 0, extra: "A guess" },
    ]) {
      const bad = await request(practiceUrl(topic.id), b.cookie, "POST", {
        ...submission,
        answers: submission.answers.map((a) => ({ ...a, answers: [answer] })),
      });
      expect(bad.status).toBe(400);
      expect((await bad.json()).message).toContain(quizAnswersMessage);
    }
    const rejected = await request(practiceUrl(topic.id), b.cookie, "POST", invalid);
    expect(rejected.status).toBe(400);
    expect(practiceFailure(rejected.status, ruPracticeMessage)).toEqual({
      stale: false,
      message: ru.review.invalid,
    });
    expect((await b.data.getProgress()).recentQuizAttempts).toEqual([]);
    await b.data.markLessonRead(lesson.id);
    const responses = await Promise.all(
      [0, 1].map(() => request(practiceUrl(topic.id), b.cookie, "POST", submission)),
    );
    expect(responses.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
    const result = await responses.find((r) => r.ok)!.json();
    expect(result).toMatchObject({
      results: [
        {
          blockId: "q",
          perQuestion: [true],
          feedback: [{ correctIndex: 0, explanation: "private key" }],
        },
        { blockId: "second", perQuestion: [true], feedback: [{ correctIndex: 1 }] },
      ],
      verdict: "strong",
      box: 1,
      correct: 2,
      total: 2,
      mastery: 2,
    });
    const reviewed = await b.data.listDueReviews(new Date(result.dueAt), 1);
    expect(reviewed[0]?.reason).toBe("Practice Quiz: 2 of 2 correct");
    expect(reviewed[0]).not.toHaveProperty("practiceCorrect");
    expect(reviewed[0]).not.toHaveProperty("practiceTotal");
    expect(await (await request("/api/reviews", b.cookie)).json()).toMatchObject({
      upcoming: [{ topicId: topic.id, practiceCorrect: 2, practiceTotal: 2 }],
    });
    expect(await (await request("/api/reviews", a.cookie)).json()).toEqual({
      today: expect.any(String),
      timeZone: "UTC",
      due: [],
      upcoming: [],
    });
    await b.data.updateProfile({ onboardedAt: new Date() });
    const practice = await request("/reviews/" + topic.id + "/practice", b.cookie);
    const practicePage = await practice.text();
    expectShellNavigation(practicePage, "/reviews", en.nav.reviews);
    const practiceBack = [...practicePage.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)]
      .map((match) => match[0])
      .find(
        (link) =>
          link.includes("s-button--secondary") &&
          link.includes('href="/reviews"') &&
          link.includes(en.nav.reviews),
      );
    expect(practiceBack).toBeTruthy();
    const quizForm = initialQuizForm(practicePage);
    expect(quizForm).toMatch(/Which is a duplicate\?|Select first delivery/);
    expect(quizForm).not.toMatch(/private key|correctIndex|explanation|is-judged/);
    const dashboard = await (await request("/dashboard", b.cookie)).text();
    expect(dashboard).toContain('class="s-trackstrip__cells"');
    expect(dashboard).toContain('class="s-timeline-item__title"');
    expect(dashboard).toContain('class="s-day__week"');
    expect(dashboard).toContain('class="s-rack');
    const overview = await (await request("/progress", b.cookie)).text();
    expect(overview).toContain('class="s-histogram"');
    expect(overview).toContain('href="/topics/' + topic.id + '"');
    for (const [prefix] of dashboardLocales) {
      const page = (await (await request(prefix + "/reviews", b.cookie)).text()).split(
        '<script type="application/json"',
      )[0]!;
      expect(page).toContain(topic.title);
      expect(page).not.toContain(
        prefix === "/ru" ? "Тренировочный тест: 2 из 2 верно" : "Practice Quiz: 2 of 2 correct",
      );
      expect(page).not.toContain(prefix === "/ru" ? "Прошлый результат" : "Last result");
    }
    expect(new Date(result.dueAt).getTime() - reviewed[0]!.lastReviewedAt!.getTime()).toBe(
      3 * 86400000,
    );
    expect((await b.data.getProgress()).recentQuizAttempts.map((r) => r.source)).toEqual([
      "ui",
      "ui",
    ]);
    const progress = await (await request("/api/progress", b.cookie)).json();
    expect(progress).toMatchObject({
      masteryDistribution: [0, 0, 1, 0, 0],
      perTrack: [{ completed: 1 }, { completed: 1 }],
      perTopic: [
        {
          tracks: [{ id: track.id }, { id: otherTrack.id }],
          level: 2,
          read: 1,
          lessons: 1,
          lastActivity: expect.any(String),
          nextReview: result.dueAt,
        },
      ],
    });
    expect(new Set(progress.activity.map((r: { kind: string }) => r.kind))).toEqual(
      new Set([
        "Grill answer",
        "Grill verdict",
        "Lesson read",
        "Quiz attempt",
        "Review result",
        "Mastery",
      ]),
    );
    const times = progress.activity.map((r: { at: string }) => Date.parse(r.at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect((await (await request("/api/progress", a.cookie)).json()).activity).toEqual([]);

    // New authored notes are always literal, even when they match the retired formatter.
    const note = "Practice Quiz: 1 of 1 correct";
    await b.data.recordReviewResult(topic.id, "weak", note);
    expect(await (await request("/api/reviews", b.cookie)).json()).toMatchObject({
      upcoming: [{ topicId: topic.id, practiceCorrect: null, practiceTotal: null, reason: note }],
    });
    expect(
      (await (await request("/reviews", b.cookie)).text()).split(
        '<script type="application/json"',
      )[0],
    ).not.toContain(note);
  });
}
