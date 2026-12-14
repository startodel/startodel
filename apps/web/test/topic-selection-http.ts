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
      const unknown = await html(prefix + "/tracks/" + track.slug + "?topic=missing");
      expect(
        buttons(unknown, "Alpha relay").every((button) => button.includes('aria-expanded="true"')),
      ).toBe(true);
      expect(
        buttons(unknown, "Beta relay").every((button) => button.includes('aria-expanded="false"')),
      ).toBe(true);
    }
  });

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
        page.on("request", (req: { url: () => string }) => {
          if (new URL(req.url()).pathname.endsWith("/graph")) graphs += 1;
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
        await page.goto(origin + path + "?extra=kept");
        await page.waitForFunction(hydrated);
        await page.locator(".s-course").waitFor();
        await expectPressed(page, "Alpha relay", true);
        expect(new URL(page.url()).searchParams.has("topic")).toBe(false);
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
