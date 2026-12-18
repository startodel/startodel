import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";
import { nodeTrack, studyNode } from "../../../packages/db/test/reset-fixture";
import { chromium, chromePath } from "./browser";
import ru from "../i18n/locales/ru.json";
import en from "../i18n/locales/en.json";

export function trackResetHttpTests(
  environment: () => { db: Database; origin: string; publicOrigin: string },
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  setServerTime: (time: string | null) => Promise<void>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
) {
  async function account(login: string, preferredLanguage: "ru" | "en" = "en") {
    const cookie = await signIn(login);
    const { user, handle } = await (await request("/api/me", cookie)).json();
    const data = forUser(environment().db, user.id);
    await data.updateProfile({ onboardedAt: new Date(), preferredLanguage });
    const { token } = await data.mcpTokens.create("Fresh start");
    const authorization = "Bearer " + token;
    async function tool(name: string, args: Record<string, unknown> = {}) {
      const response = await rpc("tools/call", { name, arguments: args }, { authorization });
      return (await response.json()).result;
    }
    const preview = async (trackId: string) =>
      (await tool("request_track_reset", { trackId })).structuredContent;
    return { cookie, handle, data, authorization, tool, preview, id: user.id };
  }
  async function whileLocked(userId: string, body: () => Promise<void>) {
    const gate = await environment().db.$client.connect();
    let open = false;
    try {
      await gate.query("begin");
      open = true;
      // Fail fast if another session already holds the row. The timeout does not
      // cancel the lock once it is acquired.
      await gate.query("set local lock_timeout = '2s'");
      await gate.query("set local statement_timeout = '3s'");
      await gate.query("select id from users where id=$1 for update", [userId]);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Reset lock was held too long")), 10000);
        body().then(
          () => {
            clearTimeout(timer);
            resolve();
          },
          (error: unknown) => {
            clearTimeout(timer);
            reject(error);
          },
        );
      });
    } finally {
      if (open) await gate.query("rollback").catch(() => undefined);
      gate.release();
    }
  }
  test.each(["owner", "enrolled"])(
    "Track reset via MCP and Session for the %s",
    async (kind) => {
      const { db, origin, publicOrigin } = environment();
      const owner = await account("reset-" + kind);
      const other = await account("reset-other-" + kind, "ru");
      const fixture = await nodeTrack(db, owner.id);
      const { track, lesson } = fixture;
      const trackId = track.id;
      expect(await other.preview(trackId)).toEqual({ error: "Not found" });
      const learner = kind === "owner" ? owner : other;
      const foreign = kind === "owner" ? other : owner;
      if (kind === "enrolled") await learner.data.enrollTrack(owner.handle, track.slug);
      const empty = await learner.preview(trackId);
      expect(empty.status).toBe("empty");
      expect(empty).not.toHaveProperty("confirmationUrl");
      const { question } = await studyNode(learner.data, fixture);
      const { tool, cookie, preview } = learner;
      expect((await tool("request_track_reset", { trackId, confirm: true })).isError).toBe(true);
      const plan = await preview(trackId);
      expect(plan).toMatchObject({
        learner: learner.handle,
        track: { id: trackId, slug: track.slug },
        status: "ready",
        counts: { reads: 1, questions: 1, exercises: 1 },
      });
      expect(plan).not.toHaveProperty("proof");
      const url = new URL(plan.confirmationUrl);
      expect(url.origin).toBe(publicOrigin);
      expect(url.pathname).toBe(kind === "owner" ? "/reset-track" : "/ru/reset-track");
      const api = "/api/track-reset/" + url.searchParams.get("request");
      const page = await request(url.pathname + url.search, cookie);
      expect(page.headers.get("x-frame-options")).toBe("DENY");
      expect(page.headers.get("cache-control")).toBe("private, no-store");
      expect(await page.text()).toContain(
        kind === "owner" ? en.resetTrack.approve : ru.resetTrack.approve,
      );
      expect((await request(api, foreign.cookie)).status).toBe(404);
      expect((await request(api + "x", cookie)).status).toBe(404);
      expect((await request(api)).status).toBe(401);
      const web = await (await request(api, cookie)).json();
      expect(web.counts).toEqual(plan.counts);
      const post = (headers: Record<string, string>, approval = web.proof) =>
        fetch(origin + api, {
          method: "POST",
          headers: { "content-type": "application/json", origin: publicOrigin, ...headers },
          body: JSON.stringify({ approval }),
        });
      expect((await post({ authorization: learner.authorization })).status).toBe(401);
      expect((await post({ cookie: foreign.cookie })).status).toBe(403);
      expect((await post({ cookie, origin: "https://other.example" })).status).toBe(403);
      expect((await post({ cookie, origin: "" })).status).toBe(403);
      expect((await post({ cookie }, "a".repeat(43))).status).toBe(403);
      expect((await post({ cookie, "content-type": "text/plain" })).status).toBe(403);
      const anonymous = await (await request(url.pathname + url.search)).text();
      expect(anonymous).toContain(kind === "owner" ? en.resetTrack.signIn : ru.resetTrack.signIn);
      expect(anonymous).not.toContain(web.proof);
      expect(anonymous).not.toContain(track.title);
      try {
        await setServerTime(plan.expiresAt);
        expect((await post({ cookie })).status).toBe(404);
      } finally {
        await setServerTime(null);
      }
      expect((await learner.data.getDashboard()).nextStep.kind).toBe("grill");
      expect((await post({ cookie })).status).toBe(200);
      const replay = await post({ cookie });
      expect(replay.status).toBe(409);
      expect((await replay.json()).message).toBe("Request no longer current");
      expect(
        (await tool("judge_grill_answer", { questionId: question.id, verdict: "weak" })).isError,
      ).toBe(true);
      expect((await tool("get_progress")).structuredContent).toMatchObject({
        dueReviewsCount: 0,
        openGrills: [],
        recentQuizAttempts: [],
        recentExerciseAttempts: [],
        perTrack: [{ completed: 0 }],
      });
      expect(
        (await tool("get_guide", { track: trackId })).structuredContent.nextSteps[0],
      ).toMatchObject({ lessonId: lesson.id });
      expect(await (await request("/api/dashboard", cookie)).json()).toMatchObject({
        tracks: [{ percent: 0 }],
        dueReviewsCount: 0,
        nextStep: { kind: "study", topic: { firstLessonId: lesson.id } },
      });
      const dashboard = await (await request("/ru/dashboard", cookie)).text();
      expect(dashboard).toContain('href="/ru/lessons/' + lesson.id + "?track=" + track.slug + '"');
      await learner.data.markLessonRead(lesson.id);
      const changed = await post({ cookie });
      expect(changed.status).toBe(409);
      expect((await changed.json()).message).toBe("Request no longer current");
      expect((await preview(trackId)).counts.reads).toBe(1);
      const session = (await learner.data.startGrill({ title: "General recall" }))!;
      await learner.data.addGrillQuestion(session.id, {
        prompt: "Why wait?",
        topicId: fixture.topic.id,
      });
      const blocked = await preview(trackId);
      expect(blocked).toMatchObject({
        status: "blocked",
        conflicts: [{ reason: "grill_context", slug: fixture.topic.slug }],
      });
      expect(blocked).not.toHaveProperty("confirmationUrl");
    },
    30000,
  );

  test("a busy reset lock is retryable and a stale approval is not", async () => {
    const { db, origin, publicOrigin } = environment();
    const learner = await account("reset-busy");
    const fixture = await nodeTrack(db, learner.id);
    await studyNode(learner.data, fixture);
    const plan = await learner.preview(fixture.track.id);
    const url = new URL(plan.confirmationUrl);
    const api = "/api/track-reset/" + url.searchParams.get("request");
    const web = await (await request(api, learner.cookie)).json();
    const post = () =>
      fetch(origin + api, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: publicOrigin,
          cookie: learner.cookie,
        },
        body: JSON.stringify({ approval: web.proof }),
      });
    await whileLocked(learner.id, async () => {
      const busy = await post();
      expect(busy.status).toBe(503);
      expect(busy.headers.get("retry-after")).toBe("2");
      expect((await busy.json()).message).toBe("Reset is temporarily busy. Try again.");
    });
    expect((await learner.preview(fixture.track.id)).counts.reads).toBe(1);
    await learner.data.markLessonRead(fixture.lesson.id);
    const stale = await post();
    expect(stale.status).toBe(409);
    expect((await stale.json()).message).toBe("Request no longer current");
    expect((await learner.preview(fixture.track.id)).status).toBe("ready");
  });

  test.runIf(!!chromePath())(
    "a busy reset lock lets the learner try the same link again",
    async () => {
      const { db, origin, publicOrigin } = environment();
      const learner = await account("reset-busy-web", "ru");
      const fixture = await nodeTrack(db, learner.id);
      await studyNode(learner.data, fixture);
      const { confirmationUrl } = await learner.preview(fixture.track.id);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          hasTouch: true,
        });
        page.setDefaultTimeout(10000);
        await page.route("**/*", async (route) => {
          const url = new URL(route.request().url());
          if (url.origin !== publicOrigin) return route.abort();
          await route.fulfill({
            response: await route.fetch({
              url: origin + url.pathname + url.search,
              maxRedirects: 0,
            }),
          });
        });
        const [name, value] = learner.cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: publicOrigin }]);
        await page.goto(confirmationUrl);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const approve = page.getByRole("button", { name: ru.resetTrack.approve });
        await approve.waitFor();
        expect(await approve.isDisabled()).toBe(true);
        await page.getByRole("checkbox").tap();
        expect(await approve.isEnabled()).toBe(true);
        await approve.scrollIntoViewIfNeeded();
        const posted = page.waitForResponse(
          (response) =>
            response.request().method() === "POST" && response.url().includes("/api/track-reset/"),
          { timeout: 10000 },
        );
        await whileLocked(learner.id, async () => {
          await approve.tap();
          expect((await posted).status()).toBe(503);
          await page.getByText(ru.resetTrack.busyTitle).waitFor();
        });
        expect(await page.getByText(ru.resetTrack.busy).count()).toBe(1);
        expect(await page.getByText(ru.resetTrack.failed).count()).toBe(0);
        expect(await approve.isEnabled()).toBe(true);
        await approve.tap();
        await page.getByText(ru.resetTrack.done).waitFor();
        expect((await learner.preview(fixture.track.id)).status).toBe("empty");
      } finally {
        await browser.close();
      }
    },
    30000,
  );

  test.runIf(!!chromePath())(
    "Track reset requires the learner's explicit choice on mobile",
    async () => {
      const { db, origin, publicOrigin } = environment();
      const learner = await account("reset-web", "ru");
      const fixture = await nodeTrack(db, learner.id);
      await studyNode(learner.data, fixture);
      const { confirmationUrl } = await learner.preview(fixture.track.id);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          hasTouch: true,
        });
        page.setDefaultTimeout(10000);
        // Route the test installation's configured public origin to its loopback listener.
        await page.route("**/*", async (route) => {
          const url = new URL(route.request().url());
          if (url.origin !== publicOrigin) return route.abort();
          await route.fulfill({
            response: await route.fetch({
              url: origin + url.pathname + url.search,
              maxRedirects: 0,
            }),
          });
        });
        const [name, value] = learner.cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: publicOrigin }]);
        await page.goto(confirmationUrl);
        const approve = page.getByRole("button", { name: ru.resetTrack.approve });
        await approve.waitFor();
        expect(await approve.isDisabled()).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
          390,
        );
        await page.getByRole("checkbox").tap();
        await approve.tap();
        await page.getByText(ru.resetTrack.done).waitFor();
        expect((await learner.preview(fixture.track.id)).status).toBe("empty");
      } finally {
        await browser.close();
      }
    },
    30000,
  );
}
