import { pythonExercise } from "./exercise-v2";
import { fakeRunner } from "./fake-runner";
import { startBuiltServer } from "./built-server";
import { auditTrackGreen } from "../../../packages/db/test/audit-fixture";
import { socketLesson } from "./publish-screenshots.mjs";
import { chromePath, chromium, pointAtWord } from "./browser";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { brandIconCacheControl, serverIconSizes } from "../shared/server-icons";
import { LEGAL_TERMS_VERSION, NODE_RUNTIME, RUN_LIMITS } from "@startodel/core";
import { forUser, type Database } from "@startodel/db";
import { expect, onTestFinished, test, vi } from "vite-plus/test";
import legal from "../app/utils/legal.generated.json";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity";
import { cookie as readCookie, cookieHeader } from "./cookies";

const publicHtmlCache = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";
const publicAssetCache = "public, max-age=300, stale-while-revalidate=3600";

function expectPublicHtml(response: Response, policy = publicHtmlCache) {
  expect(response.headers.get("cache-control")).toBe(policy);
  const vary = response.headers.get("vary")?.toLowerCase().split(/,\s*/);
  expect(vary).toEqual(expect.arrayContaining(["cookie", "accept-encoding"]));
  expect(response.headers.getSetCookie()).toEqual([]);
}

function expectNoLanding(html: string) {
  expect(html).not.toContain('class="landing"');
  expect(html).not.toMatch(/<link\b[^>]*\brel="canonical"/);
}

function expectSocialHead(
  html: string,
  path: string,
  lang: string,
  type = "website",
  contentLocale?: string,
) {
  const origin = "https://startodel.example";
  const localized = (prefix: string) => origin + (prefix && path === "/" ? prefix : prefix + path);
  const image =
    origin +
    "/og" +
    (path.startsWith("/u/") || path.startsWith("/t/") ? path : "/site") +
    ".png?lang=" +
    lang;
  const tags = html.match(/<meta\b(?:[^">]|"[^"]*")*>/g) ?? [];
  const meta = (attr: "name" | "property", key: string) =>
    tags.find((tag) => tag.includes(attr + '="' + key + '"'))?.match(/ content="([^"]*)"/)?.[1];
  const title = meta("property", "og:title");
  const description = meta("name", "description");
  expect(title).toBeTruthy();
  expect(description).toBeTruthy();
  expect(meta("property", "og:type")).toBe(type);
  expect(meta("property", "og:locale")).toBe(contentLocale ?? (lang === "en" ? "en_US" : "ru_RU"));
  expect(meta("property", "og:description")).toBe(description);
  expect(meta("property", "og:site_name")).toBe((lang === "ru" ? ru : en).brand);
  expect(meta("property", "og:image")).toBe(image);
  expect(meta("property", "og:image:width")).toBe("1200");
  expect(meta("property", "og:image:height")).toBe("630");
  expect(meta("name", "twitter:card")).toBe("summary_large_image");
  expect(meta("name", "twitter:title")).toBe(title);
  expect(meta("name", "twitter:description")).toBe(description);
  expect(meta("name", "twitter:image")).toBe(image);
  const canonical = localized(lang === "ru" ? "/ru" : "");
  expect(meta("property", "og:url")).toBe(canonical);
  expect(html.match(/<link[^>]*rel="canonical"[^>]*>/)?.[0]).toContain('href="' + canonical + '"');
  expect(html.match(/<link[^>]*rel="canonical"[^>]*>/g)).toHaveLength(1);
  if (contentLocale) {
    for (const code of [lang, "x-default"])
      expect(html).toContain('hreflang="' + code + '" href="' + canonical + '"');
    expect(html).not.toContain('hreflang="' + (lang === "en" ? "ru" : "en") + '" href="');
    return;
  }
  for (const alternate of ["ru", "en", "x-default"]) {
    const tag = html.match(new RegExp('<link[^>]*hreflang="' + alternate + '"[^>]*>'))?.[0];
    expect(tag).toContain('href="' + localized(alternate === "ru" ? "/ru" : "") + '"');
  }
}

function expectIconLinks(html: string) {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/)?.[1] ?? "";
  const links = head.match(/<link\b[^>]*>/g) ?? [];
  for (const attributes of [
    ['rel="icon"', 'href="/favicon.ico"', 'sizes="any"'],
    ['rel="icon"', 'href="/brand/favicon.svg"', 'type="image/svg+xml"'],
    ['rel="apple-touch-icon"', 'href="/brand/apple-touch-icon.png"'],
    ['rel="manifest"', 'href="/site.webmanifest"'],
  ]) {
    const matching = links.filter((link) => attributes.every((attr) => link.includes(" " + attr)));
    expect(matching, attributes.join(" ")).toHaveLength(1);
  }
}

