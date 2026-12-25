import { auditTrackGreen } from "../../../packages/db/test/audit-fixture";
import { exerciseV2 } from "./exercise-v2";
import { chromePath, chromium } from "./browser";
import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";

type Request = (
  path: string,
  cookie?: string,
  method?: string,
  body?: unknown,
) => Promise<Response>;

function buttons(html: string, title: string) {
  const matched = (html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).filter(
    (button) => button.includes(title) && button.includes("s-course__row"),
  );
  expect(matched).toHaveLength(1);
  return matched;
}

export function topicSelectionHttpTests(
  env: () => { db: Database; origin: string },
  request: Request,
  signIn: (name: string) => Promise<string>,
) {
  test("a Track opens ?topic= and falls back to the Topic awaiting a Lesson for an unknown id", async () => {
    const cookie = await signIn("topic-query");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack("Signals");
    const alpha = await data.upsertTopic({ slug: "signals/alpha", title: "Alpha relay" });
    const beta = await data.upsertTopic({ slug: "signals/beta", title: "Beta relay" });
    await data.attachTopics(track.id, [beta.slug, alpha.slug]);
    await data.setMastery(beta.id, 2);
    async function html(path: string) {
      const response = await request(path, cookie);
      expect(response.status, path).toBe(200);
      return response.text();
    }
    for (const prefix of ["", "/ru"]) {
      const named = await html(
        prefix + "/tracks/" + track.slug + "?topic=" + beta.id + "&extra=kept",
      );
      expect(
        buttons(named, "Beta relay").every((button) => button.includes('aria-expanded="true"')),
      ).toBe(true);
      expect(
        buttons(named, "Alpha relay").every((button) => button.includes('aria-expanded="false"')),
      ).toBe(true);
      expect(named).not.toContain('class="s-tabs__count"');
      const unknown = await html(prefix + "/tracks/" + track.slug + "?topic=missing");
      expect(
        buttons(unknown, "Alpha relay").every((button) => button.includes('aria-expanded="true"')),
      ).toBe(true);
      expect(
        buttons(unknown, "Beta relay").every((button) => button.includes('aria-expanded="false"')),
      ).toBe(true);
    }
  });

  test("Programme progress is private and omits the detailed history", async () => {
    const cookie = await signIn("topic-query");
    const { user } = await (await request("/api/me", cookie)).json();
    const track = await forUser(env().db, user.id).createTrack("Private programme actions");
    const route = "/api/tracks/" + track.slug + "/programme-progress";
    const anonymous = await request(route);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("cache-control")).toBe("private, no-store");
    const other = await signIn("slug-reader");
    const foreign = await request(route, other);
    const previous = await request("/api/tracks/" + track.slug + "/progress", other);
    expect(foreign.status).toBe(404);
    expect(previous.status).toBe(404);
    // Nitro applies its standard no-cache policy to a missing resource on either route.
    expect(foreign.headers.get("cache-control")).toBe(previous.headers.get("cache-control"));
    expect(await foreign.json()).toMatchObject({ message: "Not found" });
    const response = await request(route, cookie);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      trackSlug: track.slug,
      dueReviews: [],
      nextStep: { kind: "plan" },
    });
  });

  test.runIf(!!chromePath())(
    "the Exercises count is in the first render and stays put through font loading and cached tab changes",
    async () => {
      const cookie = await signIn("topic-query");
      const { user } = await (await request("/api/me", cookie)).json();
      const { db, origin } = env();
      const owner = forUser(db, user.id);
      await owner.updateProfile({ onboardedAt: new Date() });
      const track = await owner.createTrack("Stable exercise count");
      const topic = await owner.upsertTopic({ slug: "tab-counter", title: "Counting" });
      await owner.attachTopics(track.id, [topic.slug]);
      const lesson = (await owner.createLesson({ topicId: topic.id, title: "Start here" }))!;
      const { id: _id, ...body } = exerciseV2;
      for (let n = 1; n <= 19; n++)
        await owner.createTrackExercise(track.id, {
          body: { ...body, title: "Exercise " + n },
          unlockedBy: [lesson.id],
        });
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        for (const width of [390, 1440]) {
          const page = await browser.newPage({ viewport: { width, height: 900 } });
          const separator = cookie.indexOf("=");
          await page
            .context()
            .addCookies([
              { url: origin, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) },
            ]);
          const base = origin + "/ru/tracks/" + track.slug;
          const bar = page.locator(".s-track-nav__links");
          const bounds = () =>
            bar
              .locator("a")
              .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().x));
          const graphs: string[] = [];
          page.on("request", (req) => {
            if (req.url().endsWith("/graph")) graphs.push(req.url());
          });
          // Only hold the count's font. Wait for the serif navigation labels to settle.
          let release!: () => void;
          const gate = new Promise<void>((resolve) => {
            release = resolve;
          });
          const font = /martian-mono-latin-wdth-normal.*\.woff2$/;
          await page.route(font, async (route) => {
            await gate;
            await route.continue();
          });
          try {
            const [response] = await Promise.all([
              page.goto(base + "/exercises", { waitUntil: "domcontentloaded" }),
              page.waitForRequest(font, { timeout: 10000 }),
            ]);
            const html = (await response!.text()).split('<script type="application/json"')[0]!;
            expect(html).toMatch(/<span[^>]*class="s-tabs__count"[^>]*> · 19<\/span>/);
            await page.evaluate(async () => {
              await document.fonts.load(
                '600 15px "Literata Variable"',
                "Программа Задачи Аудит Аналитика",
              );
            });
            const before = await bounds();
            expect(before).toHaveLength(4);
            release();
            await page.evaluate(() => document.fonts.ready);
            await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
            expect(await bounds()).toEqual(before);
            const count = bar.locator(".s-tabs__count");
            const first = await count.elementHandle();
            for (const path of [base, base + "/exercises"]) {
              await bar.locator('a[href="' + new URL(path).pathname + '"]').click();
              await page.waitForURL(path);
              expect((await count.innerText()).trim()).toBe("· 19");
              expect(await first!.evaluate((el) => el.isConnected)).toBe(true);
              expect(await bounds()).toEqual(before);
            }
            expect(graphs).toEqual([]);
          } finally {
            release();
            await page.close();
          }
        }
      } finally {
        await browser.close();
      }
    },
    30000,
  );

  test.runIf(!!chromePath())(
    "the Programme stays usable while reviews load and shares its graph with Exercises",
    async () => {
      const cookie = await signIn("topic-query");
      const { user } = await (await request("/api/me", cookie)).json();
      const { db, origin } = env();
      const data = forUser(db, user.id);
      await data.updateProfile({ onboardedAt: new Date() });
      const track = await data.createTrack("Delayed reviews");
      const first = await data.upsertTopic({ slug: "delayed/first", title: "Review topic" });
      const second = await data.upsertTopic({ slug: "delayed/second", title: "Next topic" });
      await data.attachTopics(track.id, [first.slug, second.slug]);
      const read = (await data.createLesson({
        topicId: first.id,
        title: "Practice quiz",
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
      const next = (await data.createLesson({ topicId: second.id, title: "Keep reading" }))!;
      await data.markLessonRead(read.id);
      await data.recordQuizAttempt(read.id, "q", [0], "ui");
      const { id: _id, ...body } = exerciseV2;
      const exercise = (await data.createTrackExercise(track.id, { body, unlockedBy: [read.id] }))!;
      const browser = await chromium.launch({ executablePath: chromePath() });
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      try {
        const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
        page.setDefaultTimeout(5000);
        const separator = cookie.indexOf("=");
        await page
          .context()
          .addCookies([
            { url: origin, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) },
          ]);
        const fullProgress = origin + "/api/tracks/" + track.slug + "/progress";
        const endpoint = origin + "/api/tracks/" + track.slug + "/programme-progress";
        const detailedRequests: string[] = [];
        page.on("request", (req) => {
          if (req.url() === fullProgress) detailedRequests.push(req.url());
        });
        await page.route(
          endpoint,
          async (route) => {
            await gate;
            await route.continue();
          },
          { times: 1 },
        );
        const [response] = await Promise.all([
          page.goto(origin + "/tracks/" + track.slug),
          page.waitForRequest(endpoint),
        ]);
        const html = (await response!.text()).split('<script type="application/json"')[0]!;
        expect(html).toContain(next.title);
        expect(html).not.toContain("s-track-exercises");
        expect(html).toContain('href="/tracks/' + track.slug + '/exercises"');
        expect(html).not.toContain('class="s-track-progress__next"');
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await page.locator('.s-course__row[aria-current="step"]').waitFor();
        const tabs = page.locator(".s-track-nav__links");
        expect(await tabs.locator('[aria-current="page"]').innerText()).toBe("Programme");
        const practice = origin + "/tracks/" + track.slug + "/exercises";
        const tasks = page.locator(".s-track-exercises");
        const requests: string[] = [];
        page.on("request", (req) => requests.push(new URL(req.url()).pathname));
        await tabs.getByRole("link", { name: "Exercises · 1" }).click();
        await page.waitForURL(practice);
        await tasks.locator('a[href="/exercises/' + exercise.id + '"]').waitFor();
        expect(
          await tabs.getByRole("link", { name: "Exercises · 1" }).getAttribute("aria-current"),
        ).toBe("page");
        expect(await tasks.locator(".s-practice-next a").count()).toBe(1);
        expect(
          requests.filter((path) => path.startsWith("/api/cabinet/") || path === "/api/me"),
        ).toEqual(["/api/cabinet/tracks/" + track.slug]);
        const toggle = tasks.locator(".s-practice-search");
        expect(await tasks.getByRole("searchbox").count()).toBe(0);
        await toggle.press("Enter");
        await tasks.getByRole("searchbox").waitFor();
        await page.keyboard.press("Escape");
        expect(await toggle.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
        expect(requests.filter((path) => /^\/api\/(tracks|topics)\//.test(path))).toEqual([]);
        release();
        await page.goBack();
        await page.locator(".s-course").waitFor();
        const review = page.locator(".s-track-progress__next");
        await review.waitFor();
        expect(await review.getAttribute("href")).toContain("/reviews/" + first.id + "/practice");
        expect(detailedRequests).toEqual([]);
        expect(await page.getByRole("button", { name: /Quiz mistakes/ }).count()).toBe(0);
        expect(requests.filter((path) => /^\/api\/(tracks|topics)\//.test(path))).toEqual([]);
        await page.route(endpoint, (route) => route.fulfill({ status: 422 }), { times: 1 });
        await page.reload();
        await page.locator(".s-track-progress button").click();
        await review.waitFor();
        requests.length = 0;
        await page.goto(practice);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await tasks.waitFor();
        expect(
          requests.filter((path) =>
            /\/(graph|progress|programme-progress|audit|analytics)$|^\/api\/topics\//.test(path),
          ),
        ).toEqual([]);
        const errors: string[] = [];
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        await page.goto(origin + "/ru/tracks/" + track.slug + "?from=old#exercises");
        await page.waitForURL(origin + "/ru/tracks/" + track.slug + "/exercises?from=old");
        await tasks.waitFor();
        expect(
          await tabs.getByRole("link", { name: "Задачи · 1" }).getAttribute("aria-current"),
        ).toBe("page");
        // A slow new Track must not show links to the previous Track, even across a locale switch.
        await tabs.getByRole("link", { name: "Программа" }).click();
        await review.waitFor();
        expect(await review.getAttribute("href")).toContain("/ru/reviews/" + first.id);
        const other = await data.createTrack("Different programme");
        const grill = (await data.startGrill({ trackId: other.id, title: "Different recall" }))!;
        const otherPath = "/tracks/" + other.slug;
        let allow!: () => void;
        const hold = new Promise<void>((resolve) => {
          allow = resolve;
        });
        const otherEndpoint = origin + "/api/tracks/" + other.slug + "/programme-progress";
        await page.route(
          otherEndpoint,
          async (intercepted) => {
            await hold;
            await intercepted.continue();
          },
          { times: 1 },
        );
        try {
          await Promise.all([
            page.waitForRequest(otherEndpoint),
            page.evaluate(
              "window.useNuxtApp().$router.push(" + JSON.stringify("/ru" + otherPath) + ")",
            ),
          ]);
          await page.getByRole("heading", { name: other.title, exact: true }).waitFor();
          expect(await review.count()).toBe(0);
        } finally {
          allow();
        }
        await review.waitFor();
        expect(await review.getAttribute("href")).toBe("/ru/grills/" + grill.id);
        await page.evaluate("window.useNuxtApp().$router.push(" + JSON.stringify(otherPath) + ")");
        await page.waitForURL(origin + otherPath);
        await page.locator('.s-track-progress__next[href="/grills/' + grill.id + '"]').waitFor();
        expect(errors).toEqual([]);
      } finally {
        release();
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "a hydrated Read the original click persists the Reading Language and refreshes the Track",
    async () => {
      const cookie = await signIn("topic-query");
      const { user } = await (await request("/api/me", cookie)).json();
      const data = forUser(env().db, user.id);
      await data.updateProfile({ onboardedAt: new Date() });
      const track = await data.createTrack({
        title: "Циклы",
        language: "ru",
        availableLanguages: ["ru", "en"],
      });
      await data.updateTrack(track.id, { translation: { language: "en", title: "Loops" } });
      await data.updateTrack(track.id, { title: "Циклы и условия" });
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const separator = cookie.indexOf("=");
        await page.context().addCookies([
          {
            url: env().origin,
            name: cookie.slice(0, separator),
            value: cookie.slice(separator + 1),
          },
        ]);
        await page.goto(env().origin + "/tracks/" + track.slug);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await page.getByRole("heading", { name: "Loops", exact: true }).waitFor();
        await page.getByRole("link", { name: "Read the original" }).click();
        await page
          .getByRole("heading", { name: "Циклы и условия", exact: true })
          .waitFor({ timeout: 5000 });
        expect(new URL(page.url()).searchParams.has("language")).toBe(false);
        expect((await data.getTrack(track.id))?.readingLanguage).toBe("ru");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "Programme does not wait on a closed Author summary",
    async () => {
      const cookie = await signIn("topic-query");
      const { user } = await (await request("/api/me", cookie)).json();
      const { db, origin } = env();
      const owner = forUser(db, user.id);
      await owner.updateProfile({ onboardedAt: new Date() });
      const track = await owner.createTrack("Deferred author summary");
      const topic = await owner.upsertTopic({ slug: "summary-timing", title: "Ready to study" });
      await owner.attachTopics(track.id, [topic.slug]);
      await owner.createLesson({ topicId: topic.id, title: "First reading" });
      await owner.issueInviteCodes(track.id, { label: "Existing codes", count: 1 });
      const path = "/tracks/" + track.slug;
      const api = `/api/tracks/${track.id}/`;
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const separator = cookie.indexOf("=");
        await page
          .context()
          .addCookies([
            { url: origin, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) },
          ]);
        await page.goto(origin + "/dashboard");
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const requests: string[] = [];
        page.on("request", (req) => {
          const route = new URL(req.url()).pathname;
          if (route.startsWith(api)) requests.push(route.slice(api.length));
        });
        let release!: () => void;
        const hold = new Promise<void>((resolve) => (release = resolve));
        await page.route(origin + api + "audit", async (intercepted) => {
          await hold;
          await intercepted.continue();
        });
        try {
          await page.locator(`a[href="${path}"]`).first().click({ noWaitAfter: true });
          await page.locator(".s-course").waitFor({ timeout: 5000 });
          const summary = page.locator(".s-track-summary");
          expect(await summary.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
          expect(requests).toEqual(["invite-codes"]);
          const toggle = summary.locator("summary");
          await toggle.click();
          await toggle.click();
          await toggle.click();
          release();
          await summary.getByText("Green Blocks", { exact: true }).waitFor();
          await summary.getByText("Learners", { exact: true }).waitFor();
          await summary.locator(`a[href="${path}/codes"]`).waitFor();
          expect([...requests].sort()).toEqual(["analytics", "audit", "invite-codes"]);
        } finally {
          release();
        }
        const summary = page.locator(".s-track-summary");
        await summary.locator("summary").click();
        await summary.locator("summary").click();
        await summary.getByText("Green Blocks", { exact: true }).waitFor();
        expect([...requests].sort()).toEqual(["analytics", "audit", "invite-codes"]);
        await summary.getByRole("link", { name: "Content audit", exact: true }).click();
        await page.waitForURL(origin + path + "/audit");
        await page.getByText("Track flow", { exact: true }).waitFor();
        await page
          .getByRole("navigation", { name: "Track pages" })
          .getByRole("link", { name: "Analytics", exact: true })
          .click();
        await page.waitForURL(origin + path + "/analytics");
        await page.getByRole("heading", { name: "Learners of the Track" }).waitFor();
        expect(
          requests.filter((entry) => entry === "audit" || entry === "analytics").sort(),
        ).toEqual(["analytics", "audit"]);

        // A direct, cold Audit entry still renders its data on the server.
        const auditResponse = await page.goto(origin + path + "/audit");
        expect((await auditResponse!.text()).split('<script type="application/json"')[0]).toContain(
          "Track flow",
        );
        requests.length = 0;
        const response = await page.goto(origin + path);
        const html = await response!.text();
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const markup = html.split('<script type="application/json"')[0]!;
        expect(markup).toContain("First reading");
        expect(markup).not.toContain("Green Blocks");
        expect(
          await page.evaluate(
            "window.useNuxtApp().payload.data[" + JSON.stringify("content-audit:" + track.id) + "]",
          ),
        ).toBeUndefined();
        expect(requests).toEqual([]);

        // Retry only the failed request, leaving successful cards and the Programme usable.
        await page.route(
          origin + api + "analytics",
          (intercepted) => intercepted.fulfill({ status: 503 }),
          {
            times: 1,
          },
        );
        await summary.locator("summary").click();
        await summary.getByText("Green Blocks", { exact: true }).waitFor();
        await summary.getByRole("button", { name: "Retry" }).click();
        await summary.getByText("Learners", { exact: true }).waitFor();
        expect([...requests].sort()).toEqual(["analytics", "analytics", "audit"]);

        const other = await owner.createTrack("Different author summary");
        await page.evaluate(
          "window.useNuxtApp().$router.push(" + JSON.stringify("/tracks/" + other.slug) + ")",
        );
        await page.getByRole("heading", { name: other.title, exact: true }).waitFor();
        expect(await summary.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
        await summary.locator("summary").click();
        await summary.getByText("Green Blocks", { exact: true }).waitFor();
        expect(await summary.locator('a[href$="/codes"]').count()).toBe(0);
        expect([...requests].sort()).toEqual(["analytics", "analytics", "audit"]);
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "the publication dialog on Exercises waits for fresh audit data and can retry",
    async () => {
      const cookie = await signIn("visibility-audit-owner");
      const { user } = await (await request("/api/me", cookie)).json();
      const { db, origin } = env();
      const owner = forUser(db, user.id);
      await owner.updateProfile({ onboardedAt: new Date() });
      const track = await owner.createTrack("Publication from Exercises");
      const topic = await owner.upsertTopic({
        slug: "publish-from-exercises",
        title: "Publication checks",
      });
      await owner.attachTopics(track.id, [topic.slug]);
      const lesson = (await owner.createLesson({
        topicId: topic.id,
        title: "Lesson with pending audit",
        blocks: [{ id: "lesson-text", type: "theory", markdown: "An explanation to review." }],
      }))!;
      const { id: _id, ...body } = exerciseV2;
      await owner.createTrackExercise(track.id, { body, unlockedBy: [lesson.id] });
      const base = `${origin}/tracks/${track.slug}/exercises`;
      const endpoint = `${origin}/api/tracks/${track.id}/audit`;
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const separator = cookie.indexOf("=");
        await page
          .context()
          .addCookies([
            { url: origin, name: cookie.slice(0, separator), value: cookie.slice(separator + 1) },
          ]);
        let auditRequests = 0;
        page.on("request", (req) => {
          if (req.url() === endpoint) auditRequests++;
        });
        await page.route(endpoint, (intercepted) => intercepted.fulfill({ status: 503 }), {
          times: 1,
        });
        await page.goto(base + "?visibility=edit");
        const dialog = page.getByRole("dialog", { name: "Track visibility" });
        await dialog.getByText("By invite code", { exact: true }).click();
        await dialog.getByRole("checkbox").check();
        const save = dialog.getByRole("button", { name: "Save", exact: true });
        const retry = dialog.getByRole("button", { name: "Retry" });
        const visibilityWrite = (id = track.id) =>
          page.waitForResponse(
            (res) =>
              res.url() === `${origin}/api/tracks/${id}/visibility` &&
              res.request().method() === "PATCH",
          );
        await retry.waitFor();
        expect(await save.isEnabled()).toBe(true);
        expect(auditRequests).toBe(1);

        await retry.click();
        await dialog.getByText(/Before opening by invitation/).waitFor();
        expect(await save.isEnabled()).toBe(true);
        expect(auditRequests).toBe(2);

        const [rejected] = await Promise.all([visibilityWrite(), save.click()]);
        expect(rejected.status()).toBe(409);
        await dialog
          .getByText("Lesson Lesson with pending audit, Block lesson-text: unchecked.")
          .waitFor();
        expect(auditRequests).toBe(3);
        await dialog.getByRole("button", { name: "Cancel" }).click();
        await dialog.waitFor({ state: "hidden" });
        let release!: () => void;
        const hold = new Promise<void>((resolve) => (release = resolve));
        await page.route(
          endpoint,
          async (intercepted) => {
            await hold;
            await intercepted.continue();
          },
          { times: 1 },
        );
        try {
          await page.getByRole("button", { name: "Track actions" }).click();
          await Promise.all([
            page.waitForRequest(endpoint),
            page.getByRole("menuitem", { name: "Track visibility" }).click(),
          ]);
          await dialog.getByText("By invite code", { exact: true }).click();
          await dialog.getByRole("checkbox").check();
          expect(await save.isEnabled()).toBe(true);
          expect(await dialog.getByText(/Before opening by invitation/).count()).toBe(0);
          const aborted = page.waitForEvent("requestfailed", (req) => req.url() === endpoint);
          await dialog.getByRole("button", { name: "Cancel" }).click();
          await dialog.waitFor({ state: "hidden" });
          release();
          await aborted;
        } finally {
          release();
        }
        expect(auditRequests).toBe(4);

        // A failed read-only audit must not prevent taking an already public Track private.
        await owner.setTrackVisibility(track.id, "public", true);
        await page.route(endpoint, (intercepted) => intercepted.fulfill({ status: 503 }), {
          times: 1,
        });
        await page.goto(base + "?visibility=edit");
        await dialog.getByRole("button", { name: "Retry" }).waitFor();
        expect(await save.isEnabled()).toBe(true);
        const [unpublished] = await Promise.all([visibilityWrite(), save.click()]);
        expect(unpublished.status()).toBe(200);
        await dialog.waitFor({ state: "hidden" });
        expect((await owner.getTrack(track.id))?.visibility).toBe("private");

        // A ready Track can open by invitation even though the dialog's report request fails.
        const ready = await owner.createTrack("Ready for invitations");
        await owner.attachTopics(ready.id, [topic.slug]);
        await auditTrackGreen(owner, ready.id);
        expect((await owner.getTrackAudit(ready.id))?.inviteReady).toBe(true);
        await page.route(
          `${origin}/api/tracks/${ready.id}/audit`,
          (intercepted) => intercepted.fulfill({ status: 503 }),
          { times: 1 },
        );
        await page.goto(`${origin}/tracks/${ready.slug}?visibility=edit`);
        await dialog.getByText("By invite code", { exact: true }).click();
        await retry.waitFor();
        const [openedByInvite] = await Promise.all([visibilityWrite(ready.id), save.click()]);
        expect(openedByInvite.status()).toBe(200);
        await dialog.waitFor({ state: "hidden" });
        expect((await owner.getTrack(ready.id))?.visibility).toBe("invite");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "the Russian publishing dialog localizes blocking issues",
    async () => {
      const cookie = await signIn("topic-query");
      const { user } = await (await request("/api/me", cookie)).json();
      const data = forUser(env().db, user.id);
      await data.updateProfile({ onboardedAt: new Date() });
      const track = await data.createTrack("Публикация");
      const topic = await data.upsertTopic({ slug: "empty", title: "Тема" });
      await data.attachTopics(track.id, [topic.slug]);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const separator = cookie.indexOf("=");
        await page.context().addCookies([
          {
            url: env().origin,
            name: cookie.slice(0, separator),
            value: cookie.slice(separator + 1),
          },
        ]);
        await page.goto(env().origin + "/ru/tracks/" + track.slug + "?visibility=edit");
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("checkbox").check();
        await dialog.getByRole("button", { name: "Опубликовать", exact: true }).click();
        await dialog
          .getByText("В теме empty нет уроков.", { exact: true })
          .waitFor({ timeout: 5000 });
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "the Track board and list keep the picked Topic in ?topic= after reload",
    async () => {
      const cookie = await signIn("topic-query");
      const { user } = await (await request("/api/me", cookie)).json();
      const data = forUser(env().db, user.id);
      await data.updateProfile({ onboardedAt: new Date() });
      const track = await data.createTrack("Selection");
      const alpha = await data.upsertTopic({ slug: "selection/alpha", title: "Alpha relay" });
      const beta = await data.upsertTopic({ slug: "selection/beta", title: "Beta relay" });
      await data.attachTopics(track.id, [beta.slug, alpha.slug]);
      const completed = (await data.createLesson({ topicId: beta.id, title: "Beta basics" }))!;
      await data.markLessonRead(completed.id);
      const next = (await data.createLesson({ topicId: alpha.id, title: "Alpha basics" }))!;
      const browser = await chromium.launch({ executablePath: chromePath() });
      const errors: string[] = [];
      try {
        const { origin } = env();
        const page = await browser.newPage({ viewport: { width: 420, height: 360 } });
        page.on("pageerror", (error: Error) => errors.push(error.message));
        let graphs = 0;
        const guardRequests: string[] = [];
        const cabinetPath = "/api/cabinet/tracks/" + track.slug;
        page.on("request", (req: { url: () => string }) => {
          const pathname = new URL(req.url()).pathname;
          if (pathname.endsWith("/graph")) graphs += 1;
          if (pathname === "/api/me" || pathname === cabinetPath) guardRequests.push(pathname);
        });
        const separator = cookie.indexOf("=");
        await page.context().addCookies([
          {
            url: origin,
            name: cookie.slice(0, separator),
            value: cookie.slice(separator + 1),
          },
        ]);
        const path = "/ru/tracks/" + track.slug;
        await page.goto(origin + "/ru/dashboard");
        const hydrated = "window.useNuxtApp?.().isHydrating === false";
        await page.waitForFunction(hydrated);
        guardRequests.length = 0;
        const response = await page.goto(origin + path + "?extra=kept");
        expect(response?.status()).toBe(200);
        expect(await response!.text()).not.toContain('"mcpUrl"');
        await page.waitForFunction(hydrated);
        await page.locator(".s-course").waitFor();
        await expectPressed(page, "Alpha relay", true);
        expect(new URL(page.url()).searchParams.has("topic")).toBe(false);
        const hydrationRequests = guardRequests.splice(0);
        const loadedGraphs = graphs;
        const started = await page.evaluate(() => performance.timeOrigin);
        const historyBefore = await page.evaluate(() => history.length);
        const betaButton = page.locator(".s-course").getByRole("button", { name: "Beta relay" });
        await page.waitForLoadState("networkidle");
        expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(
          await page.evaluate(() => window.innerHeight),
        );
        await page.evaluate(() => window.scrollTo(0, 120));
        // A DOM click does not scroll the way the test runner's pointer does.
        await betaButton.evaluate((button: HTMLButtonElement) => button.click());
        await page.waitForURL((url: URL) => url.searchParams.get("topic") === beta.id);
        expect({ hydration: hydrationRequests, topic: guardRequests }).toEqual({
          hydration: [cabinetPath],
          topic: [cabinetPath],
        });
        const address = new URL(page.url());
        expect(address.pathname).toBe(path);
        expect(address.searchParams.get("extra")).toBe("kept");
        expect(address.searchParams.getAll("topic")).toEqual([beta.id]);
        expect(await page.evaluate(() => history.length)).toBe(historyBefore);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(started);
        expect(graphs).toBe(loadedGraphs);
        await page.evaluate(
          () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
        );
        expect(await page.evaluate(() => window.scrollY)).toBe(120);
        await expectPressed(page, "Beta relay", true);

        await page.reload();
        await page.waitForFunction(hydrated);
        expect(new URL(page.url()).searchParams.get("topic")).toBe(beta!.id);
        await expectPressed(page, "Beta relay", true);
        await expectPressed(page, "Alpha relay", false);

        await page.goBack();
        await page.waitForURL((url: URL) => url.pathname === "/ru/dashboard");
        await page.goForward();
        await page.waitForURL((url: URL) => url.searchParams.get("topic") === beta.id);
        await page.waitForFunction(hydrated);
        await expectPressed(page, "Beta relay", true);

        await page.setViewportSize({ width: 1440, height: 900 });
        await page.getByRole("button", { name: "Карта тем" }).click();
        const board = page.locator(".s-board--board");
        await board.waitFor();
        const wideGraphs = graphs;
        const wideStart = await page.evaluate(() => performance.timeOrigin);
        const alphaPart = board.getByRole("button", { name: "Alpha relay" });
        const betaPart = board.getByRole("button", { name: "Beta relay" });
        expect(await alphaPart.evaluate((part) => getComputedStyle(part).opacity)).toBe("1");
        await alphaPart.click();
        await page.waitForURL((url: URL) => url.searchParams.get("topic") === alpha.id);
        expect(new URL(page.url()).searchParams.get("extra")).toBe("kept");
        expect(new URL(page.url()).pathname).toBe(path);
        expect(graphs).toBe(wideGraphs);
        expect(await page.evaluate(() => performance.timeOrigin)).toBe(wideStart);
        await expectPressed(page, "Alpha relay", true);
        expect(await betaPart.evaluate((part) => getComputedStyle(part).opacity)).toBe("1");

        await page.goto(origin + path + "?topic=missing&extra=kept");
        await page.waitForFunction(hydrated);
        expect(new URL(page.url()).searchParams.get("topic")).toBe("missing");
        await expectPressed(page, "Alpha relay", true);

        await data.markLessonRead(next.id);
        await page.reload();
        await page.waitForFunction(hydrated);
        await expectPressed(page, "Beta relay", true);
        expect(new URL(page.url()).searchParams.get("topic")).toBe("missing");
        // Pages that consume the profile still fetch it on a real link navigation.
        for (const [section, destination] of [
          [".s-rail__nav", "/ru/dashboard"],
          [".s-rail__nav", "/ru/settings?from=learning"],
          ["main", "/ru/settings/connect?from=learning"],
        ] as const) {
          const [profile] = await Promise.all([
            page.waitForResponse((response) => response.url() === origin + "/api/me"),
            page
              .locator(section + ' a[href="' + destination + '"]')
              .first()
              .click(),
          ]);
          await page.waitForURL(origin + destination);
          expect(profile.status()).toBe(200);
          expect((await profile.json()).user.id).toBe(user.id);
        }
        expect(errors).toEqual([]);
      } finally {
        await browser.close();
      }
    },
    60_000,
  );
}

async function expectPressed(
  page: {
    locator: (selector: string) => {
      getByRole: (
        role: "button",
        options: { name: string },
      ) => {
        count: () => Promise<number>;
        nth: (index: number) => { getAttribute: (name: string) => Promise<string | null> };
      };
    };
  },
  title: string,
  pressed: boolean,
) {
  const buttons = page.locator(".s-board, .s-course").getByRole("button", { name: title });
  expect(await buttons.count()).toBeGreaterThan(0);
  for (let i = 0; i < (await buttons.count()); i += 1) {
    const button = buttons.nth(i);
    expect(
      (await button.getAttribute("aria-expanded")) ?? (await button.getAttribute("aria-pressed")),
    ).toBe(String(pressed));
  }
}