export function publicHttpTests(
  env: () => {
    db: Database;
    origin: string;
    sessionSecret: string;
    featured: { slug: string; handle: string };
  },
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (name: string) => Promise<string>,
) {
  const absentHandle = fixtureIdentity("absent-user");
  const absentSlug = fixtureIdentity("absent-track");

  function requestPage(path: string, cookie = "", accept = "text/html") {
    return fetch(env().origin + path, {
      redirect: "manual",
      headers: { accept, cookie },
    });
  }

  test.each(["text/html", "*/*"])(
    "unmatched pages return a localized 404 for Accept %s with or without a Session",
    async (accept) => {
      const session = await signIn("alice");
      for (const prefix of ["", "/ru"]) {
        const messages = prefix ? ru : en;
        const title = messages.common.notFound + " · " + messages.brand;
        const alias = await requestPage(prefix + "/@" + absentHandle, "", accept);
        expect(alias.status).toBe(301);
        expect(alias.headers.get("location")).toBe(prefix + "/u/" + absentHandle);
        for (const path of ["/u/" + absentHandle, "/does-not-exist", "/tracks/missing/extra"]) {
          for (const cookie of ["", session]) {
            const res = await requestPage(prefix + path, cookie, accept);
            expect(res.status, prefix + path).toBe(404);
            expect(res.headers.get("content-type")).toContain("text/html");
            const html = await res.text();
            expect(html).toContain(`<title>${title}</title>`);
            expect(html).toContain('<meta name="robots" content="noindex"');
            expectNoLanding(html);
          }
        }
      }
    },
  );

  async function curriculum(authorLogin = "publisher", readerLogin = "reader-member") {
    const { db, origin, sessionSecret } = env();
    const a = await signIn(authorLogin),
      b = await signIn(readerLogin);
    const identity = async (cookie: string) =>
      (await (await request("/api/me", cookie)).json()).user;
    const author = await identity(a),
      reader = await identity(b);
    onTestFinished(async () => {
      await db.$client.query("delete from users where id = any($1::uuid[])", [
        [author.id, reader.id],
      ]);
    });
    const owner = forUser(db, author.id, undefined, undefined, sessionSecret),
      recipient = forUser(db, reader.id);
    const authorHandle = fixtureIdentity("publisher");
    const readerHandle = fixtureIdentity("reader-member");
    await owner.updatePublicProfile({ handle: authorHandle });
    await recipient.updatePublicProfile({ handle: readerHandle });
    const track = await owner.createTrack({
      slug: fixtureIdentity("public-curriculum"),
      title: "Public curriculum",
      audience: "For SQL users learning to read XML.",
      language: "en",
      sources: { docs: ["https://example.org/docs"] },
    });
    const hidden = await owner.createTrack({
      title: "Hidden-track-sentinel",
      slug: fixtureIdentity("hidden"),
    });
    const topic = await owner.upsertTopic({
      slug: "public-topic",
      title: "Public topic",
      summary: "XML represents nested data as a tree.",
      objectives: [
        "Identify an XML element.",
        "Read an XML attribute.",
        "Extract a value from a node.",
      ],
    });
    const kept = await owner.upsertTopic({ slug: "reuse", title: "Source topic" });
    const unrelated = await owner.upsertTopic({
      slug: "unrelated",
      title: "Hidden-topic-sentinel",
    });
    await owner.attachTopics(track.id, [topic.slug, kept.slug]);
    await owner.attachTopics(hidden.id, [topic.slug, unrelated.slug]);
    await owner.addEdges([
      { from: topic.slug, to: kept.slug },
      { from: topic.slug, to: unrelated.slug },
    ]);
    const lesson = (await owner.createLesson({
      topicId: topic.id,
      title: "Урок по PostgreSQL & XML </script>",
      terms: [{ id: "xml", term: "XML", definition: "A markup language for structured data." }],
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [
            {
              prompt: "Pick one",
              options: [{ text: "First" }, { text: "Second" }],
              correctIndex: 1,
              explanation: "Hidden-explanation-sentinel",
              variants: [{ prompt: "Hidden-variant-sentinel" }],
            },
          ],
        },
      ],
    }))!;
    const sourceLesson = (await owner.createLesson({
      topicId: kept.id,
      title: "Source lesson",
      blocks: [{ type: "theory", id: "source", markdown: "The source explains one mechanism." }],
    }))!;
    const privateLesson = (await owner.createLesson({
      topicId: unrelated.id,
      title: "Hidden-lesson-sentinel",
    }))!;
    const path = `/${authorHandle}/${track.slug}`,
      api = "/api/public" + path,
      page = "/t/" + track.slug;
    const visibility = "/api/tracks/" + track.id + "/visibility";
    const enroll = (cookie: string, slug = track.slug) =>
      request("/api/tracks/enroll", cookie, "POST", { login: authorHandle, slug });
    return {
      db,
      origin,
      a,
      b,
      author,
      reader,
      owner,
      recipient,
      authorHandle,
      readerHandle,
      track,
      hidden,
      topic,
      kept,
      lesson,
      privateLesson,
      sourceLesson,
      path,
      api,
      page,
      visibility,
      enroll,
    };
  }
  async function codeLesson() {
    const { owner, track, topic, kept, lesson, privateLesson, a, b, api, enroll } =
      await curriculum();
    const runnable = { runnable: true, runtime: "node-26", expectedOutput: "private-mark\n" };
    const single = {
      type: "code",
      id: "one",
      title: "value.ts",
      language: "ts",
      code: "const n: number = 1",
      ...runnable,
    };
    const files = {
      "main.js": "const { Worker } = require('node:worker_threads');\nnew Worker('./worker.js')",
      "worker.js": "console.log('edited')",
    };
    const group = {
      type: "code",
      id: "workers",
      language: "js",
      ...runnable,
      prediction: "What does the worker print?",
      explanation: "The worker logs the original text.",
      entry: "main.js",
      files: [
        { path: "worker.js", code: "console.log('original')" },
        { path: "main.js", code: files["main.js"] },
      ],
    };
    await owner.updateLesson(lesson.id, {
      blocks: [group, single, { type: "code", id: "plain", language: "js", code: "1" }],
    });
    await owner.updateLesson(privateLesson.id, { blocks: [single] });
    await owner.updateTopic(topic.id, { language: "ru", title: "Рабочие потоки" });
    await owner.updateTopic(kept.id, { language: "ru", title: "Источники" });
    await owner.updateLesson(
      lesson.id,
      {
        title: "Потоки",
        blocks: [{ id: group.id, title: "Файлы", prediction: "Что выведет поток?" }],
      },
      "ru",
    );
    await owner.updateTrack(track.id, {
      availableLanguages: ["en", "ru"],
      translation: {
        language: "ru",
        title: "Потоки",
        description: "Пример работы с потоками.",
        audience: "Для разработчиков.",
      },
    });
    await owner.setTrackVisibility(track.id, "public", true);
    const fake = await fakeRunner();
    onTestFinished(() => fake.close());
    const app = await startBuiltServer({
      DATABASE_URL: process.env.DATABASE_URL_TEST,
      NUXT_APP_SECRET: env().sessionSecret,
      ...fake.env,
    });
    onTestFinished(() => app.close());
    return {
      owner,
      track,
      lesson,
      privateLesson,
      a,
      b,
      group,
      files,
      single,
      fake,
      app,
      api,
      enroll,
    };
  }
  test("Session, public and shared Lessons show the Prediction but omit Expected Output", async () => {
    const { api, lesson, a, b, enroll } = await codeLesson();
    expect((await enroll(b)).ok).toBe(true);
    for (const cookie of ["", a, b]) {
      for (const locale of ["en", "ru"]) {
        const response = await request(api + "/lessons/" + lesson.id + "?locale=" + locale, cookie);
        expect(response.status).toBe(200);
        const body = await response.json();
        expect(body.blocks[0].entry).toBe("main.js");
        expect(body.blocks[0].prediction).toBe(
          locale === "ru" ? "Что выведет поток?" : "What does the worker print?",
        );
        if (locale === "ru") expect(body.blocks[0].title).toBe("Файлы");
        expect(JSON.stringify(body)).not.toMatch(/expectedOutput|private-mark/);
      }
      if (cookie) {
        const body = await (await request("/api/lessons/" + lesson.id, cookie)).json();
        expect(body.lesson.blocks[0].prediction).toBe("What does the worker print?");
        expect(body.lesson.blocks[1].id).toBe("one");
        expect(JSON.stringify(body)).not.toMatch(/expectedOutput|private-mark/);
      }
    }
  });
  test("Session Run and Track Exercise Check use Python", async () => {
    const { lesson, a, b, fake, app, owner, track } = await codeLesson();
    const program = {
      type: "code",
      id: "double",
      language: "python",
      runtime: "python-3.15",
      runnable: true,
      code: "print(2)",
    };
    await owner.updateLesson(lesson.id, { blocks: [program] });
    const { id: _id, ...body } = pythonExercise;
    const exercise = (await owner.createTrackExercise(track.id, {
      body,
      unlockedBy: [lesson.id],
    }))!;
    await owner.markLessonRead(lesson.id);
    const post = (path: string, body: unknown, cookie = a) =>
      fetch(app.origin + path, {
        method: "POST",
        headers: { cookie, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
    const code = "/api/lessons/" + lesson.id + "/code/double/run";
    const check = "/api/exercises/" + exercise.id + "/check";
    const files = { "main.py": "print(int(input()) + 1)" };
    const submission = { stepId: "first", files };
    expect((await post(check, submission, b)).status).toBe(404);
    expect((await post(check, { ...submission, runtime: "node-26" })).status).toBe(400);
    expect((await post(code, { code: "pass", image: "python" })).status).toBe(400);
    fake.replies.push(
      { stdout: "4\n" },
      {
        stdout: [
          { file: "test_main.py", type: "test:pass", data: { name: "test_two" } },
          {
            file: "test_main.py",
            type: "test:summary",
            data: { tests: 1, passed: 1, failed: 0, success: true },
          },
        ]
          .map((event) => JSON.stringify(event))
          .join("\n"),
      },
    );
    expect(await (await post(code, { code: "print(4)" })).json()).toMatchObject({ stdout: "4\n" });
    expect(await (await post(check, submission)).json()).toMatchObject({
      serverVerified: true,
      assessmentMethod: "test_execution",
      runResults: { status: "pass", tests: [{ name: "Adds one", status: "pass" }] },
    });
    const python = { runtime: "python-3.15", version: "3.15.3", limits: RUN_LIMITS, stdin: "" };
    expect(fake.requests).toEqual([
      {
        ...python,
        command: "run",
        files: [{ path: "main.py", role: "entry", content: "print(4)" }],
      },
      {
        ...python,
        command: "test",
        files: [{ path: "main.py", content: files["main.py"] }, pythonExercise.steps[0]!.files[2]],
      },
    ]);
  }, 15000);

  test("Run enforces Lesson visibility and sends only the authored file set and server limits", async () => {
    const { owner, track, lesson, privateLesson, a, b, group, files, single, fake, app } =
      await codeLesson();
    const path = (blockId: string, id = lesson.id) => `/api/lessons/${id}/code/${blockId}/run`;
    const run = (cookie: string, body: unknown, route = path(group.id)) =>
      fetch(app.origin + route, {
        method: "POST",
        headers: { cookie, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
    const input = { track: track.slug, files };
    expect((await run("", input)).status).toBe(401);
    expect((await run(b, { code: "1" }, path(single.id, privateLesson.id))).status).toBe(404);
    expect((await run(b, { ...input, track: track.slug + "-other" })).status).toBe(404);
    expect((await run(b, { track: track.slug, code: "1" }, path("plain"))).status).toBe(400);
    for (const change of [
      { entry: "worker.js" },
      { stdin: "я".repeat(32769) },
      { runtime: "node-26" },
      { version: "latest" },
      { limits: { wallMs: 99999 } },
      { files: { "main.js": "1" } },
      { files: { ...files, "a.js": "1" } },
      { files: { "main.js": "1", "other.js": "2" } },
      { files: { ...files, "main.js": "x".repeat(12001) } },
    ])
      expect((await run(b, { ...input, ...change })).status).toBe(400);
    expect(fake.requests).toHaveLength(0);
    const off = await request(path(group.id), b, "POST", input);
    expect(off.status).toBe(503);
    expect(await off.json()).toMatchObject({ data: { code: "runner_unavailable" } });
    fake.result.exitCode = 2;
    fake.result.stderr = "diagnostic";
    const response = await run(b, input);
    expect(response.status).toBe(200);
    const { memory: _memory, ...visible } = fake.result;
    expect(await response.json()).toEqual(visible);
    expect(fake.requests).toEqual([
      {
        runtime: NODE_RUNTIME.id,
        version: NODE_RUNTIME.version,
        command: "run",
        stdin: "",
        files: [
          { path: "worker.js", content: files["worker.js"] },
          { path: "main.js", content: files["main.js"], role: "entry" },
        ],
        limits: RUN_LIMITS,
      },
    ]);
    expect((await owner.getLesson(lesson.id))!.blocks[0]).toEqual(group);
    expect((await run(a, { code: "" }, path(single.id))).status).toBe(200);
    expect(fake.requests[1]!.files).toEqual([{ path: "main.ts", content: "", role: "entry" }]);
    for (const [status, http, code, retryAfterSeconds] of [
      [400, 400, "runner_invalid"],
      [503, 503, "runner_busy", 2],
      [429, 429, "runner_rate_limited", 7],
      [502, 503, "runner_unavailable"],
    ] as const) {
      fake.status = status;
      const failure = await run(b, input);
      expect(failure.status).toBe(http);
      expect(failure.headers.get("Retry-After")).toBe(
        retryAfterSeconds ? String(retryAfterSeconds) : null,
      );
      expect((await failure.json()).data).toEqual({ code, retryAfterSeconds });
    }
  }, 30000);

  async function openCode(block: import("playwright").Locator, name = en.run.tryIt) {
    const page = block.page();
    await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
    await block.getByRole("button", { name, exact: true }).press("Enter");
    const drawer = page.locator(".s-modal--code[role=dialog]");
    await drawer.waitFor();
    return drawer;
  }

  test("Inspect keeps the Lesson in place and returns focus on close, Escape and backdrop", async () => {
    const { owner, lesson, track, app, group } = await codeLesson();
    await owner.updateLesson(lesson.id, {
      blocks: [
        group,
        {
          type: "code",
          id: "plain",
          language: "js",
          code: "const n = 1;",
          explanation: "Read the declaration.",
          notes: [{ line: 1, text: "The binding is constant." }],
        },
      ],
    });
    const browser = await chromium.launch({ executablePath: chromePath() });
    onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 480 } });
    page.setDefaultTimeout(5000);
    await page.goto(app.origin + "/t/" + track.slug + "/lessons/" + lesson.id);
    await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
    const workers = page.locator("#lesson-block-workers");
    expect(await workers.innerText()).toContain(group.prediction);
    expect(await workers.innerText()).toContain("new Worker");
    expect(await workers.getByRole("tab").count()).toBe(0);
    const plain = page.locator("#lesson-block-plain");
    expect(await plain.innerText()).toContain("Read the declaration.");
    expect(await plain.locator("pre").innerText()).toContain("const n = 1;");
    const trigger = plain.getByRole("button", { name: en.run.inspect, exact: true });
    expect(await trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(await trigger.getAttribute("aria-expanded")).toBeNull();
    await page.evaluate(() => document.fonts.ready);
    await trigger.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const y = await page.evaluate(() => scrollY);
    expect(y).toBeGreaterThan(0);
    const before = await plain.boundingBox();
    for (const dismiss of ["button", "Escape", "backdrop"]) {
      const drawer = await openCode(plain, en.run.inspect);
      await drawer.getByRole("heading", { name: en.block.code }).waitFor();
      await drawer.locator("pre span[style]").first().waitFor();
      expect(await drawer.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      expect(await drawer.innerText()).toContain("The binding is constant.");
      expect(await drawer.getByRole("button", { name: en.run.start }).count()).toBe(0);
      expect(await plain.locator(".s-program__preview").isVisible()).toBe(true);
      expect(await plain.boundingBox()).toEqual(before);
      if (dismiss === "button") await drawer.getByRole("button", { name: en.ui.close }).click();
      else if (dismiss === "Escape") await page.keyboard.press("Escape");
      else await page.locator(".s-modal__scrim").click({ position: { x: 10, y: 200 } });
      await drawer.waitFor({ state: "hidden" });
      await trigger.and(page.locator(":focus")).waitFor();
      expect(await page.evaluate(() => scrollY)).toBe(y);
      expect(await plain.boundingBox()).toEqual(before);
    }

    const drawer = await openCode(workers, en.run.inspect);
    await drawer.getByRole("heading", { name: en.block.code }).waitFor();
    expect((await drawer.boundingBox())!.width).toBe(656);
    await drawer.getByRole("tab", { name: "worker.js" }).click();
    expect(await drawer.locator("pre").innerText()).toContain("console.log('original')");
    expect(await workers.locator("pre").innerText()).toContain("new Worker");
  }, 30000);

  test("Prediction code keeps lines compact and reveals output and Code Notes without moving the next Block", async () => {
    const { owner, lesson, track, b, app, single, fake } = await codeLesson();
    const code = "if (true) {\n\tlog(1);\n\n  log(2);\n}\n\n";
    const lines = code.slice(0, -1).split("\n");
    await owner.updateLesson(lesson.id, {
      blocks: [
        {
          ...single,
          code,
          prediction: "What prints first?",
          notes: [{ from: 2, to: 4, text: "Two calls." }],
        },
        {
          type: "code",
          id: "plain",
          language: "ts",
          title: "a-long-filename-in-a-narrow-code-block.ts",
          code: code + "x".repeat(200),
        },
      ],
    });
    const browser = await chromium.launch({ executablePath: chromePath() });
    onTestFinished(() => browser.close());
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.setDefaultTimeout(5000);
    const [name, value] = b.split("=");
    await page.context().addCookies([{ name: name!, value: value!, url: app.origin }]);
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], { origin: app.origin });
    await page.goto(app.origin + "/ru/t/" + track.slug + "/lessons/" + lesson.id);
    const block = await openCode(page.locator("#lesson-block-one"), ru.run.tryIt);
    const pre = block.locator(".s-code__pre");
    await pre.locator("span[style]").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    expect(await pre.textContent()).toBe(code);
    expect(await block.locator(".s-code__notes").count()).toBe(0);
    expect(await block.locator(".s-program__status, .s-output").count()).toBe(0);
    expect(await block.getByRole("textbox").count()).toBe(1);
    const forecast = block.getByLabel(ru.run.forecast);
    const skip = block.getByRole("button", { name: ru.run.skip, exact: true });
    const run = block.getByRole("button", { name: ru.run.start, exact: true });
    await forecast.fill("   ");
    expect(await skip.isEnabled()).toBe(true);
    expect(await run.count()).toBe(0);
    await forecast.fill("1");
    expect(await skip.count()).toBe(0);
    expect(await run.isEnabled()).toBe(true);
    await block.getByRole("button", { name: ru.run.clear }).press("Enter");
    expect(await forecast.inputValue()).toBe("");
    expect(await forecast.evaluate((el) => el === document.activeElement)).toBe(true);
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect
        .poll(async () => {
          const box = (await block.boundingBox())!;
          return {
            width: box.width,
            centered: Math.abs(box.x * 2 + box.width - width) < 1,
            fits: box.y > 0 && box.y + box.height <= 845,
            aligned:
              width === 1440
                ? Math.abs(box.y * 2 + box.height - 844) < 1
                : Math.abs(box.y + box.height - 844) < 1,
          };
        })
        .toEqual({ width: Math.min(1152, width), centered: true, fits: true, aligned: true });
      if (width === 390) {
        // A phone keyboard can shrink and offset the visual viewport but leave 100dvh unchanged.
        await forecast.focus();
        await page.evaluate(() => {
          const view = window.visualViewport!;
          Object.defineProperties(view, {
            height: { value: 381, configurable: true },
            offsetTop: { value: 45, configurable: true },
          });
          view.dispatchEvent(new Event("resize"));
        });
        await expect
          .poll(async () => {
            const panel = (await block.boundingBox())!;
            const field = (await forecast.boundingBox())!;
            return (
              panel.y >= 45 &&
              panel.y + panel.height <= 427 &&
              field.y > panel.y &&
              field.y + field.height <= panel.y + panel.height + 1
            );
          })
          .toBe(true);
        await page.evaluate(() => {
          const view = window.visualViewport!;
          Reflect.deleteProperty(view, "height");
          Reflect.deleteProperty(view, "offsetTop");
          view.dispatchEvent(new Event("resize"));
        });
      }
      const rows = await pre.locator("code > span").evaluateAll((nodes) =>
        nodes.map((node) => {
          const style = getComputedStyle(node);
          const number = getComputedStyle(node, "::before");
          const rect = node.getBoundingClientRect();
          return {
            line: number.content,
            text: node.textContent,
            top: rect.top,
            height: rect.height,
            pitch: parseFloat(style.lineHeight),
            gutter: parseFloat(number.lineHeight),
            font: parseFloat(style.fontSize),
          };
        }),
      );
      const copy = page.locator("#lesson-block-plain .s-code__copy");
      expect(await copy.evaluate((el) => el.clientHeight)).toBeLessThanOrEqual(44);
      expect(rows).toHaveLength(lines.length);
      for (const [i, row] of rows.entries()) {
        expect(row.line).toBe('"' + (i + 1) + '"');
        expect(row.text).toBe(lines[i] + "\n");
        expect(row.pitch).toBeLessThanOrEqual(2 * row.font);
        expect(row.height).toBeCloseTo(row.pitch, 1);
        expect(row.gutter).toBe(row.pitch);
        expect(row.top - rows[0]!.top).toBeCloseTo(i * row.pitch, 1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
    const plain = page.locator("#lesson-block-plain pre");
    const scroll = await plain.evaluate((el) => {
      el.scrollLeft = 80;
      return el.scrollLeft;
    });
    expect(scroll).toBe(80);
    await block.getByRole("button", { name: ru.ui.copy, exact: true }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
    await page.setViewportSize({ width: 390, height: 480 });
    const body = block.locator(".s-modal__body");
    const pageY = await page.evaluate(() => scrollY);
    const next = page.locator("#lesson-block-plain");
    const before = await next.boundingBox();
    fake.result.stdout = "Result\n".repeat(200);
    await skip.press("Enter");
    await block.getByText(ru.run.finished, { exact: true }).waitFor();
    await block.locator(".s-program__status:focus").waitFor();
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const output = block.locator(".s-output pre");
    expect(await output.evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(480);
    await output.hover();
    // Revealing the result scrolls the dialog. Check the wheel target before sending one gesture.
    await page.waitForFunction(
      (el) => el.matches(":hover") && el.scrollHeight > el.clientHeight,
      await output.elementHandle(),
    );
    const bodyTop = await body.evaluate((el) => el.scrollTop);
    expect(await output.evaluate((el) => el.scrollTop)).toBe(0);
    const movement = await output.evaluateHandle((el) => {
      const events = { wheel: false, scrollEnd: false };
      el.addEventListener(
        "wheel",
        (event) => {
          events.wheel = event instanceof WheelEvent && event.isTrusted && event.deltaY > 0;
        },
        { once: true, passive: true },
      );
      el.addEventListener("scrollend", () => (events.scrollEnd = true), { once: true });
      return events;
    });
    await page.mouse.wheel(0, 150);
    await expect.poll(() => movement.jsonValue()).toEqual({ wheel: true, scrollEnd: true });
    expect(await output.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await body.evaluate((el) => el.scrollTop)).toBe(bodyTop);
    expect(await page.evaluate(() => scrollY)).toBe(pageY);
    expect((await next.boundingBox())!.y).toBe(before!.y);
    const close = block.getByRole("button", { name: ru.ui.close });
    const closeBox = (await close.boundingBox())!;
    expect(closeBox.y).toBeGreaterThan(0);
    expect(closeBox.y + closeBox.height).toBeLessThan(480);
    const toggle = block.getByRole("button", { name: ru.run.walkthrough, exact: true });
    expect(await block.locator(".s-code__notes").count()).toBe(0);
    await toggle.press("Enter");
    await block.locator(".s-code__notes button:focus").waitFor();
    await toggle.click();
    expect(await block.locator(".s-code__notes").count()).toBe(0);
    expect((await next.boundingBox())!.y).toBe(before!.y);
    await toggle.click();
    expect((await next.boundingBox())!.y).toBe(before!.y);
    const marker = pre.getByRole("button");
    await marker.focus();
    expect(await marker.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(
      44,
    );
    expect(await pre.locator(".is-active .s-code__source").allTextContents()).toEqual([
      "\tlog(1);\n",
      "\n",
      "  log(2);\n",
    ]);
    expect(fake.requests[0]?.files[0]?.content).toBe(code);
    await page.keyboard.press("Escape");
    await page.locator("#lesson-block-one button:focus").waitFor();
    expect(await page.evaluate(() => scrollY)).toBe(pageY);
    expect((await next.boundingBox())!.y).toBe(before!.y);
    const reopened = await openCode(page.locator("#lesson-block-one"), ru.run.tryIt);
    expect(await reopened.locator(".s-output pre").textContent()).toBe(fake.result.stdout);
    await page.keyboard.press("Escape");
    const inspect = await openCode(next, ru.run.inspect);
    const source = inspect.locator(".s-code__pre");
    await source.locator("span[style]").first().waitFor();
    expect(
      await source.evaluate((el) => {
        el.scrollLeft = 80;
        return el.scrollLeft;
      }),
    ).toBe(80);
    expect(
      await inspect.evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }, 30000);

  test("run-only runs the authored group without inputs, editing or a conflicting Prediction", async () => {
    const { owner, lesson, group, track, b, app, fake } = await codeLesson();
    await owner.updateLesson(lesson.id, {
      blocks: [{ ...group, mode: "run-only" }],
    });
    const browser = await chromium.launch({ executablePath: chromePath() });
    onTestFinished(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const [name, value] = b.split("=");
    await page.context().addCookies([{ name: name!, value: value!, url: app.origin }]);
    await page.goto(app.origin + "/t/" + track.slug + "/lessons/" + lesson.id);
    expect(await page.getByText(group.prediction).count()).toBe(0);
    const block = await openCode(page.locator("#lesson-block-workers"));
    expect(await block.getByRole("textbox").count()).toBe(0);
    expect(await block.getByRole("button", { name: /Edit copy|Reset|Skip/ }).count()).toBe(0);
    await block.getByRole("button", { name: en.run.start, exact: true }).click();
    await block.getByText("Worker ready").waitFor();
    expect(fake.requests[0]?.stdin).toBe("");
    expect(fake.requests[0]?.files.map((file) => file.content)).toEqual(
      group.files.map((file) => file.code),
    );
  }, 30000);

  test("Code Block experiments keep the Lesson readable and reveal comparisons only on request", async () => {
    const { owner, lesson, track, b, app, fake } = await codeLesson();
    const program = { type: "code", language: "js", runtime: "node-26", runnable: true };
    const read = {
      ...program,
      id: "read",
      mode: "edit-code",
      entry: "main.mjs",
      files: [
        {
          path: "main.mjs",
          code: 'import * as fs from "node:fs";\nconst text = fs.readFile("note.txt", "utf8", (_, s) => console.log(s));\nconsole.log(text ?? "pending");',
          notes: [{ line: 2, text: "The callback receives the text." }],
        },
        { path: "note.txt", code: "ready" },
      ],
      explanation: "Compare two ways to read a file.",
      experiment: {
        instructions: 'Replace the **call** on line 2 with `fs.readFileSync("note.txt", "utf8")`.',
        interpretation:
          "The synchronous call returns the text directly. <img src=x> " +
          "The next line can use the value. ".repeat(26),
      },
    };
    const timer = {
      ...program,
      id: "pause",
      code: "const pause = 60;\nconst start = performance.now();\nsetTimeout(() => console.log(Math.round(performance.now() - start)), 10);\nwhile (performance.now() - start < pause) {}",
      explanation: "Compare timer delays.",
      experiment: {
        instructions: "Run once, set `pause` to 0 and compare elapsed times.",
        interpretation: "A shorter pause may let the callback start earlier.",
      },
    };
    const next = { id: "next", type: "theory", markdown: "A timer sets a minimum delay." };
    // Seed only the disposable fixture. Both HTTP servers retain the reader release defaults.
    vi.stubEnv("TEST_CODE_EXPERIMENT_WRITES", "1");
    try {
      await owner.updateLesson(lesson.id, { blocks: [read, timer, next] });
    } finally {
      vi.unstubAllEnvs();
    }
    const browser = await chromium.launch({ executablePath: chromePath() });
    onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 360, height: 720 }, hasTouch: true });
    page.setDefaultTimeout(5000);
    const url = app.origin + "/t/" + track.slug + "/lessons/" + lesson.id;
    await page.goto(url);
    const file = page.locator("#lesson-block-read");
    const pause = page.locator("#lesson-block-pause");
    expect(await file.innerText()).toContain(read.explanation);
    expect(await pause.innerText()).toContain(timer.explanation);
    expect(await page.locator("#lesson-block-next").innerText()).toContain(next.markdown);
    expect((await page.locator(".s-program").allTextContents()).join(" ")).not.toMatch(
      /Replace the|synchronous call|Run once|shorter pause/,
    );
    const panel = await openCode(file, en.run.inspect);
    const toggle = panel.getByRole("button", { name: en.run.interpretation });
    expect(await toggle.getAttribute("aria-expanded")).toBe("false");
    expect(await panel.locator(".s-prose strong").innerText()).toBe("call");
    expect(await panel.getByText(/synchronous call/).count()).toBe(0);
    expect(await panel.locator(".s-program__run").count()).toBe(0);
    await toggle.tap();
    expect(await toggle.getAttribute("aria-expanded")).toBe("true");
    expect(await panel.evaluate((el) => el.scrollTop)).toBe(0);
    expect(await panel.locator(".s-modal__body").evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await panel.getByText(/synchronous call/).innerText()).toContain("<img src=x>");
    expect(await panel.locator("img").count()).toBe(0);
    await page.keyboard.press("Escape");
    await file.getByRole("button", { name: en.run.inspect }).and(page.locator(":focus")).waitFor();
    expect(fake.requests).toHaveLength(0);

    const [name, value] = b.split("=");
    await page.context().addCookies([{ name: name!, value: value!, url: app.origin }]);
    await page.goto(url);
    await openCode(pause);
    expect(await panel.locator(".s-prose code").innerText()).toBe("pause");
    const editor = panel.locator(".cm-content");
    await editor.click();
    await page.keyboard.press("Control+a");
    const edited = timer.code.replace("60", "0");
    await page.keyboard.insertText(edited);
    fake.result.stdout = "12\n";
    await panel.locator(".s-program__run").tap();
    await panel.locator(".s-output pre").waitFor();
    expect(await panel.locator(".s-output pre").textContent()).toBe("12\n");
    expect(fake.requests[0]!.files[0]!.content).toBe(edited);
    expect(JSON.stringify(fake.requests[0])).not.toContain("shorter pause");
    expect(await toggle.getAttribute("aria-expanded")).toBe("false");
    expect(await panel.getByText(timer.experiment.interpretation).count()).toBe(0);
    await toggle.press("Space");
    await panel.getByText(timer.experiment.interpretation).waitFor();
    await page.keyboard.press("Escape");
    await openCode(file);
    expect(await toggle.getAttribute("aria-expanded")).toBe("false");
    await page.keyboard.press("Escape");
    await openCode(pause);
    expect(await toggle.getAttribute("aria-expanded")).toBe("true");
    expect(await editor.locator(".cm-line").first().innerText()).toBe("const pause = 0;");
    await toggle.press("Enter");
    expect(await toggle.getAttribute("aria-expanded")).toBe("false");
    expect(fake.requests).toHaveLength(1);
  }, 30000);

  test("Code Notes connect the authored lines and the selected file by keyboard, pointer and touch", async () => {
    const { owner, lesson, group, track, b, app } = await codeLesson();
    const [worker, main] = group.files;
    const annotated = {
      ...group,
      explanation: "Watch the worker.",
      files: [
        { ...worker, notes: [{ line: 1, text: "The worker prints." }] },
        {
          ...main,
          notes: [
            { from: 1, to: 2, text: "Start a **worker**. <img src=x>" },
            { line: 2, text: "The path selects the script." },
          ],
        },
      ],
    };
    await owner.updateLesson(lesson.id, {
      blocks: [
        { ...annotated, mode: "predict-output" },
        { ...annotated, id: "edit", mode: "edit-code" },
      ],
    });
    const browser = await chromium.launch({ executablePath: chromePath() });
    onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    page.setDefaultTimeout(5000);
    const [name, value] = b.split("=");
    await page.context().addCookies([{ name: name!, value: value!, url: app.origin }]);
    await page.goto(app.origin + "/t/" + track.slug + "/lessons/" + lesson.id);
    const block = await openCode(page.locator("#lesson-block-workers"));
    const notes = block.getByRole("listitem");
    const lines = block.locator("pre code > span");
    const marker = lines.first().getByRole("button");
    const range = notes.first().getByRole("button");
    const skip = block.getByRole("button", { name: en.run.skip });
    await skip.waitFor();
    expect(await notes.count()).toBe(0);
    await skip.tap();
    await range.waitFor();
    expect(await block.getByText(en.run.forecast).count()).toBe(0);
    expect(await block.getByRole("button", { name: en.run.repeat, exact: true }).isEnabled()).toBe(
      true,
    );
    expect(await range.innerText()).toContain("Lines 1 to 2");
    expect(await marker.innerText()).toBe("1");
    expect(await range.innerText()).toContain("1");
    expect(await marker.getAttribute("aria-describedby")).toBe(
      await notes.first().getAttribute("id"),
    );
    expect(await notes.locator("strong").innerText()).toBe("worker");
    expect(await notes.locator("img").count()).toBe(0);
    await range.focus();
    expect(
      await lines.evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-describedby"))),
    ).toEqual([
      await notes.first().getAttribute("id"),
      [await notes.first().getAttribute("id"), await notes.last().getAttribute("id")].join(" "),
    ]);
    const active = () => block.locator("pre code > span.is-active").count();
    expect(await active()).toBe(2);
    await notes.last().tap();
    expect(await active()).toBe(1);
    await marker.hover();
    expect(await range.getAttribute("aria-pressed")).toBe("true");
    await marker.tap();
    expect(await active()).toBe(2);
    expect(await block.getByRole("button", { name: "Edit copy" }).count()).toBe(0);
    await page.keyboard.press("Escape");
    const editable = await openCode(page.locator("#lesson-block-edit"));
    expect(await editable.getByText(group.prediction).count()).toBe(0);
    expect(await editable.getByLabel(en.run.forecast).count()).toBe(0);
    await editable.getByRole("button", { name: "Edit copy" }).tap();
    const editor = editable.locator(".cm-content");
    await editor.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.insertText("changed()");
    expect(await editable.locator("pre code > span").last().innerText()).toContain("new Worker");
    expect(await editor.textContent()).toBe("changed()");
    await editable.getByRole("tab", { name: "worker.js" }).tap();
    const workerNotes = editable.getByRole("listitem");
    expect(await workerNotes.count()).toBe(1);
    expect(await workerNotes.innerText()).toContain("The worker prints.");
  }, 30000);

  test.runIf(!!chromePath())(
    "the Lesson editor understands a TypeScript group without a run",
    async () => {
      const { owner, lesson, track, b, app, fake, single } = await codeLesson();
      await owner.updateLesson(lesson.id, {
        blocks: [
          {
            type: "code",
            id: "math",
            language: "ts",
            runtime: "node-26",
            runnable: true,
            entry: "main.ts",
            files: [
              {
                path: "main.ts",
                code: "import { twice } from './math.ts'\nconst total = twice(21)\nconsole.log(total.toFixed())",
              },
              {
                path: "math.ts",
                code: "/** Double the input. */\nexport function twice(n: number) { return n * 2 }",
              },
            ],
          },
          single,
        ],
      });
      const browser = await chromium.launch({ executablePath: chromePath() });
      onTestFinished(() => browser.close());
      const page = await browser.newPage();
      page.setDefaultTimeout(10000);
      const requests: string[] = [];
      page.on("request", (request) => {
        if (/\/(language\.worker|typescript|editor-types)-/.test(request.url()))
          requests.push(request.url());
      });
      const url = app.origin + "/t/" + track.slug + "/lessons/" + lesson.id;
      await page.goto(url);
      await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
      expect(await page.locator(".cm-editor").count()).toBe(0);
      expect(page.workers()).toHaveLength(0);
      expect(requests).toEqual([]);
      const [name, value] = b.split("=");
      await page.context().addCookies([{ name: name!, value: value!, url: app.origin }]);
      await page.goto(url);
      await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
      const block = await openCode(page.locator("#lesson-block-math"));
      const editor = block.locator(".cm-content:visible");
      await editor.waitFor();
      await editor.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForTimeout(600);
      expect(await editor.isVisible()).toBe(true);
      expect(requests).toEqual([]);
      expect(page.workers()).toHaveLength(0);
      const line = editor.locator(".cm-line").nth(1);
      const total = await pointAtWord(line, "total");
      await page.mouse.move(total.x, total.y);
      await page.locator(".cm-tooltip").filter({ hasText: "total: number" }).waitFor();
      expect(page.workers()).toHaveLength(1);
      expect(requests).toContain(page.workers()[0]!.url());
      expect(requests).toContainEqual(expect.stringContaining("/typescript-"));
      expect(requests).toContainEqual(expect.stringContaining("/editor-types-"));
      const call = await pointAtWord(line, "twice");
      await page.mouse.move(call.x, call.y);
      const hover = page.locator(".cm-tooltip").filter({ hasText: "Double the input." });
      await hover.getByRole("button", { name: "Go to definition" }).click();
      const math = block.getByRole("tab", { name: "math.ts" });
      expect(await math.getAttribute("aria-selected")).toBe("true");
      const target = block.getByRole("textbox", { name: "math.ts" });
      await target.waitFor();
      const prefix = await target.evaluate((el) => {
        const selection = document.getSelection()!;
        const range = document.createRange();
        range.selectNodeContents(el.querySelectorAll(".cm-line")[1]!);
        range.setEnd(selection.focusNode!, selection.focusOffset);
        return range.toString();
      });
      expect(prefix).toBe("export function ");
      await page.keyboard.press("Control+End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("twice(1).toF");
      await page.getByRole("option").filter({ hasText: "toFixed" }).waitFor();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Shift+Home");
      await page.keyboard.insertText("const bad: string = twice(1)");
      await target.locator(".cm-lintRange-error").waitFor();
      await block.locator(".cm-lint-marker-error").waitFor();
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText("export function twice(n: number) { return String(n * 2) }");
      await block.getByRole("tab", { name: /main.ts/ }).click();
      await editor.focus();
      await editor.locator(".cm-lintRange-error").filter({ hasText: "toFixed" }).waitFor();
      await page.keyboard.press("Control+End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("tot");
      const local = page.getByRole("option", { name: "total", exact: true });
      await local.first().waitFor();
      expect(await local.count()).toBe(1);
      await page.keyboard.press("Escape");
      const position = await pointAtWord(line, "twice");
      await page.mouse.click(position.x, position.y);
      await page.keyboard.press("F12");
      await target.waitFor();
      expect(await target.innerText()).toContain("return String");
      expect(page.workers()).toHaveLength(1);
      expect(fake.requests).toHaveLength(0);
    },
    30000,
  );

  test("Run in the Lesson reader keeps tab edits in memory and shows output only for a Session", async () => {
    const fixture = await codeLesson();
    const { track, lesson, b, group, files, fake, app } = fixture;
    await fixture.owner.updateLesson(lesson.id, {
      blocks: [
        group,
        fixture.single,
        { ...group, id: "edit", mode: "edit-code", prediction: undefined },
      ],
    });
    const browser = await chromium.launch({ executablePath: chromePath() });
    onTestFinished(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(5000);
    const cover = "/t/" + track.slug;
    const path = cover + "/lessons/" + lesson.id;
    const workers = page.locator("#lesson-block-workers");
    const single = page.locator("#lesson-block-one");
    const editable = page.locator("#lesson-block-edit");
    await page.goto(app.origin + cover);
    await workers.locator(".s-code__pre").waitFor();
    expect(await workers.locator(".s-program__status").count()).toBe(0);
    await page.goto(app.origin + path);
    const drawer = await openCode(workers, en.run.inspect);
    const button = (name: string) => drawer.getByRole("button", { name, exact: true });
    const editor = drawer.locator(".cm-content:visible");
    const main = drawer.getByRole("tab", { name: /main.js.*entry/i });
    const worker = drawer.getByRole("tab", { name: "worker.js" });
    const lead = drawer.getByText("The worker logs the original text.");
    const answer = drawer.getByRole("textbox", { name: en.run.forecast });
    await drawer.getByRole("link", { name: "Sign in to run this code" }).waitFor();
    expect(await lead.isVisible()).toBe(true);
    expect(await answer.count()).toBe(0);
    expect(await drawer.innerText()).toContain(files["main.js"]);
    expect(await button("Run").count()).toBe(0);
    expect(await single.locator(".s-code__title").innerText()).toBe("value.ts");
    expect(await single.locator(".s-code__pre").innerText()).toContain("const n: number");
    const [name, value] = b.split("=");
    await page.context().addCookies([{ name: name!, value: value!, url: app.origin }]);
    await page.goto(env().origin + path);
    await openCode(workers, en.run.inspect);
    await drawer.getByText(en.run.unavailable).waitFor();
    expect(await lead.isVisible()).toBe(true);
    expect(await answer.count()).toBe(0);
    expect(await drawer.locator(".s-code__pre").innerText()).toContain(files["main.js"]);
    expect(await button("Run").count()).toBe(0);
    expect(await page.locator(".s-editor").count()).toBe(0);
    expect(fake.requests).toHaveLength(0);
    await page.goto(app.origin + path);
    await openCode(single);
    await editor.waitFor();
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"], { origin: app.origin });
    async function edit(text: string) {
      await editor.click();
      await page.keyboard.press("Control+a");
      await page.keyboard.press("Backspace");
      await page.keyboard.insertText(text);
    }
    expect(await drawer.locator(".s-code__title").innerText()).toBe("value.ts");
    expect(await drawer.locator(".s-code__lang").innerText()).toBe("ts");
    await edit("const n = 2");
    await page.keyboard.press("Escape");
    await single.locator("button:focus").waitFor();
    await openCode(single);
    await editor.waitFor();
    expect(await editor.innerText()).toBe("const n = 2");
    await drawer.getByRole("button", { name: "Copy" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("const n = 2");
    await drawer.getByRole("button", { name: "Reset" }).click();
    expect(await drawer.locator(".cm-content").innerText()).toContain("const n: number");
    await button(en.ui.close).click();
    await openCode(workers);
    expect(await drawer.locator(".cm-content").count()).toBe(0);
    expect(await lead.count()).toBe(0);
    expect(await button("Run").count()).toBe(0);
    expect(await button(en.run.skip).isEnabled()).toBe(true);
    expect(await drawer.getByRole("textbox").count()).toBe(1);
    await answer.fill("first\nsecond");
    await button(en.run.stdin).click();
    await drawer.getByRole("textbox", { name: en.run.stdin }).and(page.locator(":focus")).waitFor();
    await drawer.getByLabel(en.run.stdin).fill("21");
    await button(en.run.hideInput).click();
    expect(await drawer.getByRole("textbox").count()).toBe(1);
    await button(en.run.hasInput).click();
    await page.keyboard.press("Escape");
    await openCode(workers);
    expect(await answer.inputValue()).toBe("first\nsecond");
    expect(await drawer.getByLabel(en.run.stdin).inputValue()).toBe("21");
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      "**/code/workers/run",
      async (route) => {
        const response = await route.fetch();
        await pending;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    await button("Run").click();
    await button(en.run.running).waitFor();
    await page.keyboard.press("Escape");
    await openCode(workers);
    expect(await button(en.run.running).getAttribute("aria-busy")).toBe("true");
    release();
    await drawer.getByText("Worker ready").waitFor();
    expect(await drawer.innerText()).toContain("41 ms");
    expect(fake.requests[0]?.stdin).toBe("21");
    expect(fake.requests[0]?.files.map((file) => file.content)).toEqual(
      group.files.map((file) => file.code),
    );
    expect(await lead.isVisible()).toBe(true);
    const prediction = drawer.locator(".s-program__prediction pre");
    expect(await prediction.textContent()).toBe("first\nsecond");
    await button(en.ui.close).press("Space");
    expect(await workers.locator("pre").innerText()).toContain(files["main.js"]);
    await openCode(workers);
    expect(await lead.isVisible()).toBe(true);
    expect(await answer.count()).toBe(0);
    expect(await drawer.getByLabel(en.run.stdin).inputValue()).toBe("21");
    expect(await drawer.innerText()).toContain("Worker ready");
    expect(await prediction.textContent()).toBe("first\nsecond");
    fake.result.stdout = "New output\n";
    await button(en.run.repeat).click();
    await drawer.getByText("New output").waitFor();
    expect(await prediction.textContent()).toBe("first\nsecond");

    await button(en.ui.close).click();
    await openCode(editable);
    await edit("first()");
    await button(en.run.stdin).click();
    await drawer.getByLabel(en.run.stdin).fill("сыр\n123\n");
    await worker.click();
    await edit("second()");
    await main.click();
    await editor.getByText("first", { exact: true }).waitFor();
    expect(await drawer.locator(".s-code__lang").innerText()).toBe("js");
    await button("Copy").click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("first()");
    await button("Run").click();
    await drawer.getByText("New output").waitFor();
    expect(fake.requests.at(-1)?.stdin).toBe("сыр\n123\n");
    expect(fake.requests.at(-1)?.files.map((file) => file.content)).toEqual([
      "second()",
      "first()",
    ]);
    await button(en.ui.close).press("Space");
    expect(await editable.locator("pre").innerText()).toContain(files["main.js"]);
    await openCode(editable);
    await editor.waitFor();
    expect(await editor.innerText()).toBe("first()");
    expect(await drawer.getByLabel(en.run.stdin).inputValue()).toBe("сыр\n123\n");
    expect(await drawer.innerText()).toContain("New output");
    await button("Reset").click();
    expect(await editor.innerText()).toContain(files["main.js"]);
    await worker.click();
    await editor.waitFor();
    expect(await editor.innerText()).toBe("second()");
    await button("Reset all").click();
    await editor.waitFor();
    expect(await editor.innerText()).toContain("original");
    await edit("local()");
    fake.result.stdout = "Local output\n";
    await button("Run").click();
    await drawer.getByText("Local output").waitFor();
    expect(fake.requests.at(-1)?.files[0]?.content).toBe("local()");
    await page.reload();
    await openCode(workers);
    expect(await answer.inputValue()).toBe("");
    await page.keyboard.press("Escape");
    await openCode(editable);
    await editor.waitFor();
    await worker.click();
    await editor.waitFor();
    expect(await editor.innerText()).toContain("original");

    await page.goto(app.origin + "/ru" + path);
    await openCode(workers, ru.run.tryIt);
    await drawer.getByText("Файлы", { exact: true }).waitFor();
    expect(await drawer.locator(".s-code__pre").innerText()).toContain(files["main.js"]);
    fake.result.status = "output_limit";
    fake.result.stdoutTruncated = true;
    fake.result.exitCode = null;
    expect(await drawer.getByText("Что выведет поток?").isVisible()).toBe(true);
    expect(await button(ru.run.start).count()).toBe(0);
    await button(ru.run.skip).click();
    await drawer.getByText(ru.run.outputLimit).waitFor();
    expect(await drawer.getByText(ru.run.forecast).count()).toBe(0);
    expect(await button(ru.run.repeat).isEnabled()).toBe(true);
    expect(await drawer.innerText()).toContain(ru.run.truncated);

    await page.keyboard.press("Escape");
    await openCode(single, ru.run.tryIt);
    const start = drawer.getByRole("button", { name: ru.run.start });
    Object.assign(fake.result, {
      status: "ok",
      exitCode: 2,
      stdoutTruncated: false,
      stderr: "<b>diagnostic</b>",
    });
    await start.click();
    await drawer.getByText("<b>diagnostic</b>", { exact: true }).waitFor();
    expect(await drawer.innerText()).toContain("Код выхода 2");
    expect(await drawer.innerText()).toContain(ru.run.finished);
    for (const [status, label] of [
      ["timeout", ru.run.timeout],
      ["memory_limit", ru.run.memory],
      ["error", ru.run.error],
    ] as const) {
      fake.result.status = status;
      fake.result.exitCode = null;
      await start.click();
      await drawer.getByText(label, { exact: true }).waitFor();
    }
    fake.status = 503;
    await start.click();
    await drawer.getByText(ru.run.busy).waitFor();
  }, 30000);

  test("independent curriculum fixtures can publish the same Track title and resolve their own Lessons", async () => {
    const first = await curriculum();
    const second = await curriculum("mira", "lev");
    for (const fixture of [first, second]) {
      await fixture.owner.setTrackVisibility(fixture.track.id, "public", true);
    }
    for (const { api, authorHandle, lesson } of [first, second]) {
      const response = await request(api + "/lessons/" + lesson.id);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id: lesson.id, login: authorHandle });
    }
  });
  test("the signed Lesson API shares the requested public Track by ID or slug", async () => {
    const { owner, track, topic, kept, lesson, a, b, enroll } = await curriculum();
    const second = await owner.createTrack({
      title: "Another public membership",
      language: "en",
      slug: fixtureIdentity("share-membership"),
    });
    await owner.attachTopics(second.id, [topic.slug]);
    for (const { id } of [track, second]) {
      await owner.updateTrack(id, {
        availableLanguages: ["en", "ru"],
        translation: { language: "ru", title: "Трек", description: "Описание трека" },
      });
      await owner.setTrackVisibility(id, "public", true);
    }
    await owner.updateTopic(topic.id, { language: "ru", title: "Тема" });
    await owner.updateTopic(kept.id, { language: "ru", title: "Другая тема" });
    await owner.updateLesson(lesson.id, { title: "Урок" }, "ru");
    const path = "/api/lessons/" + lesson.id;
    function shared(cookie: string, member: string, locale: "ru" | "en") {
      return fetch(env().origin + path, {
        headers: { cookie, "x-startodel-track": member, "x-startodel-locale": locale },
      });
    }
    expect((await shared(b, track.id, "en")).status).toBe(404);
    expect((await enroll(b)).status).toBe(201);
    expect((await enroll(b, second.slug)).status).toBe(201);
    for (const cookie of [a, b]) {
      for (const { id, slug } of [track, second]) {
        for (const member of [id, slug]) {
          for (const locale of ["ru", "en"] as const) {
            const response = await shared(cookie, member, locale);
            expect(response.status).toBe(200);
            expect((await response.json()).publicLink).toEqual({
              to: (locale === "ru" ? "/ru" : "") + "/t/" + slug + "/lessons/" + lesson.id,
              locale,
              title: locale === "ru" ? "Урок" : lesson.title,
            });
          }
        }
      }
    }
  });
  test("the Lesson viewer resolves access to the published member Lesson for each Session", async () => {
    const { owner, track, lesson, privateLesson, a, b, enroll } = await curriculum();
    const viewer = (cookie: string, slug = track.slug, id = lesson.id) =>
      request(`/api/tracks/${slug}/lessons/${id}/viewer`, cookie);
    expect((await viewer("")).status).toBe(401);
    expect((await viewer(a)).status).toBe(404);
    await owner.setTrackVisibility(track.id, "public", true);
    expect((await viewer(b, absentSlug)).status).toBe(404);
    expect((await viewer(a, track.slug, privateLesson.id)).status).toBe(404);
    expect((await viewer(b, track.slug, "invalid")).status).toBe(404);
    expect(await (await viewer(a)).json()).toEqual({
      role: "owner",
      lessonId: lesson.id,
      trackSlug: track.slug,
    });
    const other = await signIn("lesson-viewer");
    const first = await (await enroll(b)).json();
    expect(await (await viewer(other)).json()).toEqual({
      role: "guest",
      lessonId: null,
      trackSlug: null,
    });
    const second = await (await enroll(other)).json();
    expect(second.lessonId).toBe(first.lessonId);
    for (const [cookie, copy] of [
      [b, first],
      [other, second],
    ] as const) {
      const response = await viewer(cookie);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await response.json()).toEqual({
        role: "learner",
        lessonId: copy.lessonId,
        trackSlug: copy.slug,
      });
    }
  });
  test("cabinet links to published content redirect guests and non-owners to its visible language", async () => {
    const { track, topic, lesson, owner, page, a, b } = await curriculum();
    await owner.setTrackVisibility(track.id, "public", true);
    for (const prefix of ["", "/ru"]) {
      for (const [cabinet, canonical] of [
        ["/tracks/" + track.slug, page],
        ["/tracks/" + track.slug + "/exercises", page],
        ["/lessons/" + lesson.id, page + "/lessons/" + lesson.id],
      ]) {
        for (const cookie of ["", b]) {
          const response = await requestPage(
            prefix + cabinet + "?track=private&topic=private",
            cookie,
          );
          expect(response.status).toBe(302);
          expect(response.headers.get("location")).toBe(canonical);
          expect(response.headers.get("cache-control")).toBe("private, no-store");
        }
        expect((await requestPage(prefix + cabinet, a)).status).toBe(200);
      }
    }
    const second = await owner.createTrack({
      title: "Another public membership",
      slug: fixtureIdentity("membership"),
    });
    await owner.attachTopics(second.id, [topic.slug]);
    await owner.setTrackVisibility(second.id, "public", true);
    for (const member of [second.slug, second.id]) {
      const cabinet = "/lessons/" + lesson.id + "?track=" + member;
      const response = await requestPage(cabinet);
      expect(response.headers.get("location")).toBe("/t/" + second.slug + "/lessons/" + lesson.id);
    }
    expect((await requestPage("/lessons/" + lesson.id.toUpperCase(), a)).status).toBe(200);
  });
  test.runIf(!!chromePath())(
    "the Topic card shows its outcomes and discloses the current Mastery requirement",
    async () => {
      const { owner, topic, origin, a } = await curriculum();
      await owner.updateProfile({ onboardedAt: new Date() });
      await owner.setMastery(topic.id, 2);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = a.split("=");
        await page.context().addCookies([{ url: origin, name, value }]);
        await page.goto(origin + "/topics/" + topic.id);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const card = page.getByRole("article").filter({ hasText: topic.title });
        await card.getByText(topic.summary!, { exact: true }).waitFor();
        expect(
          await card
            .getByRole("list", { name: en.topic.objectives })
            .getByRole("listitem")
            .allTextContents(),
        ).toEqual(topic.objectives);
        const button = card.getByRole("button", { name: "Mastery requirements" });
        const hint = page.getByText(en.mastery.evidence2, { exact: true });
        expect(await hint.count()).toBe(0);
        await button.click();
        await hint.waitFor();
        expect(await button.getAttribute("aria-expanded")).toBe("true");
        const dialog = page.getByRole("dialog", { name: en.mastery.requirements });
        expect(await dialog.getAttribute("id")).toBe(await button.getAttribute("aria-controls"));
        await button.click();
        await hint.waitFor({ state: "detached" });
        await button.press("Enter");
        await hint.waitFor();
        await page.keyboard.press("Escape");
        await hint.waitFor({ state: "detached" });
        expect(await button.evaluate((element) => element === document.activeElement)).toBe(true);
        await page.keyboard.press("Space");
        await hint.waitFor();
        await card.getByRole("heading", { name: topic.title }).click();
        await hint.waitFor({ state: "detached" });
        expect(await button.getAttribute("aria-expanded")).toBe("false");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "cabinet Share offers the public destination for a Track and its Lessons",
    async () => {
      const { origin, owner, track, lesson, page: source, b, enroll } = await curriculum();
      await owner.setTrackVisibility(track.id, "public", true);
      const copy = await (await enroll(b)).json();
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = b.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        async function share(path: string, canonical: string | null, root: string) {
          expect((await page.goto(origin + path))?.status()).toBe(200);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
          const button = page
            .locator(root)
            .getByRole("button", { name: en.share.label, exact: true });
          if (!canonical) {
            expect(await button.count()).toBe(0);
            return;
          }
          await button.click();
          const telegram = await page
            .getByRole("menuitem", { name: "Telegram" })
            .getAttribute("href");
          expect(new URL(telegram!).searchParams.get("url")).toBe(
            "https://startodel.example" + canonical,
          );
        }
        const path = "/lessons/" + copy.lessonId;
        await share(path, source + "/lessons/" + lesson.id, ".s-page-header__title-actions");
        await share("/tracks/" + copy.slug, source, ".s-track-tools");
        await owner.setTrackVisibility(track.id, "private");

        await share(path, null, ".s-page-header__title-actions");
        await share(`/tracks/${track.slug}`, null, ".s-track-tools");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );
  test("private pages redirect guests to the locale Landing regardless of resource existence", async () => {
    const { owner, track, hidden, topic, privateLesson } = await curriculum();
    await owner.setTrackVisibility(track.id, "public", true);
    const missing = crypto.randomUUID();
    for (const prefix of ["", "/ru"]) {
      for (const path of [
        "/grills/" + missing,
        "/reviews/" + missing + "/practice",
        "/tracks/" + hidden.slug,
        "/tracks/" + absentSlug,
        "/topics/" + topic.id,
        "/topics/" + missing,
        "/lessons/" + privateLesson.id,
        "/lessons/" + missing,
      ]) {
        const res = await requestPage(prefix + path);
        expect(res.status, prefix + path).toBe(302);
        expect(res.headers.get("location"), prefix + path).toBe(prefix || "/");
        expectNoLanding(await res.text());
      }
    }
    const res = await requestPage("/dashboard", "startodel_language=ru");
    expect(res.status).toBe(302);
    expect(new URL(res.headers.get("location")!, "https://startodel.example").pathname).toBe(
      "/signin",
    );
  });

  test("Settings validate public identity and keep Track URLs in sync", async () => {
    const { authorHandle, readerHandle, owner, track, page, a, b } = await curriculum();
    const newHandle = fixtureIdentity("new-publisher");
    const patch = (body: unknown, cookie = a) =>
      request("/api/profile/public", cookie, "PATCH", body);
    expect((await patch({ bio: "unauthorized" }, "")).status).toBe(401);
    for (const handle of [
      "api",
      "health",
      "og",
      "auth",
      "progress",
      "ru",
      "robots.txt",
      "sitemap.xml",
      "With-Caps",
      "a--b",
      "x".repeat(41),
    ])
      expect((await patch({ handle })).status, handle).toBe(400);
    for (const url of [
      "http://example.org",
      "https://me:pw@example.org",
      "javascript:alert(1)",
      "https://junk",
      "broken",
    ])
      expect((await patch({ links: [{ url }] })).status, url).toBe(400);
    expect((await patch({ links: Array(7).fill({ url: "https://example.org" }) })).status).toBe(
      400,
    );
    expect((await patch({ handle: readerHandle })).status).toBe(409);
    expect((await patch({ goals: ["x"] })).status).toBe(400);
    expect((await patch({ userId: "x" })).status).toBe(400);
    await owner.setTrackVisibility(track.id, "public", true);
    expect((await patch({ pinnedTrackIds: [track.id] }, b)).status).toBe(404);
    expect(
      (
        await patch({
          handle: newHandle,
          headline: "Database engineer",
          bio: "Learning SQL.",
          links: [{ url: "https://example.org", label: "Notes", kind: "website" }],
        })
      ).status,
    ).toBe(200);
    const profilePath = "/u/" + newHandle;
    const trackPath = page;
    for (const old of [`/u/${authorHandle}`, `/u/${authorHandle}/${track.slug}`])
      expect((await requestPage(old)).status).toBe(404);
    const alias = await requestPage(`/@${authorHandle}`);
    expect((await requestPage(alias.headers.get("location")!)).status).toBe(404);
    const html = await (await requestPage(profilePath)).text();
    expectSocialHead(html, profilePath, "en", "profile");
    expect(html).toContain('content="Database engineer · Learning SQL."');
    expect(html).toContain('href="https://example.org"');
    expect(await (await requestPage(trackPath)).text()).toContain('href="' + profilePath + '"');
    expect((await request("/og" + profilePath + ".png")).status).toBe(200);
    expect((await patch({ publicProfileEnabled: false })).status).toBe(200);
    for (const prefix of ["/u/", "/ru/u/", "/api/public/"]) {
      const missing = await requestPage(prefix + absentHandle);
      const hidden = await requestPage(prefix + newHandle);
      expect(hidden.status).toBe(404);
      expect(hidden.headers.get("x-robots-tag")).toBe("noindex");
      const body = await hidden.text();
      expect(body).toBe(await missing.text());
      expectNoLanding(body);
    }
    expect((await request("/og" + profilePath + ".png")).status).toBe(404);
    const published = await requestPage(trackPath);
    expect(published.status).toBe(200);
    const visible = await published.text();
    expect(visible).toContain("@" + newHandle);
    expect(visible).not.toContain('href="' + profilePath + '"');
    const sitemap = await (await request("/sitemap.xml")).text();
    expect(sitemap).not.toContain("/@");
    expect(sitemap).not.toContain(profilePath + "</loc>");
    expect(sitemap).toContain(trackPath + "</loc>");
    expect(sitemap).toContain(`/u/${readerHandle}</loc>`);
  });
  test("private activity contributes only anonymous counts to public JSON and HTML", async () => {
    const { authorHandle, owner, track, hidden, lesson, privateLesson, topic } = await curriculum();
    await owner.setTrackVisibility(track.id, "public", true);
    await owner.updateProfile({ notes: "Hidden-notes-sentinel", goals: ["Hidden-goal-sentinel"] });
    await owner.markLessonRead(lesson.id);
    await owner.markLessonRead(privateLesson.id);
    await owner.recordQuizAttempt(lesson.id, "q", [0], "ui");
    const session = (await owner.startGrill({ title: "Hidden-round", trackId: hidden.id }))!;
    const question = (await owner.addGrillQuestion(session.id, {
      topicId: topic.id,
      prompt: "Hidden-prompt",
    }))!;
    await owner.answerGrillQuestion(question.id, "Hidden-answer", "ui");
    await owner.judgeGrillQuestion(question.id, "strong", "Hidden-feedback");
    for (const [includePrivateActivity, total] of [
      [false, 2],
      [true, 4],
    ] as const) {
      await owner.updatePublicProfile({ includePrivateActivity, showLearningProgress: true });
      const profile = await (await request(`/api/public/${authorHandle}`)).json();
      expect(profile.heatmap.total).toBe(total);
      expect(profile.heatmap.days).toEqual([
        { date: new Date().toISOString().slice(0, 10), count: total },
      ]);
      expect(profile.learningProgress.map((t: { slug: string }) => t.slug)).toEqual([track.slug]);
      const html = await (await requestPage(`/u/${authorHandle}`)).text();
      expect(html).toContain('class="s-histogram"');
      expect(html + JSON.stringify(profile)).not.toMatch(/hidden-|private-topic/i);
    }
    await owner.updatePublicProfile({ showActivityHeatmap: false, showLearningProgress: false });
    const html = await (await requestPage(`/u/${authorHandle}`)).text();
    expect(html).not.toContain('class="s-histogram"');
    expect(html).not.toContain('class="s-heat__chart"');
  });
  test("Open Graph images render only reachable public content", async () => {
    const { authorHandle, owner, track, lesson, hidden, privateLesson, page, b } =
      await curriculum();
    await owner.setTrackVisibility(track.id, "public", true);
    for (const path of [
      "site",
      `u/${authorHandle}`,
      page.slice(1),
      page.slice(1) + "/lessons/" + lesson.id,
    ]) {
      const url = "/og/" + path + ".png";
      for (const cookie of ["", b]) {
        const res = await request(url, cookie);
        expect(res.status, url).toBe(200);
        expect(res.headers.get("content-type")).toBe("image/png");
        expect(res.headers.get("cache-control")).toBe(publicAssetCache);
        expect((res.headers.get("vary") ?? "").toLowerCase()).not.toContain("cookie");
        const png = Buffer.from(await res.arrayBuffer());
        expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
      }
    }
    const siteImage = async (query: string) =>
      Buffer.from(await (await request("/og/site.png" + query)).arrayBuffer());
    const english = await siteImage("?lang=en");
    expect((await siteImage("?lang=ru")).equals(english)).toBe(false);
    expect((await siteImage("")).equals(english)).toBe(true);
    for (const path of [
      "story",
      "u/" + absentHandle,
      `u/${authorHandle}/${absentSlug}`,
      `u/${authorHandle}/${hidden.slug}`,
      page.slice(1) + "/lessons/" + privateLesson.id,
      page.slice(1) + "/lessons/" + crypto.randomUUID(),
      page.slice(1) + "/lessons/invalid",
    ]) {
      const res = await request("/og/" + path + ".png", b);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("cache-control")).toBe(publicAssetCache);
      expect(await res.json()).toEqual({ message: "Not found" });
    }
  });
  test("the invite story Open Graph image uses only the Track lead", async () => {
    const { owner, track, page } = await curriculum();
    await auditTrackGreen(owner, track.id);
    await owner.setTrackVisibility(track.id, "invite", true);
    async function image(description: string) {
      await owner.updateTrack(track.id, { description });
      const response = await request("/og" + page + ".png");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      return Buffer.from(await response.arrayBuffer());
    }
    const lead = "Trace timers.";
    const reference = await image(lead);
    expect(
      (await image(lead + "\n- Read a trace\n- Find a timer\n\nBring a laptop.")).equals(reference),
    ).toBe(true);
    expect((await image("Study queues.")).equals(reference)).toBe(false);
  });
  test("the retired product case is not a public page", async () => {
    for (const path of ["/story", "/ru/story"]) {
      const res = await request(path);
      expect(res.status, path).toBe(404);
    }
  });
  test("the stream overlay is public and renders catalog copy without site chrome", async () => {
    for (const lang of ["ru", "en"] as const) {
      const res = await request(lang === "ru" ? "/ru/overlay" : "/overlay");
      expect(res.status).toBe(200);
      expectPublicHtml(res, "public, max-age=5");
      const html = await res.text();
      const messages = lang === "ru" ? ru : en;
      expect(html).toContain(`<title>${messages.overlay.title} · ${messages.brand}</title>`);
      for (const key of [
        "activity",
        "onlineNow",
        "newcomers24h",
        "completions24h",
        "live",
      ] as const)
        expect(html).toContain(messages.overlay[key]);
      const preview = await (
        await request((lang === "ru" ? "/ru" : "") + "/overlay?demo=1")
      ).text();
      expect(preview).toContain(messages.overlay.demoExercise);
      expect(preview).toContain(messages.overlay.demo);
      expect(html).toContain('class="s-overlay');
      expect(html).toContain('data-theme="dark"');
      expect(html).not.toContain('class="s-site"');
      expect(html).not.toContain('class="s-footer"');
      expect(html).not.toContain('class="s-shell"');
      expectSocialHead(html, "/overlay", lang);
    }
  });
  test("the public overlay exposes only its anonymous projection and shares its short cache", async () => {
    const { db, author, reader, readerHandle, track, lesson, sourceLesson, privateLesson } =
      await curriculum();
    await forUser(db, reader.id).updatePublicProfile({ publicProfileEnabled: false });
    // A valid handle called "overlay" still resolves to its owner in the public UI.
    await forUser(db, author.id).updatePublicProfile({
      handle: "overlay",
      headline: "Overlay profile sentinel",
    });
    const profilePage = await request("/u/overlay");
    expect(profilePage.status).toBe(200);
    expect(await profilePage.text()).toContain("Overlay profile sentinel");
    await db.$client.query("update tracks set visibility='public' where id=$1", [track.id]);
    // The first lesson belongs to both a public and a private Track. Neither title may be
    // exposed by a public request, even though both events may appear.
    await db.$client.query(
      "insert into lesson_progress(user_id, lesson_owner_id, lesson_id, read_at) select $1, $2, id, now() from unnest($3::uuid[]) as id",
      [reader.id, author.id, [lesson.id, sourceLesson.id, privateLesson.id]],
    );
    await db.$client.query(
      `with x as (insert into track_exercises(user_id,track_id,position,body)
         values ($1,$2,0,'{"title":"Reveal-only exercise sentinel"}') returning id)
       insert into track_exercise_outcomes(user_id,exercise_owner_id,exercise_id,outcome)
         select $3,$1,x.id,'solved-with-help' from x`,
      [author.id, track.id, reader.id],
    );
    await expect
      .poll(
        async () => {
          const current = await (await request("/api/public/overlay")).json();
          return current.feed.some(
            (e: { itemTitle: string | null }) => e.itemTitle === sourceLesson.title,
          );
        },
        { timeout: 10000 },
      )
      .toBe(true);
    const response = await request("/api/public/overlay");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=5");
    expect(response.headers.getSetCookie()).toEqual([]);
    const value = await response.json();
    expect(Object.keys(value).sort()).toEqual(["feed", "generatedAt", "metrics"]);
    expect(Object.keys(value.metrics).sort()).toEqual([
      "completions24h",
      "newcomers24h",
      "onlineNow",
    ]);
    expect(value.feed.length).toBeLessThanOrEqual(8);
    expect(JSON.stringify(value.feed)).not.toContain("Reveal-only exercise sentinel");
    expect(value.feed).toContainEqual(
      expect.objectContaining({ kind: "lesson_read", itemTitle: sourceLesson.title, handle: null }),
    );
    for (const secret of [lesson.title, privateLesson.title, readerHandle, reader.id, author.id])
      expect(JSON.stringify(value)).not.toContain(secret);
    for (const entry of value.feed)
      expect(Object.keys(entry).sort()).toEqual([
        "at",
        "detail",
        "handle",
        "id",
        "itemTitle",
        "kind",
        "trackTitle",
      ]);
    expect(
      await (await request("/api/public/overlay", "nuxt-auth-session=invalid")).json(),
    ).toEqual(value);
  }, 15000);
  test.each(["private", "invite"] as const)(
    "%s overlay events keep all titles private, even for an opted-in handle",
    async (visibility) => {
      const { db, author, reader, readerHandle, hidden, privateLesson, recipient } =
        await curriculum();
      await recipient.updatePublicProfile({
        publicProfileEnabled: true,
        includePrivateActivity: false,
        showLearningProgress: visibility === "private",
        showActivityHeatmap: visibility === "invite",
      });
      // These opaque ids let us assert the presence of each exact receipt
      // without selecting by title, handle or a coincidentally similar event.
      const ids = new Map<string, string>();
      async function record(kind: string, query: string, args: string[]) {
        const { rows } = await db.$client.query<{ id: string }>(query, args);
        ids.set(
          kind,
          createHash("sha256")
            .update(kind + ":" + rows[0]!.id)
            .digest("hex"),
        );
      }
      await db.$client.query("update tracks set visibility=$1 where id=$2", [
        visibility,
        hidden.id,
      ]);
      await record(
        "lesson_read",
        "insert into lesson_progress(user_id,lesson_owner_id,lesson_id,read_at) values ($1,$2,$3,now()) returning id",
        [reader.id, author.id, privateLesson.id],
      );
      await record(
        "quiz_passed",
        "insert into quiz_attempts(user_id,lesson_owner_id,lesson_id,block_id,answers,correct,total,source) values ($1,$2,$3,'q','[]',4,5,'ui') returning id",
        [reader.id, author.id, privateLesson.id],
      );
      await record(
        "exercise_solved",
        `with x as (insert into track_exercises(user_id,track_id,position,body) values ($2,$3,0,'{"statement":{"goal":"Private goal sentinel"}}') returning id)
        insert into track_exercise_outcomes(user_id,exercise_owner_id,exercise_id,outcome) select $1,$2,id,'solved' from x returning id`,
        [reader.id, author.id, hidden.id],
      );
      await record(
        "track_joined",
        "insert into enrollments(user_id,track_id) values ($1,$2) returning id",
        [reader.id, hidden.id],
      );
      async function expectFrame(handle: string | null) {
        await expect
          .poll(
            async () => {
              const resp = await request("/api/public/overlay");
              expect(resp.status).toBe(200);
              expect(resp.headers.get("cache-control")).toBe("public, max-age=5");
              const frame = (await resp.json()) as {
                feed: {
                  id: string;
                  kind: string;
                  handle: string | null;
                  trackTitle: string | null;
                  itemTitle: string | null;
                  detail: string | null;
                }[];
              };
              for (const secret of [
                privateLesson.title,
                hidden.title,
                "Hidden-topic-sentinel",
                "Private goal sentinel",
              ])
                expect(JSON.stringify(frame)).not.toContain(secret);
              return [...ids].every(([kind, id]) => {
                const row = frame.feed.find((e) => e.id === id);
                return (
                  row &&
                  row.kind === kind &&
                  row.handle === handle &&
                  row.trackTitle === null &&
                  row.itemTitle === null &&
                  row.detail === (kind === "quiz_passed" ? "4/5" : null)
                );
              });
            },
            { timeout: 10000 },
          )
          .toBe(true);
      }
      await expectFrame(null);
      await recipient.updatePublicProfile({ includePrivateActivity: true });
      await expectFrame(readerHandle);
    },
    30000,
  );
  test("guests can read the cached repository count without a Session", async () => {
    const response = await request("/api/github-stars");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(await response.json()).toEqual({ count: 42 });
  });

  test.runIf(!!chromePath())(
    "the Landing switches the sample Track Graph by keyboard in both languages",
    async () => {
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        for (const [path, photo, shutter, narrowing] of [
          ["/ru", "Фотография", "Выдержка", "Сужение типов"],
          ["/", "Photography", "Shutter speed", "Narrowing"],
        ] as const) {
          const page = await browser.newPage();
          await page.goto(env().origin + path);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
          const hero = page.locator("#learning-sample");
          const subjects = hero.getByRole("radiogroup");
          expect(await subjects.getByRole("radio").count()).toBe(4);
          const initial = subjects.getByRole("radio", { name: photo });
          expect(await initial.isChecked()).toBe(true);
          expect(await hero.getByRole("button", { name: new RegExp(shutter) }).isVisible()).toBe(
            true,
          );
          await initial.press("ArrowRight");
          await expect
            .poll(() => subjects.getByRole("radio", { name: "TypeScript" }).isChecked())
            .toBe(true);
          expect(await hero.getByRole("button", { name: new RegExp(narrowing) }).isVisible()).toBe(
            true,
          );
          expect(await hero.getByText(shutter).count()).toBe(0);
          await page.close();
        }
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test.runIf(!!chromePath())(
    "the sample Quiz gives immediate feedback and raises only the related Topic until reset",
    async () => {
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        for (const [path, copy] of [
          ["/ru", ru],
          ["/", en],
        ] as const) {
          const page = await browser.newPage();
          await page.goto(env().origin + path);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
          const map = page.locator("#graph");
          const levels = () => map.locator(".s-mastery").allTextContents();
          const quiz = page.locator("#practice");
          const options = quiz.getByRole("button");
          const retry = quiz.getByRole("button", { name: copy.quiz.retry });
          expect(await levels()).toEqual(["4", "3", "1", "2", "0"]);
          expect(await options.count()).toBe(3);
          await options.first().click();
          expect(await quiz.getByRole("status").innerText()).toContain(copy.quiz.wrong);
          expect(await quiz.getByRole("status").innerText()).toContain(copy.home.photo.explanation);
          expect(await levels()).toEqual(["4", "3", "1", "2", "0"]);
          await retry.click();
          await map.getByRole("button").first().click();
          await quiz.getByRole("button", { name: /1\/1000/ }).click();
          expect(await quiz.getByRole("status").innerText()).toContain(copy.quiz.right);
          expect(await levels()).toEqual(["4", "3", "2", "2", "0"]);
          expect(await map.getByRole("button", { pressed: true }).innerText()).toContain(
            copy.home.photo.topic,
          );
          await retry.click();
          expect(await levels()).toEqual(["4", "3", "1", "2", "0"]);
          expect(await retry.count()).toBe(0);
          await page.close();
        }
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test("the public homepage renders its walkthrough, page title, site card and app icons in both languages", async () => {
    for (const lang of ["ru", "en"]) {
      const res = await request(lang === "ru" ? "/ru" : "/");
      expect(res.status).toBe(200);
      expectPublicHtml(res);
      const html = await res.text();
      expect(html).toMatch(new RegExp('<html[^>]* lang="' + lang + '"'));
      const messages = lang === "ru" ? ru : en;
      expect(html).toContain(`<title>${messages.home.title} · ${messages.brand}</title>`);
      expect(html).toContain(messages.home.description);
      const rendered = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
      for (const [label, target] of [
        [messages.home.products.learnLink, "/dashboard"],
        [messages.home.products.boardLink, "/boards"],
      ]) {
        const productLink = [...rendered.matchAll(/<a\b[^>]+>/g)].find(([tag]) =>
          tag.includes(`aria-label="${label}"`),
        );
        expect(productLink?.[0]).toContain(`href="${lang === "ru" ? "/ru" : ""}${target}"`);
      }
      const headings = [
        messages.home.title,
        messages.home.products.learning,
        messages.home.products.boards,
        messages.home.hero.skill,
        messages.home.hero.map,
        messages.home.photo.name,
        messages.home.lesson.title,
        messages.home.photo.lesson,
        messages.home.practice.title,
        messages.home.photo.prompt,
        messages.home.reviews.title,
        messages.home.cta.title,
      ];
      let position = -1;
      for (const heading of headings) {
        const next = rendered.indexOf(heading, position + 1);
        expect(next, heading).toBeGreaterThan(position);
        position = next;
      }
      expect(rendered).toContain(messages.home.hero.lead);
      expect(rendered).not.toContain("Node.js");
      expect(rendered).toContain(messages.home.github.star);
      expect(rendered).toContain("42");
      expect(html).toContain('href="https://www.youtube.com/@kosarev_space"');
      const offsite = [...rendered.matchAll(/href="(https?:[^"]*)"/g)].map(([, url]) => url);
      expect(offsite).toEqual(["https://github.com/startodel/startodel"]);
      // One page heading, and chapters numbered in order with none skipped.
      expect(rendered.match(/<h1\b/g)).toHaveLength(1);
      const chapters = [...rendered.matchAll(/class="s-chapter__index"[^>]*>(\d+)</g)];
      expect(chapters.map(([, index]) => index)).toEqual(["01", "02", "03"]);
      expectSocialHead(html, "/", lang);
      expectIconLinks(html);
    }
  });
  test("the Landing links only to the configured author’s Public Track and first Lesson", async () => {
    const { owner, track, lesson, recipient, b, topic } = await curriculum();
    const { slug, handle } = env().featured;
    await owner.updateTrack(track.id, { slug, title: "Featured curriculum" });
    async function closing(path: string) {
      const res = await requestPage(path);
      expect(res.status).toBe(200);
      const html = await res.text();
      return html.match(/<section\b[^>]*\bid="start"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
    }
    const link = "/t/" + slug;
    const entry = async () => {
      const response = await request("/api/public/catalog/links/featured");
      expect(response.status).toBe(200);
      return response.json();
    };
    async function dashboard() {
      const res = await requestPage("/ru/dashboard", b);
      expect(res.status).toBe(200);
      return (await res.text()).split("</main>")[0];
    }
    await recipient.updateProfile({ onboardedAt: new Date() });
    expect(await entry()).toEqual({ track: null });
    expect(await dashboard()).toContain('href="/ru/u/' + handle + '"');
    expect(await closing("/")).not.toContain(link);
    await owner.setTrackVisibility(track.id, "public", true);
    expect(await closing("/")).not.toContain(link);
    expect(await entry()).toEqual({ track: null });
    await owner.updatePublicProfile({ handle });
    expect(await entry()).toEqual({
      track: { to: link, firstLesson: link + "/lessons/" + lesson.id },
    });
    expect(await dashboard()).toContain('href="/ru' + link + '"');
    for (const [prefix, copy] of [
      ["", en],
      ["/ru", ru],
    ] as const) {
      const html = await closing(prefix || "/");
      expect(html).toContain(copy.home.cta.track);
      expect(html).toContain(copy.home.cta.first);
      expect(html).toContain('href="' + prefix + link + '"');
      expect(html).toContain('href="' + prefix + link + "/lessons/" + lesson.id + '"');
      expect(html).not.toContain("Featured curriculum");
    }
    const empty = await owner.upsertTopic({ slug: "first-empty", title: "Empty first Topic" });
    await owner.attachTopics(track.id, [empty.slug]);
    expect(await entry()).toEqual({ track: { to: link } });
    expect(await closing("/")).not.toContain(link + "/lessons/");
    await owner.attachTopics(track.id, [topic.slug]);
    await owner.detachTopicFromTrack(track.id, empty.id);
    await auditTrackGreen(owner, track.id);
    await owner.setTrackVisibility(track.id, "invite");
    expect(await closing("/")).not.toContain(link);
    expect(await entry()).toEqual({ track: null });
  });
  test.runIf(!!chromePath())(
    "the study dashboard needs no featured Track lookup; completion keeps the browse fallback",
    async () => {
      const { b, recipient, origin } = await curriculum();
      const own = await recipient.createTrack({
        title: "Work in progress",
        slug: fixtureIdentity("browse-work"),
      });
      const topic = await recipient.upsertTopic({ title: "Practice", slug: "practice" });
      await recipient.attachTopics(own.id, [topic.slug]);
      const lesson = (await recipient.createLesson({ topicId: topic.id, title: "Next Lesson" }))!;
      expect((await recipient.getDashboard()).nextStep.kind).toBe("study");
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = b.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        await page.goto(origin + "/settings");
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const catalog: string[] = [];
        page.on("request", (req) => {
          const path = new URL(req.url()).pathname;
          if (
            path === "/api/public/catalog/links/featured" ||
            path.startsWith("/api/public/catalog/tracks/")
          )
            catalog.push(path);
        });
        await page.evaluate("window.useNuxtApp().$router.push('/dashboard')");
        await page
          .locator('main a[href*="' + lesson.id + '"]')
          .first()
          .waitFor();
        expect(catalog).toEqual([]);
        await recipient.markLessonRead(lesson.id);
        expect((await recipient.getDashboard()).nextStep).toEqual({
          kind: "complete",
          practice: null,
        });
        const html = await (await requestPage("/ru/dashboard", b)).text();
        expect(html.split("</main>")[0]).toContain('href="/ru/u/' + env().featured.handle + '"');
      } finally {
        await browser.close();
      }
    },
    30_000,
  );
  test.runIf(!!chromePath())(
    "a wide Public Track graph can be read through its last Topic",
    async () => {
      const { owner, track, page: path } = await curriculum();
      const topics = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          owner.upsertTopic({ slug: "wide-" + i, title: "Topic " + i }),
        ),
      );
      for (const topic of topics) {
        await owner.createLesson({
          topicId: topic.id,
          title: topic.title,
          blocks: [{ type: "theory", markdown: "One idea." }],
        });
      }
      await owner.attachTopics(
        track.id,
        topics.map((topic) => topic.slug),
      );
      await owner.addEdges(
        topics.slice(1).map((topic, i) => ({ from: topics[i]!.slug, to: topic.slug })),
      );
      await owner.setTrackVisibility(track.id, "public", true);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        await page.goto(env().origin + path);
        const view = page.getByRole("region", { name: en.track.graph });
        const lastTopic = view.getByText("Topic 9");
        for (const width of [1280, 1440, 1920]) {
          await page.setViewportSize({ width, height: 900 });
          await page.getByText(en.home.readyMade.pan).waitFor();
          expect(await view.getAttribute("tabindex")).toBe("0");
          await view.evaluate((el) => {
            el.scrollLeft = 0;
          });
          await view.focus();
          await view.press("ArrowRight");
          await expect
            .poll(() => view.evaluate((el) => el.scrollLeft), { timeout: 5000 })
            .toBeGreaterThan(0);
          await view.press("End");
          await expect
            .poll(
              async () => {
                const frame = await view.boundingBox();
                const last = await lastTopic.boundingBox();
                return (
                  frame && last && last.x >= frame.x && last.x + last.width <= frame.x + frame.width
                );
              },
              { timeout: 5000 },
            )
            .toBe(true);
        }
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test("static errors share the design styles and self-hosted reading face", async () => {
    const response = await request("/error-assets/page.css");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/css");
    const styles = await response.text();
    expect(styles).toContain("--s-font-read:");
    expect(styles).toContain(".s-title");
    const file = styles.match(/url\(\.\/(files\/literata-cyrillic-opsz-normal\.woff2)\)/)?.[1];
    expect(file).toBeDefined();
    expect((await request("/error-assets/" + file)).status).toBe(200);
  });
  test("the favicon is served in ICO and SVG formats", async () => {
    const ico = await request("/favicon.ico");
    expect(ico.status).toBe(200);
    expect(ico.headers.get("content-type")).toMatch(/^image\/(?:x-icon|vnd\.microsoft\.icon)\b/);
    const bytes = Buffer.from(await ico.arrayBuffer());
    expect(bytes.subarray(0, 4).toString("hex")).toBe("00000100");
    expect(bytes.length).toBeGreaterThan(22);

    const svg = await request("/brand/favicon.svg");
    expect(svg.status).toBe(200);
    expect(svg.headers.get("content-type")).toMatch(/^image\/svg\+xml\b/);
    expect(svg.headers.get("cache-control")).toBe(brandIconCacheControl);
    expect(await svg.text()).toBe(
      await readFile(new URL("../public/brand/favicon.svg", import.meta.url), "utf8"),
    );
    expect(ico.headers.get("cache-control")).toBe(brandIconCacheControl);

    for (const size of serverIconSizes) {
      const png = await request("/brand/icon-" + size + ".png");
      expect(png.status, String(size)).toBe(200);
      expect(png.headers.get("content-type")).toMatch(/^image\/png\b/);
      expect(png.headers.get("cache-control")).toBe(brandIconCacheControl);
      const bytes = Buffer.from(await png.arrayBuffer());
      expect(bytes.readUInt32BE(16)).toBe(size);
      expect(bytes.readUInt32BE(20)).toBe(size);
    }
    const apple = await request("/brand/apple-touch-icon.png");
    expect(apple.status).toBe(200);
    expect(apple.headers.get("cache-control")).toBe(brandIconCacheControl);
    const manifest = await request("/site.webmanifest");
    expect(manifest.status).toBe(200);
    expect(manifest.headers.get("content-type")).toMatch(/json|manifest/);
    expect(manifest.headers.get("cache-control")).toBe(brandIconCacheControl);
    const icons = (await manifest.json()).icons as { src: string; sizes: string }[];
    expect(icons.map((icon) => icon.src)).toEqual(
      expect.arrayContaining([
        "/brand/icon-192.png",
        "/brand/icon-512.png",
        "/brand/favicon.svg",
        "/brand/apple-touch-icon.png",
      ]),
    );
  });
  test("public HTML varies on Session cookie presence and public files are shared", async () => {
    const session = await signIn("alice");
    const { handle } = await (await request("/api/profile/handle", session)).json();
    for (const prefix of ["", "/ru"]) {
      for (const path of ["", "/terms", "/privacy", "/rules", "/overlay", "/u/" + handle]) {
        for (const cookie of ["", "startodel_language=ru"]) {
          const res = await request(prefix + path || "/", cookie);
          expect(res.status).toBe(!prefix && !path && cookie ? 302 : 200);
          expectPublicHtml(res, path === "/overlay" ? "public, max-age=5" : publicHtmlCache);
        }
        for (const cookie of [session, "nuxt-auth-session=invalid", "nuxt-auth-session="]) {
          const res = await request(prefix + path, cookie);
          expect(res.headers.get("cache-control")).toBe("private, no-store");
          if (!path) expect(await res.text()).not.toContain("Alice");
        }
      }
    }
    for (const path of ["/robots.txt", "/sitemap.xml"]) {
      for (const cookie of ["", session]) {
        const res = await request(path, cookie);
        expect(res.headers.get("cache-control")).toBe(publicAssetCache);
        expect((res.headers.get("vary") ?? "").toLowerCase()).not.toContain("cookie");
      }
    }
  });
  test("publishing a Track with content errors lists them and leaves an already public Track public", async () => {
    const { db } = env();
    const cookie = await signIn("bob");
    const { user } = await (await request("/api/me", cookie)).json();
    const owner = forUser(db, user.id);
    onTestFinished(async () => {
      await db.$client.query("delete from users where id = $1", [user.id]);
    });
    const track = await owner.createTrack({
      title: "Unchecked",
      slug: fixtureIdentity("unchecked"),
      description: "Trace one mechanism far enough to use it on a real task.",
    });
    const topic = await owner.upsertTopic({ slug: "gap", title: "Gap" });
    await owner.attachTopics(track.id, [topic.slug]);
    const blocked = await request("/api/tracks/" + track.id + "/visibility", cookie, "PATCH", {
      visibility: "public",
      acceptTerms: true,
    });
    expect(blocked.status).toBe(409);
    const body = await blocked.json();
    const issues = body.data?.issues ?? body.issues;
    expect(issues, JSON.stringify(body)).toEqual([
      { code: "topic_without_lessons", params: { topic: "gap" } },
    ]);
    expect(String(body.message ?? body.statusMessage)).toContain("Topic gap has no Lessons.");
    expect(await owner.getTrack(track.id)).toMatchObject({ visibility: "private" });
    const filled = (await owner.createLesson({
      topicId: topic.id,
      title: "Filled",
      blocks: [{ type: "theory", markdown: "Ready." }],
    }))!;
    await owner.setTrackVisibility(track.id, "public", true);
    await owner.deleteLesson(filled.id);
    const again = await request("/api/tracks/" + track.id + "/visibility", cookie, "PATCH", {
      visibility: "public",
    });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ visibility: "public" });
  });

  async function trackWithUntaughtTerm() {
    const fixture = await curriculum();
    const { owner, topic } = fixture;
    const lesson = (await owner.createLesson({
      topicId: topic.id,
      ...socketLesson,
    }))!;
    return { ...fixture, lesson };
  }

  test("the publish dialog gets an Owner’s Quiz wording warning and publishing succeeds", async () => {
    const { lesson, a, b, visibility } = await trackWithUntaughtTerm();
    expect((await request(visibility, b)).status).toBe(404);
    expect((await request(visibility)).status).toBe(401);
    expect(await (await request(visibility, a)).json()).toEqual([
      {
        code: "quiz_term_not_taught",
        params: { lesson: lesson.id, block: "read", question: 1 },
        untaughtTerms: [{ term: "TCP", optionIndex: 1 }],
      },
    ]);
    const published = await request(visibility, a, "PATCH", {
      visibility: "public",
      acceptTerms: true,
    });
    expect(published.status).toBe(200);
    expect(await published.json()).toMatchObject({ visibility: "public" });
  });

  test.runIf(!!chromePath())(
    "the publish dialog formats the Quiz term and option in both languages",
    async () => {
      const { owner, track, lesson, origin, a } = await trackWithUntaughtTerm();
      await owner.updateProfile({ onboardedAt: new Date() });
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = a.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        for (const [prefix, messages] of [
          ["", en],
          ["/ru", ru],
        ] as const) {
          await page.goto(origin + prefix + "/tracks/" + track.slug + "?visibility=edit");
          const dialog = page.getByRole("dialog");
          const option = messages.visibility.termOption
            .replace("{term}", "TCP")
            .replace("{option}", "2");
          const expected = messages.visibility.issues.quiz_term_not_taught
            .replace("{block}", "read")
            .replace("{lesson}", lesson.title)
            .replace("{question}", "1")
            .replace("{terms}", option);
          await dialog.getByText(expected, { exact: true }).waitFor();
          await dialog.getByRole("checkbox").check();
          expect(
            await dialog
              .getByRole("button", { name: messages.visibility.publish, exact: true })
              .isEnabled(),
          ).toBe(true);
        }
      } finally {
        await browser.close();
      }
    },
  );

  test.runIf(!!chromePath())(
    "the publish dialog opens without a wording notice and shows blocking errors in the danger tone",
    async () => {
      const { owner, track, topic, sourceLesson, kept, origin, a } = await curriculum();
      await owner.updateProfile({ onboardedAt: new Date() });
      await owner.deleteLesson(sourceLesson.id);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = a.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        await page.goto(origin + "/tracks/" + track.slug + "?visibility=edit");
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const dialog = page.getByRole("dialog");
        await dialog.waitFor();
        expect(await dialog.getByText(en.visibility.wordingWarning).count()).toBe(0);
        expect(await dialog.getByRole("status").count()).toBe(0);
        await dialog.getByRole("button", { name: en.common.cancel }).click();

        await owner.createLesson({ topicId: topic.id, ...socketLesson });
        await page.getByRole("button", { name: en.track.actions }).click();
        await page.getByRole("menuitem", { name: en.visibility.title }).click();
        await dialog.getByText(en.visibility.wordingWarning, { exact: true }).waitFor();
        await dialog.getByRole("checkbox").check();
        await dialog.getByRole("button", { name: en.visibility.publish, exact: true }).click();
        const alert = dialog.getByRole("alert");
        await alert.getByText(en.visibility.blocked, { exact: true }).waitFor();
        expect(await alert.getAttribute("class")).toContain("s-notice--danger");
        expect(await alert.getByRole("listitem").allTextContents()).toEqual([
          en.visibility.issues.topic_without_lessons.replace("{topic}", kept.slug),
        ]);
        expect(await dialog.getByText(en.visibility.wordingWarning).count()).toBe(0);
      } finally {
        await browser.close();
      }
    },
  );

  test("publishing checks Session ownership and records current Terms Acceptance", async () => {
    const { authorHandle, a, b, owner, api, visibility, enroll } = await curriculum();
    expect((await enroll("")).status).toBe(401);
    expect((await request(visibility, "", "PATCH", { visibility: "public" })).status).toBe(401);
    expect(
      (await request(visibility, b, "PATCH", { visibility: "public", acceptTerms: true })).status,
    ).toBe(404);
    expect((await request(visibility, a, "PATCH", { visibility: "public" })).status).toBe(409);
    expect(await owner.termsAcceptance()).toEqual({ version: null, at: null });
    expect((await enroll(b)).status).toBe(404);
    expect((await request("/u/" + absentHandle)).status).toBe(404);
    expect((await request(`/u/${authorHandle}`)).status).toBe(200);
    expect(await (await request(`/api/public/${authorHandle}`)).json()).toMatchObject({
      tracks: [],
    });
    expect(
      (await request(visibility, a, "PATCH", { visibility: "public", acceptTerms: true })).status,
    ).toBe(200);
    expect(await owner.termsAcceptance()).toEqual({
      version: LEGAL_TERMS_VERSION,
      at: expect.any(Date),
    });
    expect((await enroll(a)).status).toBe(400);
    expect((await request(api, "", "POST", {})).status).toBe(401);
  });
  test("public JSON and SSR project published content without private learning or identity data", async () => {
    const {
      authorHandle,
      db,
      a,
      b,
      owner,
      author,
      reader,
      track,
      topic,
      hidden,
      privateLesson,
      sourceLesson,
      lesson,
      path,
      api,
    } = await curriculum();
    await owner.markLessonRead(lesson.id);
    await db.$client.query(
      "update lesson_progress set read_at='2002-03-04' where user_id=$1 and lesson_id=$2",
      [author.id, lesson.id],
    );
    await owner.recordQuizAttempt(lesson.id, "q", [0], "ui");
    await owner.setMastery(topic.id, 4, "Hidden-mastery-sentinel");
    const grill = (await owner.startGrill({ title: "Hidden-grill-sentinel", trackId: track.id }))!;
    const question = (await owner.addGrillQuestion(grill.id, {
      topicId: topic.id,
      prompt: "Hidden-prompt-sentinel",
    }))!;
    await owner.answerGrillQuestion(question.id, "Hidden-answer-sentinel", "mcp");
    await owner.judgeGrillQuestion(question.id, "weak", "Hidden-feedback-sentinel");
    await owner.recordReviewResult(topic.id, "weak", "Hidden-review-sentinel");
    await db.$client.query(
      "update review_items set due_at='2003-04-05' where user_id=$1 and topic_id=$2",
      [author.id, topic.id],
    );
    await owner.updateProfile({
      stack: ["Hidden-stack-sentinel"],
      goals: ["Hidden-goal-sentinel"],
      notes: "Hidden-notes-sentinel",
      experience: "senior",
      onboardedAt: new Date("2001-02-03T04:05:06Z"),
    });
    const token = await owner.mcpTokens.create("Hidden-token-sentinel");
    const {
      rows: [account],
    } = await db.$client.query(
      "select subject from provider_identities where provider='github' and user_id=$1",
      [author.id],
    );
    await owner.setTrackVisibility(track.id, "public", true);
    const lessonApi = "/api/lessons/" + lesson.id;
    const { quizRevision } = await (await request(lessonApi, a)).json();
    const check = {
      lessonId: lesson.id,
      blockId: "q",
      questionIndex: 0,
      response: { unknown: true },
      revision: quizRevision,
    };
    for (const [session, status] of [
      [undefined, 401],
      [b, 404],
    ] as const) {
      expect((await request(lessonApi + "/quiz/q/check", session, "POST", check)).status).toBe(
        status,
      );
    }
    for (const suffix of [`/${authorHandle}`, path, path + "/lessons/" + lesson.id]) {
      const apiResponse = await request("/api/public" + suffix);
      expect(apiResponse.status).toBe(200);
      expect(apiResponse.headers.get("cache-control")).toBe("private, no-store");
      const data = await apiResponse.json();
      const signedInApi = await request("/api/public" + suffix, b);
      expect(signedInApi.headers.get("cache-control")).toBe("private, no-store");
      expect(await signedInApi.json()).toEqual(data);
      const json = JSON.stringify(data);
      expect(json).not.toMatch(
        /"(?:userId|githubId|mastery|level|evidence|readAt|answers|verdict|feedback|dueAt|reason|experience|stack|goals|onboardedAt|correctIndex|explanation|solution|acceptedTermsVersion|publishedTermsVersion|published_terms_version|quizRevision)"\s*:/,
      );
      const profile = suffix === `/${authorHandle}`;
      const canonicalPath = profile ? "/u" + suffix : suffix.replace(`/${authorHandle}/`, "/t/");
      for (const prefix of profile ? ["", "/ru"] : [""])
        for (const cookie of ["", a, b]) {
          const response = await requestPage(prefix + canonicalPath, cookie);
          if (suffix.includes("/lessons/") && cookie === a) {
            expect(response.status).toBe(302);
            expect(response.headers.get("location")).toBe(
              "/lessons/" + lesson.id + "?track=" + track.slug,
            );
            expect(response.headers.get("cache-control")).toBe("private, no-store");
            continue;
          }
          expect(response.status).toBe(200);
          if (cookie) expect(response.headers.get("cache-control")).toBe("private, no-store");
          else expectPublicHtml(response);
          const html = await response.text();
          for (const value of [
            "publishedTermsVersion",
            "published_terms_version",
            "Hidden-",
            author.id,
            reader.id,
            token.prefix,
            account.subject,
            "2001-02-03",
            "2002-03-04",
            "2003-04-05",
            grill.id,
            question.id,
            token.id,
            privateLesson.id,
            '"mastery"',
            '"answers"',
            '"verdict"',
            '"feedback"',
            '"readAt"',
            '"stack"',
            '"goals"',
            '"experience"',
            '"onboardedAt"',
            '"githubId"',
            '"userId"',
            "senior",
            "correctIndex",
            "Hidden-variant-sentinel",
            '"variants"',
            '"solution"',
            '"explanation"',
          ]) {
            expect((html + json).includes(value), "private value in " + suffix).toBe(false);
          }
          const type = profile ? "profile" : suffix === path ? "website" : "article";
          expectSocialHead(
            html,
            canonicalPath,
            prefix ? "ru" : "en",
            type,
            profile ? undefined : "en_US",
          );
          expect((profile ? data.tracks[0] : data).language).toBe("en");
          expect(response.redirected).toBe(false);
          const schemaText = html.match(
            /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/,
          )?.[1];
          expect(schemaText).toBeTruthy();
          expect(schemaText).not.toContain("<");
          const schema = JSON.parse(schemaText!);
          const url = "https://startodel.example" + prefix + canonicalPath;
          expect(schema).toMatchObject({ "@context": "https://schema.org", url });
          if (profile) {
            expect(schema).toMatchObject({
              "@type": "ProfilePage",
              mainEntity: { "@type": "Person", name: author.name },
            });
          } else if (suffix === path) {
            expect(schema).toMatchObject({
              "@type": "Course",
              name: track.title,
              inLanguage: "en",
              author: {
                "@type": "Person",
                name: author.name,
                url: `https://startodel.example/u/${authorHandle}`,
              },
              syllabusSections: [
                {
                  "@type": "Syllabus",
                  name: "Public topic",
                  hasPart: [
                    {
                      "@type": "LearningResource",
                      name: lesson.title,
                      url: url + "/lessons/" + lesson.id,
                    },
                  ],
                },
                {
                  "@type": "Syllabus",
                  name: "Source topic",
                  hasPart: [
                    {
                      "@type": "LearningResource",
                      name: sourceLesson.title,
                      url: url + "/lessons/" + sourceLesson.id,
                    },
                  ],
                },
              ],
            });
          } else {
            expect(schema).toMatchObject({
              "@type": "LearningResource",
              name: lesson.title,
              inLanguage: "en",
              isPartOf: {
                "@type": "Course",
                url: "https://startodel.example/t/" + track.slug,
              },
            });
          }
          const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? "";
          expect(html.match(/id="s-layer"/g)).toHaveLength(1);
          expect(html).toContain('class="s-site"');
          if (profile) expect(main).toContain('class="s-trackcard"');
          const htmlLang = prefix ? "ru" : "en";
          expect(html).toMatch(new RegExp('<html[^>]* lang="' + htmlLang + '"'));
          const messages = prefix ? ru : en;
          if (suffix === path) {
            expect(main).toMatch(/<h1\b[^>]*>Public curriculum<\/h1>/);
            expect(main).toContain(messages.public.cover.audience);
            expect(main).toContain("Pick one"); // The first Lesson's excerpt is in the server HTML.
            expect(main).toContain(track.audience);
            expect(main).toContain("s-part is-outline");
            expect(main).not.toMatch(/s-part__mastery|s-part__lock/);
            const syllabus = main.match(
              /<ol[^>]*class="s-public-programme"[^>]*>([\s\S]*?)<\/section>/,
            )?.[1];
            expect(syllabus).toContain(topic.summary);
            expect(syllabus).not.toContain(messages.topic.objectives);
            for (const objective of topic.objectives) expect(syllabus).not.toContain(objective);
            expect(syllabus!.match(/<details\b/g)).toHaveLength(2);
            expect(syllabus!.match(/<details\b[^>]*\sopen(?:[\s=>])/g)).toHaveLength(1);
            expect(syllabus!.includes('class="s-mastery ')).toBe(cookie === a);
            for (const item of [lesson, sourceLesson])
              expect(main).toContain('href="' + canonicalPath + "/lessons/" + item.id + '"');
            expect(html).toContain(
              `<title>${messages.public.trackTitle.replace("{title}", track.title)} · ${messages.brand}</title>`,
            );
            expect(html).toContain(messages.track.graph);
          }
          if (suffix.includes("/lessons/")) {
            expect(main).toContain('href="/t/' + track.slug + '?start=1"');
            expect(main).toContain(messages.public.startTrack);
            expect(main).toContain('class="s-block"');
            expect(main).toContain("Pick one");
            expect(main).toContain("Second");
            expect(main).not.toMatch(
              /s-quiz__feedback|s-exercise__solution|type="radio"|type="submit"/,
            );
            expect(html).toContain(messages.lesson.startPractice);
          }
        }
    }
    const upperId = await request("/t/" + track.slug + "/lessons/" + lesson.id.toUpperCase());
    expect(upperId.status).toBe(200);
    expectSocialHead(
      await upperId.text(),
      "/t/" + track.slug + "/lessons/" + lesson.id,
      "en",
      "article",
      "en_US",
    );
    const graph = await (await request(api)).json();
    expect(graph.audience).toBe(track.audience);
    expect(Object.keys(graph).sort()).toEqual([
      "audience",
      "author",
      "availableLanguages",
      "createdAt",
      "description",
      "edges",
      "language",
      "readingLanguage",
      "shownLanguage",
      "slug",
      "sources",
      "title",
      "topics",
      "translation",
      "updatedAt",
      "visibility",
      "visibleLanguages",
    ]);
    expect(graph.edges).toEqual([{ from: "public-topic", to: "reuse" }]);
    expect(graph.author).toEqual({
      login: authorHandle,
      name: author.name,
      avatarUrl: null,
      profileEnabled: true,
    });
    expect(graph.topics[0]).toEqual({
      slug: topic.slug,
      title: topic.title,
      summary: topic.summary,
      position: 0,
      originalLanguage: "en",
      translation: "original",
      lessons: [
        {
          id: lesson.id,
          title: lesson.title,
          summary: null,
          position: 0,
          originalLanguage: "en",
          translation: "original",
          translationLanguages: [],
          effort: { minutes: 2, questions: 1 },
        },
      ],
    });
    const publicLesson = await (await request(api + "/lessons/" + lesson.id)).json();
    expect(publicLesson.effort).toEqual(graph.topics[0].lessons[0].effort);
    expect(publicLesson.blocks).toEqual([
      {
        type: "quiz",
        id: "q",
        questions: [{ prompt: "Pick one", options: ["First", "Second"], lang: "en" }],
      },
    ]);
    for (const prefix of [
      `/api/public/${authorHandle}`,
      `/u/${authorHandle}`,
      `/ru/u/${authorHandle}`,
      "/t",
      "/ru/t",
      "/api/public/catalog/tracks",
    ]) {
      expect(
        (await request(prefix + "/" + track.slug + "/lessons/" + privateLesson.id)).status,
      ).toBe(404);
      const missing = await request(prefix + "/" + absentSlug),
        inaccessible = await request(prefix + "/" + hidden.slug);
      expect(missing.status).toBe(404);
      expect(inaccessible.status).toBe(404);
      const body = await missing.text();
      expect(await inaccessible.text()).toBe(body);
      if (!prefix.startsWith("/api/")) {
        const english = !prefix.startsWith("/ru/");
        const {
          common: { notFound: title },
          brand,
        } = english ? en : ru;
        expect(body).toContain(`<h1 class="s-title">${title}</h1>`);
        expect(body).toContain(`<title>${title} · ${brand}</title>`);
        expect(body).toContain('<meta name="robots" content="noindex"');
        expectNoLanding(body);
        expect(body).toContain(`<a class="s-link" href="${english ? "/" : "/ru"}">${brand}</a>`);
        expect(body).toContain('<link rel="stylesheet" href="/error-assets/page.css">');
        expect(body).toMatch(/<body class="s-root">\s*<div class="s-page s-stack"/);
        expectIconLinks(body);
      }
    }
  });
  function headerSignIn(html: string, label: string) {
    const header = html.match(/<header\b[^>]*\bs-site\b[^>]*>[\s\S]*?<\/header>/)?.[0];
    expect(header, label).toBeTruthy();
    const href = [...header!.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)].find(
      ([, , inner]) => inner?.includes(label),
    )?.[1];
    expect(href, label).toBeTruthy();
    return new URL(href!.replaceAll("&amp;", "&"), "https://startodel.example");
  }

  async function githubSignIn(returnTo: string | undefined, code: string) {
    const start = await request(
      "/auth/github" + (returnTo ? "?" + new URLSearchParams({ returnTo }) : ""),
    );
    expect(start.status).toBe(302);
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    expect(state).toBeTruthy();
    const callback = await request(
      "/auth/github?" +
        new URLSearchParams({ code, state: state!, returnTo: "https://evil.example" }),
      cookieHeader(start),
    );
    expect(callback.status).toBe(302);
    return {
      location: callback.headers.get("location"),
      session: readCookie(callback, "nuxt-auth-session"),
    };
  }

  test("private product entries resume the exact path without creating a Board or an Enrollment", async () => {
    const { origin } = env();
    const id = "019b0000-0000-7000-8000-000000000001";
    for (const prefix of ["", "/ru"]) {
      const language = prefix ? ru : en;
      const signed = await githubSignIn(prefix + "/boards", "other-steps");
      expect(signed.location).toBe(prefix + "/boards");
      const before = await (await request("/api/boards", signed.session)).json();
      for (const path of ["/app", "/dashboard", "/boards", "/boards/" + id]) {
        const destination = prefix + path;
        const guest = await requestPage(destination + "?tracking=discard");
        expect(guest.status, destination).toBe(302);
        expect(guest.headers.get("cache-control")).toBe("private, no-store");
        const signIn = new URL(guest.headers.get("location")!, origin);
        expect(signIn.pathname).toBe(prefix + "/signin");
        expect([...signIn.searchParams]).toEqual([["returnTo", destination]]);
        const resumed = await requestPage(signIn.pathname + signIn.search, signed.session);
        expect(resumed.headers.get("location")).toBe(destination);
      }
      const invalid = await requestPage(
        prefix + "/signin?returnTo=%2F%2Fexample.test",
        signed.session,
      );
      expect(invalid.headers.get("location")).toBe(prefix + "/app");
      const hub = await requestPage(prefix + "/app", signed.session);
      expect(hub.status).toBe(200);
      expect(hub.headers.get("cache-control")).toBe("private, no-store");
      const html = await hub.text();
      expect(html).toContain(language.platformEntry.title);
      expect(html).toContain('href="' + prefix + '/boards"');
      expect(html).toContain('href="' + prefix + '/dashboard"');
      expect(html).not.toContain(language.homeStart.connectTitle);
      expect((await requestPage(prefix + "/boards", signed.session)).status).toBe(200);
      expect((await requestPage(prefix + "/boards/" + id, signed.session)).status).toBe(404);
      expect(await (await request("/api/boards", signed.session)).json()).toEqual(before);
      expect(await (await request("/api/tracks", signed.session)).json()).toEqual([]);
    }
  });

  test("header Sign in on a shared Track or Lesson returns there without enrolling", async () => {
    const { owner, db, track, sourceLesson, page } = await curriculum();
    await owner.setTrackVisibility(track.id, "public", true);
    const lessonPath = page + "/lessons/" + sourceLesson.id;
    onTestFinished(async () => {
      await db.$client.query("delete from users where login = any($1::text[])", [
        ["practice-reader", "other-steps"],
      ]);
    });

    const trackHtml = await (await requestPage(page)).text();
    const lessonHtml = await (await requestPage(lessonPath)).text();
    expect(headerSignIn(trackHtml, en.nav.signIn).searchParams.get("returnTo")).toBe(page);
    expect(headerSignIn(lessonHtml, en.nav.signIn).searchParams.get("returnTo")).toBe(lessonPath);
    for (const href of [...trackHtml.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)]
      .filter(([, , inner]) => inner?.includes(en.public.startTrack))
      .map(([, href]) => href!.replaceAll("&amp;", "&"))) {
      const url = new URL(href, "https://startodel.example");
      expect(url.pathname).toBe("/signin");
      expect(url.searchParams.get("returnTo")).toBe(page + "?start=1");
    }
    expect(lessonHtml).toContain('href="' + page + '?start=1"');
    for (const tagged of [lessonPath + "?utm=share", lessonPath + "?start=1"]) {
      const html = await (await requestPage(tagged)).text();
      expect(headerSignIn(html, en.nav.signIn).searchParams.get("returnTo")).toBe(lessonPath);
    }
    const taggedTrack = await (await requestPage(page + "?utm=share")).text();
    expect(headerSignIn(taggedTrack, en.nav.signIn).searchParams.get("returnTo")).toBe(page);

    const ruSlug = fixtureIdentity("return-ru");
    const ruTrack = await owner.createTrack({
      slug: ruSlug,
      title: "Возврат",
      language: "ru",
      description: "Куда вернуться после входа.",
    });
    const ruTopic = await owner.upsertTopic({
      slug: "return-topic",
      title: "Тема",
      language: "ru",
    });
    await owner.attachTopics(ruTrack.id, [ruTopic.slug]);
    await owner.createLesson({
      topicId: ruTopic.id,
      title: "Первый урок",
      blocks: [{ type: "theory", id: "first", markdown: "Сначала это." }],
    });
    const later = (await owner.createLesson({
      topicId: ruTopic.id,
      title: "Поздний урок",
      blocks: [{ type: "theory", id: "later", markdown: "Потом это." }],
    }))!;
    await owner.setTrackVisibility(ruTrack.id, "public", true);
    const ruLesson = "/ru/t/" + ruSlug + "/lessons/" + later.id;
    const ruHtml = await (await requestPage(ruLesson)).text();
    const ruSignIn = headerSignIn(ruHtml, ru.nav.signIn);
    expect(ruSignIn.pathname).toBe("/ru/signin");
    expect(ruSignIn.searchParams.get("returnTo")).toBe(ruLesson);
    expect(ruHtml).toContain('href="/ru/t/' + ruSlug + '?start=1"');

    for (const [path, label, signInPath] of [
      ["/", en.nav.signIn, "/signin"],
      ["/ru", ru.nav.signIn, "/ru/signin"],
      ["/terms", en.nav.signIn, "/signin"],
    ] as const) {
      const link = headerSignIn(await (await requestPage(path)).text(), label);
      expect(link.pathname, path).toBe(signInPath);
      expect(link.searchParams.has("returnTo"), path).toBe(false);
    }

    for (const bad of [
      "https://example.test/t/node?start=1",
      "//example.test",
      "/\\example.test",
      "/t/../dashboard",
      lessonPath + "?next=//example.test",
      "/t/" + track.slug + "/lessons/not-a-uuid",
    ])
      expect((await githubSignIn(bad, "other-steps")).location, bad).toBe("/app");
    expect((await githubSignIn(undefined, "other-steps")).location).toBe("/app");

    const signed = await githubSignIn(lessonPath, "practice-reader");
    expect(signed.location).toBe(lessonPath);
    const me = await (await request("/api/me", signed.session)).json();
    const returned = await requestPage(lessonPath, signed.session);
    expect(returned.status).toBe(200);
    expect(returned.headers.get("location")).toBeNull();
    const returnedHtml = await returned.text();
    expect(returnedHtml).toContain(sourceLesson.title);
    expect(returnedHtml).toContain(en.public.startTrack);
    expect(await (await request("/api/tracks", signed.session)).json()).toEqual([]);
    expect(
      (
        await db.$client.query("select read_at from lesson_progress where user_id = $1", [
          me.user.id,
        ])
      ).rows,
    ).toEqual([]);
  });

  test.runIf(!!chromePath())(
    "header Sign in opens that Lesson, and Start Track still opens the first Lesson",
    async () => {
      const { owner, db, track, lesson, sourceLesson, page, origin } = await curriculum();
      await owner.setTrackVisibility(track.id, "public", true);
      const lessonPath = page + "/lessons/" + sourceLesson.id;
      onTestFinished(async () => {
        await db.$client.query("delete from users where login = any($1::text[])", [
          ["steps", "step-calendar"],
        ]);
      });
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const context = await browser.newContext();
        const view = await context.newPage();
        const visit = async (target: string) => {
          await view.goto(origin + target);
          await view.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        };
        const finishGitHub = async (code: string) => {
          const github = await view
            .getByRole("link", { name: en.login.signIn })
            .getAttribute("href");
          const start = await view.request.get(origin + github!, { maxRedirects: 0 });
          const state = new URL(start.headers().location!).searchParams.get("state")!;
          const callback = await view.request.get(
            origin +
              "/auth/github?" +
              new URLSearchParams({ code, state, returnTo: "https://evil.example" }),
            { maxRedirects: 0 },
          );
          return callback.headers().location!;
        };

        await visit(lessonPath);
        await view
          .locator("header.s-site")
          .getByRole("link", { name: en.nav.signIn, exact: true })
          .click();
        await view.waitForURL((url) => url.pathname === "/signin");
        expect(new URL(view.url()).searchParams.get("returnTo")).toBe(lessonPath);
        const returned = await finishGitHub("steps");
        expect(returned).toBe(lessonPath);
        await visit(returned);
        expect(new URL(view.url()).pathname).toBe(lessonPath);
        await view.getByRole("heading", { name: sourceLesson.title, exact: true }).waitFor();
        expect(await (await view.request.get(origin + "/api/tracks")).json()).toEqual([]);
        const me = await (await view.request.get(origin + "/api/me")).json();
        expect(
          (
            await db.$client.query("select read_at from lesson_progress where user_id = $1", [
              me.user.id,
            ])
          ).rows,
        ).toEqual([]);

        await context.clearCookies();
        await visit(page);
        await view.getByRole("link", { name: en.public.startTrack }).first().click();
        await view.waitForURL((url) => url.pathname === "/signin");
        expect(new URL(view.url()).searchParams.get("returnTo")).toBe(page + "?start=1");
        const started = await finishGitHub("step-calendar");
        expect(started).toBe(page + "?start=1");
        await visit(started);
        await view.waitForURL((url) => url.pathname === "/lessons/" + lesson.id);
        const enrolled = await (await view.request.get(origin + "/api/tracks")).json();
        expect(enrolled).toHaveLength(1);
        expect(new URL(view.url()).searchParams.get("track")).toBe(enrolled[0].slug);
      } finally {
        await browser.close();
      }
    },
    45_000,
  );

  test.runIf(!!chromePath())(
    "Start track resumes after sign-in and onboarding and opens the learner's Lesson",
    async () => {
      const { owner, recipient, track, lesson, page: path, origin, b } = await curriculum();
      await owner.setTrackVisibility(track.id, "public", true);
      const intent = path + "?start=1";
      const guest = await requestPage(intent);
      expect(guest.status).toBe(302);
      const signIn = new URL(guest.headers.get("location")!, origin);
      expect(signIn.pathname).toBe("/signin");
      expect(signIn.searchParams.get("returnTo")).toBe(intent);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const visit = async (target: string) => {
          await page.goto(origin + target);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        };
        await visit(path);
        // The cover and the last chapter hold the same action.
        const actions = page.getByRole("link", { name: en.public.startTrack });
        expect(await actions.count()).toBe(2);
        expect(await actions.last().getAttribute("href")).toBe(
          await actions.first().getAttribute("href"),
        );
        await page.locator("#topic-public-topic").getByRole("link").click();
        await page
          .locator(".lesson__end")
          .getByRole("link", { name: en.public.startTrack })
          .click();
        await page.waitForURL((url) => url.pathname === "/signin");
        expect(new URL(page.url()).searchParams.get("returnTo")).toBe(intent);
        const github = await page.getByRole("link", { name: en.login.signIn }).getAttribute("href");
        const start = await page.request.get(origin + github, { maxRedirects: 0 });
        const state = new URL(start.headers().location!).searchParams.get("state")!;
        const callback = await page.request.get(
          origin + "/auth/github?" + new URLSearchParams({ code: "reader-member", state }),
          { maxRedirects: 0 },
        );
        expect(callback.headers().location).toBe(intent);
        await visit(callback.headers().location!);
        await page.waitForURL((url) => url.pathname.startsWith("/lessons/"));
        const [started] = await recipient.listTracks();
        const sourceTopic = await owner.getTopicBySlug("public-topic");
        const [first] = await recipient.listLessonSummaries(sourceTopic!.id);
        expect(first!.id).toBe(lesson.id);
        const expected = "/lessons/" + first!.id;
        expect(new URL(page.url()).pathname).toBe(expected);
        expect(new URL(page.url()).searchParams.get("track")).toBe(started!.slug);

        expect(await recipient.getProfile()).toMatchObject({
          goals: [],
          stack: [],
          experience: null,
          onboardedAt: null,
        });
        expect(await (await request("/api/next-step", b)).json()).toMatchObject({
          state: { onboarded: false, tracks: 1 },
          lessonId: first!.id,
        });
        await visit("/dashboard");
        const connect = page.getByRole("link", { name: en.dashboard.connect, exact: true });
        expect(await connect.getAttribute("href")).toBe("/settings/connect?from=learning");
        await page.getByRole("button", { name: en.dashboard.hideAgentOffer, exact: true }).click();
        await visit("/dashboard");
        expect(await connect.count()).toBe(0);
        await visit("/settings");
        expect(
          await page
            .locator("#connections")
            .getByRole("link", { name: en.dashboard.connect })
            .getAttribute("href"),
        ).toBe("/settings/connect");

        await recipient.markLessonRead(first!.id);
        const anchor = await recipient.getTopicBySlug("public-topic");
        await recipient.setMastery(anchor!.id, 2, "Ready to continue");
        const nextTopic = await owner.getTopicBySlug("reuse");
        const [next] = await recipient.listLessonSummaries(nextTopic!.id);
        await visit(path);
        expect(
          await page.locator("#topic-public-topic .s-mastery").getAttribute("aria-label"),
        ).toBe(en.ui.mastery.replace("{level}", "2").replace("{name}", en.mastery.level2));
        await page.getByRole("link", { name: en.public.openTrack }).first().click();
        await page.waitForURL((url) => url.pathname === "/lessons/" + next!.id);
        await visit(path);
        await page.locator("#topic-public-topic").getByRole("link").click();
        await page.waitForURL(origin + expected + "?track=" + started!.slug);
        expect(await recipient.listTracks()).toHaveLength(1);

        // Start again as an onboarded learner who has left the Track.
        expect(await recipient.leaveTrack(started!.id)).toMatchObject({ leftAt: expect.any(Date) });
        await visit(path);
        await page.locator("#start").getByRole("button", { name: en.public.startTrack }).click();
        await page.waitForURL((url) => url.pathname === "/lessons/" + next!.id);
        expect(await (await request("/api/tracks", b)).json()).toHaveLength(1);
      } finally {
        await browser.close();
      }
    },
    45_000,
  );

  test.runIf(!!chromePath())(
    "a guest opening a cover from a profile fetches only the first Lesson excerpt",
    async () => {
      const { owner, track, lesson, origin, authorHandle } = await curriculum();
      await owner.setTrackVisibility(track.id, "public", true);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const lessons: string[] = [];
        const prefix = "/api/public/catalog/tracks/" + track.slug + "/lessons/";
        page.on("request", (req) => {
          const path = new URL(req.url()).pathname;
          if (path.startsWith(prefix)) lessons.push(path);
        });
        await page.goto(origin + "/u/" + authorHandle);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await page.getByRole("link", { name: track.title, exact: true }).first().click();
        await page.locator(".s-public-lesson__title").waitFor();
        expect(await page.locator(".s-public-lesson__title").textContent()).toBe(lesson.title);
        expect(lessons).toEqual([prefix + lesson.id + "/peek"]);
      } finally {
        await browser.close();
      }
    },
  );

  test.runIf(!!chromePath())(
    "the Public Track shares its canonical URL from a menu, and from the share sheet where there is one",
    async () => {
      const { owner, track, page: path, origin } = await curriculum();
      await owner.setTrackVisibility(track.id, "public", true);
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const context = await browser.newContext();
        await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
        // Each page decides whether the browser has a share sheet, and what the sheet does.
        const open = async (target: string, sheet: "none" | "opens" | "fails", words = en) => {
          const page = await context.newPage();
          await page.addInitScript((mode) => {
            const shared: unknown[] = [];
            Object.assign(window, { shared });
            Object.assign(navigator, {
              canShare: () => true,
              share:
                mode === "none"
                  ? undefined
                  : async (data: unknown) => {
                      shared.push(data);
                      if (mode === "fails") throw new DOMException("blocked", "NotAllowedError");
                    },
            });
          }, sheet);
          await page.goto(origin + target);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
          const share = page
            .locator(".s-cover")
            .getByRole("button", { name: words.share.label, exact: true });
          const menu = page.getByRole("menu");
          const items = async () =>
            (await menu.getByRole("menuitem").allTextContents()).map((text) => text.trim());
          const item = (name: string) => menu.getByRole("menuitem", { name });
          const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
          return { page, share, menu, items, item, canonical };
        };
        const ways = (words: typeof en) => [
          words.share.copyLink,
          words.share.telegram,
          words.share.x,
          words.share.copyText,
        ];

        const { page, share, menu, items, item, canonical } = await open(path, "none");
        const url = "https://startodel.example" + path;
        expect(canonical).toBe(url);
        // Focus comes back to the button a moment after the menu has gone.
        const focused = () => share.evaluate((el) => el === document.activeElement);
        // One action stays primary: the share control is a labelled button that opens a menu.
        expect(await share.getAttribute("aria-haspopup")).toBe("menu");
        expect(await share.getAttribute("class")).not.toContain("primary");
        await share.click();
        expect(await items()).toEqual(ways(en));
        const text = track.title + "\nA free Track on Startodel: 2 Topics, 2 Lessons";
        for (const [name, target] of [
          [en.share.telegram, "https://t.me/share/url"],
          [en.share.x, "https://x.com/intent/post"],
        ] as const) {
          const link = item(name);
          const href = new URL((await link.getAttribute("href"))!);
          expect(href.origin + href.pathname).toBe(target);
          expect(href.searchParams.get("url")).toBe(url);
          expect(href.searchParams.get("text")!.replace(/, ≈ [\d.]+ (min|h)$/, "")).toBe(text);
          expect(await link.getAttribute("target")).toBe("_blank");
          expect(await link.getAttribute("rel")).toBe("noopener noreferrer");
          expect(await link.getByRole("img", { name: en.ui.newTab }).count()).toBe(1);
        }
        const line = new URL(
          (await item(en.share.telegram).getAttribute("href"))!,
        ).searchParams.get("text")!;
        // Escape closes the menu and returns to the button, and a press outside closes it too.
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "detached" });
        await expect.poll(focused).toBe(true);
        await share.click();
        await item(en.share.copyLink).hover();
        await page.mouse.click(4, 4);
        await menu.waitFor({ state: "hidden" });
        await expect.poll(focused).toBe(true);
        // The keyboard opens the menu on its first item, which copies the link and says so.
        await page.keyboard.press("Enter");
        await item(en.share.copyLink).and(page.locator(":focus")).waitFor();
        await page.keyboard.press("Enter");
        await page.locator(".s-toast").filter({ hasText: en.share.linkCopied }).waitFor();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
        await expect.poll(focused).toBe(true);
        await share.click();
        await item(en.share.copyText).click();
        await page.locator(".s-toast").filter({ hasText: en.share.textCopied }).waitFor();
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(line + "\n" + url);
        // A clipboard that refuses leaves the text on the page to copy by hand.
        await page.evaluate(() => {
          navigator.clipboard.writeText = () => Promise.reject(new Error("refused"));
        });
        await share.click();
        await item(en.share.copyLink).click();
        const failed = page.locator(".s-toast").filter({ hasText: en.share.copyFailed });
        await failed.waitFor();
        expect(await failed.innerText()).toContain(url);
        await page.close();

        // A browser with a share sheet gets it as the last way, with the same words and link.
        const sheet = await open(path, "opens");
        await sheet.share.click();
        expect(await sheet.items()).toEqual([...ways(en), en.share.more]);
        await sheet.item(en.share.more).click();
        await sheet.menu.waitFor({ state: "detached" });
        expect(await sheet.page.evaluate("window.shared")).toEqual([
          { title: track.title, text: line, url },
        ]);
        await sheet.page.close();

        // A sheet that does not open leaves the menu, which comes back without it.
        const broken = await open(path, "fails");
        await broken.share.click();
        await broken.item(en.share.more).click();
        await broken.page.waitForFunction("window.shared.length === 1");
        await broken.menu.waitFor();
        expect(await broken.items()).toEqual(ways(en));
        await broken.page.close();

        // A Russian Track shares its own canonical URL in Russian words.
        const original = await owner.createTrack({
          title: "Русский трек",
          slug: fixtureIdentity("original"),
          language: "ru",
        });
        const subject = await owner.upsertTopic({ slug: "tema", title: "Тема", language: "ru" });
        await owner.attachTopics(original.id, [subject.slug]);
        await owner.createLesson({
          topicId: subject.id,
          title: "Русский урок",
          blocks: [{ type: "theory", markdown: "Текст урока." }],
        });
        await owner.setTrackVisibility(original.id, "public", true);
        const russian = await open("/ru/t/" + original.slug, "none", ru);
        expect(russian.canonical).toBe("https://startodel.example/ru/t/" + original.slug);
        await russian.share.click();
        expect(await russian.items()).toEqual(ways(ru));
        const telegram = new URL((await russian.item(ru.share.telegram).getAttribute("href"))!);
        expect(telegram.searchParams.get("url")).toBe(russian.canonical);
        expect(telegram.searchParams.get("text")).toMatch(
          /^Русский трек\nБесплатный трек на Startodel: 1 тема, 1 урок(, ≈ [\d,]+ (мин|ч))?$/,
        );
      } finally {
        await browser.close();
      }
    },
    45_000,
  );

  test("a learner studies the current author Lesson after unpublishing, leaves and resumes", async () => {
    const { owner, recipient, track, lesson, privateLesson, a, b, api, enroll } =
      await curriculum();
    await owner.setTrackVisibility(track.id, "public", true);
    const started = await enroll(b);
    expect(started.status).toBe(201);
    const enrollment = await started.json();
    expect(enrollment).toMatchObject({ trackId: track.id, lessonId: lesson.id });
    const repeated = await enroll(b);
    expect(repeated.status).toBe(200);
    expect((await repeated.json()).id).toBe(enrollment.id);
    await owner.updateLesson(lesson.id, { title: "Revised Lesson" });
    await owner.setTrackVisibility(track.id, "private");
    expect((await request(api)).status).toBe(404);
    expect(await (await request("/api/lessons/" + lesson.id, b)).json()).toMatchObject({
      lesson: { id: lesson.id, title: "Revised Lesson" },
    });
    expect((await request("/api/lessons/" + privateLesson.id, b)).status).toBe(404);
    await recipient.markLessonRead(lesson.id);
    const leave = "/api/tracks/" + track.id + "/leave";
    expect((await request(leave, a, "POST")).status).toBe(404);
    expect((await request(leave, b, "POST")).status).toBe(200);
    expect((await request("/api/lessons/" + lesson.id, b)).status).toBe(404);
    await owner.setTrackVisibility(track.id, "public");
    expect((await (await enroll(b)).json()).id).toBe(enrollment.id);
    expect((await recipient.getLessonDetails(lesson.id))?.readAt).toBeInstanceOf(Date);
  });
  test.runIf(!!chromePath())(
    "a learner leaves an enrolled Track after confirming, and Start track resumes it",
    async () => {
      const { owner, recipient, track, origin, b, enroll } = await curriculum();
      await owner.setTrackVisibility(track.id, "public", true);
      await recipient.updateProfile({ onboardedAt: new Date() });
      const enrollment = await (await enroll(b)).json();
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = b.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        for (const [prefix, messages] of [
          ["", en],
          ["/ru", ru],
        ] as const) {
          await page.goto(origin + prefix + "/tracks/" + track.slug);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
          const dialog = page.getByRole("dialog");
          const confirm = async () => {
            await page.getByRole("button", { name: messages.track.actions }).click();
            await page.getByRole("menuitem", { name: messages.track.leave }).click();
            await dialog.getByText(messages.track.leaveTitle, { exact: true }).waitFor();
          };
          await confirm();
          await dialog.getByRole("button", { name: messages.common.cancel }).click();
          await dialog.waitFor({ state: "hidden" });
          expect((await request("/api/tracks/" + track.id, b)).status).toBe(200);
          await confirm();
          await dialog.getByRole("button", { name: messages.track.leave }).click();
          await page.waitForURL((url) => url.pathname === prefix + "/dashboard");
          expect((await request("/api/tracks/" + track.id, b)).status).toBe(404);
          expect((await (await enroll(b)).json()).id).toBe(enrollment.id);
        }
      } finally {
        await browser.close();
      }
    },
    45_000,
  );
  test("legal language follows the URL, including permanent redirects for legacy links", async () => {
    const { origin } = env();
    for (const name of ["terms", "rules"] as const) {
      for (const lang of ["ru", "en"] as const) {
        const prefix = lang === "ru" ? "/ru" : "";
        const path = prefix + "/" + name;
        const redirect = await request("/" + name + "?lang=" + lang);
        expect(redirect.status).toBe(301);
        expect(redirect.headers.get("location")).toBe(path);
        const res = await fetch(origin + path, {
          headers: { "accept-language": lang === "ru" ? "en" : "ru" },
        });
        expect(res.status).toBe(200);
        const html = await res.text();
        expectSocialHead(html, "/" + name, lang);
        const { title, version, body } = legal[name][lang];
        expect(html.match(/id="s-layer"/g)).toHaveLength(1);
        expect(html).toContain(version);
        for (const [, heading] of body.matchAll(/^## (.+)$/gm)) {
          expect(html).toContain(heading + "</h2>");
        }
        expect(html).toContain(`<title>${title} · ${(lang === "ru" ? ru : en).brand}</title>`);
        expect(html).toContain('name="description"');
        expect(html).toContain('lang="' + lang + '"');
        for (const legal of ["terms", "rules"])
          expect(html).toContain('href="' + prefix + "/" + legal + '"');
        const footer =
          html.match(/<footer\b[^>]*class="s-footer"[^>]*>([\s\S]*?)<\/footer>/)?.[1] ?? "";
        const messages = lang === "ru" ? ru : en;
        expect(footer).toContain(messages.legal.operator);
        expect(footer).toContain(messages.ui.licence);
        expect(footer).toContain('href="mailto:abuse@startodel.com"');
        expect(html).not.toContain("PENDING LEGAL REVIEW");
      }
    }
  });
  test("robots and sitemap describe both locales on the public origin", async () => {
    const robots = await (await request("/robots.txt")).text();
    const sitemap = await (await request("/sitemap.xml")).text();
    for (const prefix of ["", "/ru"]) {
      for (const path of ["/t/", "/u/", "/terms", "/privacy", "/rules", "/overlay"])
        expect(robots).toContain("Allow: " + prefix + path);
      for (const path of [
        "/api/",
        "/app",
        "/dashboard",
        "/settings",
        "/onboarding",
        "/grills",
        "/reviews",
        "/progress",
        "/tracks/",
        "/lessons/",
        "/topics/",
      ]) {
        expect(robots).toContain("Disallow: " + prefix + path);
      }
      expect(sitemap).toContain("<loc>https://startodel.example" + (prefix || "/") + "</loc>");
      for (const path of ["/login", "/app", "/dashboard"])
        expect(sitemap).not.toContain(prefix + path + "</loc>");
      for (const path of ["/terms", "/privacy", "/rules", "/overlay"]) {
        expect(sitemap).toContain("<loc>https://startodel.example" + prefix + path + "</loc>");
      }
      expect(robots).not.toContain(prefix + "/story");
      expect(sitemap).not.toContain(prefix + "/story");
    }
    expect(sitemap).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    for (const [lang, prefix] of [
      ["ru", "/ru"],
      ["en", ""],
      ["x-default", ""],
    ])
      expect(sitemap).toContain(
        'hreflang="' + lang + '" href="https://startodel.example' + prefix + '/terms"',
      );
    expect(robots).not.toContain(": /en");
    expect(sitemap).not.toContain("https://startodel.example/en");
    expect(robots).toContain("Sitemap: https://startodel.example/sitemap.xml");
  });

  test("a Track with a third Primary Language gains an English URL when its Translation is visible", async () => {
    const { owner, track, page } = await curriculum();
    await owner.updateTrack(track.id, { language: "pt-br" });
    await owner.setTrackVisibility(track.id, "public", true);
    for (const path of [page, "/ru" + page]) expect((await requestPage(path)).status).toBe(404);
    await owner.updateTrack(track.id, {
      availableLanguages: ["pt-br", "en"],
      translation: {
        language: "en",
        title: "Translated Track",
        description: "Translated overview",
      },
    });
    const english = await requestPage(page);
    expect(english.status).toBe(200);
    expect(await english.text()).toMatch(/<h1[^>]*>Translated Track<\/h1>/);
    const russian = await requestPage("/ru" + page);
    expect(russian.status).toBe(302);
    expect(russian.headers.get("location")).toBe(page);
  });

  test("public Tracks use one slug per Visible Language, with canonical and sitemap to match", async () => {
    const { authorHandle, readerHandle, owner, b, enroll } = await curriculum();
    const bilingual = await owner.createTrack({
      slug: fixtureIdentity("bilingual"),
      title: "Public curriculum",
      language: "en",
      description: "How the course is built.",
    });
    await owner.updateTrack(bilingual.id, {
      translation: {
        language: "ru",
        title: "Публичная программа",
        description: "Как устроен курс.",
      },
    });
    const topic = await owner.upsertTopic({
      slug: "visible-topic",
      title: "Visible topic",
      language: "en",
    });
    await owner.updateTopic(topic.id, {
      language: "ru",
      title: "Видимая тема",
      summary: "Кратко.",
    });
    await owner.attachTopics(bilingual.id, [topic.slug]);
    const translated = (await owner.createLesson({
      topicId: topic.id,
      title: "Original lesson",
      blocks: [{ type: "theory", id: "body", markdown: "The original explanation." }],
    }))!;
    await owner.updateLesson(
      translated.id,
      {
        title: "Переведённый урок",
        summary: "Кратко.",
        blocks: [{ id: "body", type: "theory", markdown: "Переведённое объяснение." }],
      },
      "ru",
    );
    await owner.updateLesson(translated.id, { title: "Original lesson revised" });
    const missing = (await owner.createLesson({
      topicId: topic.id,
      title: "Untranslated lesson",
      blocks: [{ type: "theory", id: "only", markdown: "Only in English." }],
    }))!;
    await owner.setTrackVisibility(bilingual.id, "public", true);

    const russian = await owner.createTrack({
      slug: fixtureIdentity("russian"),
      title: "Только русский",
      language: "ru",
      description: "Оригинал.",
    });
    const ruTopic = await owner.upsertTopic({ slug: "tolko", title: "Тема", language: "ru" });
    await owner.attachTopics(russian.id, [ruTopic.slug]);
    const ruLesson = (await owner.createLesson({
      topicId: ruTopic.id,
      title: "Русский урок",
      blocks: [{ type: "theory", markdown: "Текст урока." }],
    }))!;
    // An Available Language with an incomplete Track Translation has no public URL yet.
    await owner.updateTrack(russian.id, {
      availableLanguages: ["ru", "en"],
      translation: { language: "en", title: "Work in progress" },
    });
    await owner.setTrackVisibility(russian.id, "public", true);

    const origin = "https://startodel.example";
    const trackPath = "/t/" + bilingual.slug;
    const ruTrack = "/ru" + trackPath;
    const stalePath = trackPath + "/lessons/" + translated.id;
    const missingPath = trackPath + "/lessons/" + missing.id;
    const onlyPath = "/t/" + russian.slug;
    const onlyRu = "/ru" + onlyPath;

    function canonical(html: string) {
      return html.match(/<link[^>]*rel="canonical"[^>]*>/)?.[0] ?? "";
    }
    function alternate(html: string, lang: string) {
      return html.match(new RegExp('<link[^>]*hreflang="' + lang + '"[^>]*>'))?.[0] ?? "";
    }
    async function expectPermanentRedirect(from: string, to: string) {
      const query = "?ref=old&tag=a%20b&tag=c";
      for (const method of ["GET", "HEAD"]) {
        const res = await request(from + query, "", method);
        expect(res.status, from).toBe(301);
        expect(res.headers.get("location"), from).toBe(to + query);
      }
    }
    async function expectUnofferedRussian() {
      const sitemap = await (await request("/sitemap.xml")).text();
      for (const path of [trackPath, stalePath]) {
        const response = await requestPage("/ru" + path);
        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe(path);
        expect(sitemap).toContain("<loc>" + origin + path + "</loc>");
        expect(sitemap).not.toContain(origin + "/ru" + path);
      }
    }

    await expectUnofferedRussian();
    for (const path of [trackPath, stalePath])
      await expectPermanentRedirect(path.replace("/t/", `/ru/u/${authorHandle}/`), path);
    await owner.updateTrack(bilingual.id, { availableLanguages: ["en", "ru"] });
    for (const [from, to] of [
      ["/ru/tracks/" + bilingual.slug, ruTrack],
      ["/ru/tracks/" + bilingual.slug + "/exercises", ruTrack],
      ["/ru/lessons/" + translated.id, "/ru" + stalePath],
      ["/ru/lessons/" + missing.id, missingPath],
      ["/tracks/" + russian.slug, onlyRu],
      ["/lessons/" + ruLesson.id, onlyRu + "/lessons/" + ruLesson.id],
      ["/tracks/" + bilingual.slug + "?language=ru&topic=private", ruTrack],
    ]) {
      const cabinet = await requestPage(from);
      expect(cabinet.status).toBe(302);
      expect(cabinet.headers.get("location")).toBe(to);
    }
    const enPage = await requestPage(trackPath);
    for (const path of [trackPath, stalePath]) {
      const alias = path.replace("/t/", `/u/${authorHandle}/`);
      for (const [from, to] of [
        [alias, path],
        ["/ru" + alias, "/ru" + path],
        ["/en" + alias, alias],
        ["/en" + path, path],
      ])
        await expectPermanentRedirect(from, to);
      expect((await requestPage(alias.replace(authorHandle, readerHandle))).status).toBe(404);
    }
    const ruPage = await requestPage(ruTrack);
    expect(enPage.status).toBe(200);
    expect(ruPage.status).toBe(200);
    expectPublicHtml(enPage);
    expectPublicHtml(ruPage);
    const enHtml = await enPage.text();
    const ruHtml = await ruPage.text();
    const copy = await (await enroll(b, bilingual.slug)).json();
    for (const [prefix, messages, trackHtml] of [
      ["", en, enHtml],
      ["/ru", ru, ruHtml],
    ] as const) {
      const lessonHtml = await (await requestPage(prefix + stalePath)).text();
      expect(lessonHtml).toContain('href="' + prefix + trackPath + '?start=1"');
      expect(lessonHtml).toContain(messages.public.startTrack);
      const workspace = await requestPage(prefix + stalePath, b);
      expect(workspace.status).toBe(302);
      expect(workspace.headers.get("location")).toBe(
        prefix + "/lessons/" + copy.lessonId + "?track=" + copy.slug,
      );
      for (const [html, path] of [
        [trackHtml, trackPath],
        [lessonHtml, stalePath],
      ] as const) {
        const url = origin + prefix + path;
        const footer =
          html.match(
            /<footer\b[^>]*class="[^"]*(?:public__colophon|lesson__end)[^"]*"[^>]*>([\s\S]*?)<\/footer>/,
          )?.[1] ?? "";
        expect(html).not.toContain(
          prefix ? "Startodel не проверяет содержимое" : "Startodel does not review the content",
        );
        expect(html).toContain('href="' + prefix + '/rules"');
        const href = footer.match(/href="(mailto:abuse@startodel\.com\?[^"]+)"/)?.[1] ?? "";
        expect(href).toContain(encodeURIComponent(url));
        const parameters = new URL(href.replaceAll("&amp;", "&")).searchParams;
        expect(parameters.get("subject")).toBe(messages.public.reportSubject.replace("{url}", url));
        expect(parameters.get("body")).toBe(messages.public.reportBody.replace("{url}", url));
        expect(footer).toContain(messages.public.report);
      }
    }
    expect(enHtml).toMatch(/<h1\b[^>]*>Public curriculum<\/h1>/);
    expect(ruHtml).toMatch(/<h1\b[^>]*>Публичная программа<\/h1>/);
    expect(ruHtml).toContain("Видимая тема");
    expect(ruHtml).toContain('href="' + missingPath + '"');
    expect(ruHtml).not.toContain('href="/ru' + missingPath + '"');
    for (const [html, self] of [
      [enHtml, origin + trackPath],
      [ruHtml, origin + ruTrack],
    ] as const) {
      expect(html).toContain('property="og:url" content="' + self + '"');
      expect(canonical(html)).toContain('href="' + self + '"');
      expect(html.match(/<link[^>]*rel="canonical"[^>]*>/g)).toHaveLength(1);
      expect(alternate(html, "en")).toContain('href="' + origin + trackPath + '"');
      expect(alternate(html, "ru")).toContain('href="' + origin + ruTrack + '"');
      expect(alternate(html, "x-default")).toContain('href="' + origin + trackPath + '"');
      expect(html).toContain('class="s-lang"');
    }
    expect(enHtml).toMatch(/<html[^>]* lang="en"/);
    expect(ruHtml).toMatch(/<html[^>]* lang="ru"/);

    const stale = await (await requestPage("/ru" + stalePath)).text();
    expect(stale).toContain("Переведённый урок");
    expect(stale).toContain(ru.reading.stale);
    expect(stale).toContain(ru.reading.original);
    expect(canonical(stale)).toContain('href="' + origin + "/ru" + stalePath + '"');
    expect(alternate(stale, "en")).toContain('href="' + origin + stalePath + '"');
    expect(alternate(stale, "ru")).toContain('href="' + origin + "/ru" + stalePath + '"');
    expect(stale).toMatch(/<html[^>]* lang="ru"/);

    await expectPermanentRedirect(
      missingPath.replace("/t/", `/ru/u/${authorHandle}/`),
      missingPath,
    );
    const untranslated = await requestPage("/ru" + missingPath);
    expect(untranslated.status).toBe(302);
    expect(untranslated.headers.get("location")).toBe(missingPath);
    expect((await requestPage("/ru" + missingPath, b)).headers.get("location")).toBe(missingPath);

    for (const path of [onlyPath, onlyPath + "/lessons/" + ruLesson.id]) {
      const alias = path.replace("/t/", `/u/${authorHandle}/`);
      for (const prefix of ["", "/ru"]) await expectPermanentRedirect(prefix + alias, "/ru" + path);
      const onlyEn = await requestPage(path);
      expect(onlyEn.status).toBe(302);
      expect(onlyEn.headers.get("location")).toBe("/ru" + path);
      const onlyRuPage = await requestPage("/ru" + path);
      expect(onlyRuPage.status).toBe(200);
      const html = await onlyRuPage.text();
      const href = 'href="' + origin + "/ru" + path + '"';
      expect(canonical(html)).toContain(href);
      expect(alternate(html, "ru")).toContain(href);
      expect(alternate(html, "x-default")).toContain(href);
      expect(alternate(html, "en")).toBe("");
      expect(html).toContain('property="og:locale" content="ru_RU"');
      expect(html).toContain('property="og:url" content="' + origin + "/ru" + path + '"');
      expect(html).toMatch(/<html[^>]* lang="ru"/);
    }
    const sitemap = await (await request("/sitemap.xml")).text();
    const locs = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
    expect(locs).toContain("<loc>" + origin + trackPath + "</loc>");
    expect(locs).toContain("<loc>" + origin + ruTrack + "</loc>");
    expect(locs).toContain("<loc>" + origin + stalePath + "</loc>");
    expect(locs).toContain("<loc>" + origin + "/ru" + stalePath + "</loc>");
    expect(locs).not.toContain("<loc>" + origin + "/ru" + missingPath + "</loc>");
    expect(locs).toContain("<loc>" + origin + missingPath + "</loc>");
    expect(locs).not.toContain("<loc>" + origin + onlyPath + "</loc>");
    expect(locs).toContain("<loc>" + origin + onlyRu + "</loc>");
    expect(locs).not.toContain("<loc>" + origin + onlyPath + "/lessons/" + ruLesson.id + "</loc>");
    expect(locs).toContain("<loc>" + origin + onlyRu + "/lessons/" + ruLesson.id + "</loc>");
    const trackEntry = sitemap
      .match(/<url>[\s\S]*?<\/url>/g)!
      .find((entry) => entry.includes("<loc>" + origin + trackPath + "</loc>"))!;
    expect(trackEntry).toContain('hreflang="ru" href="' + origin + ruTrack + '"');
    expect(trackEntry).toContain('hreflang="en" href="' + origin + trackPath + '"');
    expect(trackEntry).toContain('hreflang="x-default" href="' + origin + trackPath + '"');
    const onlyEntry = sitemap
      .match(/<url>[\s\S]*?<\/url>/g)!
      .find((entry) => entry.includes("<loc>" + origin + onlyRu + "</loc>"))!;
    expect(onlyEntry).toContain('hreflang="x-default" href="' + origin + onlyRu + '"');
    expect(sitemap).not.toContain(`/u/${authorHandle}/`);

    await owner.updateTrack(bilingual.id, { availableLanguages: ["en"] });
    await expectUnofferedRussian();
  });
}
