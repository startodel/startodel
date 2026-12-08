import { socketLesson } from "./publish-screenshots.mjs";
import { chromePath, chromium } from "./browser";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { readFile } from "node:fs/promises";
import { brandIconCacheControl, serverIconSizes } from "../shared/server-icons";
import { LEGAL_TERMS_VERSION } from "@startodel/core";
import { forUser, type Database } from "@startodel/db";
import { expect, onTestFinished, test } from "vite-plus/test";
import legal from "../app/utils/legal.generated.json";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity";

const publicHtmlCache = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";
const publicAssetCache = "public, max-age=300, stale-while-revalidate=3600";

function expectPublicHtml(response: Response) {
  expect(response.headers.get("cache-control")).toBe(publicHtmlCache);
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
  env: () => { db: Database; origin: string; featured: { slug: string; handle: string } },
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

  async function curriculum(authorLogin = "publisher", readerLogin = "forker") {
    const { db, origin } = env();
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
    const owner = forUser(db, author.id),
      recipient = forUser(db, reader.id);
    const authorHandle = fixtureIdentity("publisher");
    const readerHandle = fixtureIdentity("forker");
    await owner.updatePublicProfile({ handle: authorHandle });
    await recipient.updatePublicProfile({ handle: readerHandle });
    const track = await owner.createTrack({
      slug: fixtureIdentity("public-curriculum"),
      title: "Public curriculum",
      language: "en",
      sources: { docs: ["https://example.org/docs"] },
    });
    const hidden = await owner.createTrack({
      title: "Hidden-track-sentinel",
      slug: fixtureIdentity("hidden"),
    });
    const topic = await owner.upsertTopic({ slug: "public-topic", title: "Public topic" });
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
              options: ["First", "Second"],
              correctIndex: 1,
              explanation: "Hidden-explanation-sentinel",
              variants: [{ prompt: "Hidden-variant-sentinel" }],
            },
          ],
        },
        {
          type: "exercise",
          id: "e",
          prompt: "Implement it",
          solution: "Hidden-solution-sentinel",
          hints: ["Start small"],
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
    const fork = (cookie: string, slug = track.slug) =>
      request("/api/tracks/fork", cookie, "POST", { login: authorHandle, slug });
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
      fork,
    };
  }
  test("independent curriculum fixtures can publish the same Track title and resolve their own Lessons", async () => {
    const first = await curriculum();
    const second = await curriculum("mira", "lev");
    for (const fixture of [first, second]) {
      await fixture.owner.setTrackVisibility(fixture.track.id, true, true);
    }
    for (const { api, authorHandle, lesson } of [first, second]) {
      const response = await request(api + "/lessons/" + lesson.id);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id: lesson.id, login: authorHandle });
    }
  });
  test("the Lesson viewer resolves only the Session's copy of a published member Lesson", async () => {
    const { owner, track, lesson, privateLesson, a, b, fork } = await curriculum();
    const viewer = (cookie: string, slug = track.slug, id = lesson.id) =>
      request(`/api/tracks/${slug}/lessons/${id}/viewer`, cookie);
    expect((await viewer("")).status).toBe(401);
    expect((await viewer(a)).status).toBe(404);
    await owner.setTrackVisibility(track.id, true, true);
    expect((await viewer(b, absentSlug)).status).toBe(404);
    expect((await viewer(a, track.slug, privateLesson.id)).status).toBe(404);
    expect((await viewer(b, track.slug, "invalid")).status).toBe(404);
    expect(await (await viewer(a)).json()).toEqual({
      role: "owner",
      lessonId: lesson.id,
      trackSlug: track.slug,
    });
    const other = await signIn("lesson-viewer");
    const first = await (await fork(b)).json();
    expect(await (await viewer(other)).json()).toEqual({
      role: "learner",
      lessonId: null,
      trackSlug: null,
    });
    const second = await (await fork(other)).json();
    expect(second.lessonId).not.toBe(first.lessonId);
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
    await owner.setTrackVisibility(track.id, true, true);
    for (const prefix of ["", "/ru"]) {
      for (const [cabinet, canonical] of [
        ["/tracks/" + track.slug, page],
        ["/lessons/" + lesson.id, page + "/lessons/" + lesson.id],
      ]) {
        for (const cookie of ["", b]) {
          const response = await requestPage(
            prefix + cabinet + "?track=private&learner=private",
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
    await owner.setTrackVisibility(second.id, true, true);
    for (const member of [second.slug, second.id]) {
      const cabinet = "/lessons/" + lesson.id + "?track=" + member;
      const response = await requestPage(cabinet);
      expect(response.headers.get("location")).toBe("/t/" + second.slug + "/lessons/" + lesson.id);
    }
    expect((await requestPage("/lessons/" + lesson.id.toUpperCase(), a)).status).toBe(200);
  });
  test("copied Lesson links follow current Fork and source membership and publication", async () => {
    const { owner, recipient, lesson, track, a, b, page, fork } = await curriculum();
    await owner.setTrackVisibility(track.id, true, true);
    const copy = await (await fork(b)).json();
    const copiedLesson = (await recipient.getLesson(copy.lessonId))!;
    const extra = (await recipient.createLesson({
      topicId: copiedLesson.topicId,
      title: "Fork addition",
      blocks: [{ type: "theory", markdown: "An additional worked example." }],
    }))!;
    const cabinet = "/lessons/" + copiedLesson.id;
    const sourcePath = page + "/lessons/" + lesson.id;
    async function redirects(path: string, canonical: string) {
      for (const cookie of ["", a]) {
        const response = await requestPage(path, cookie);
        expect(response.status).toBe(302);
        expect(response.headers.get("location")).toBe(canonical);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
      }
    }
    async function unavailable(path: string) {
      const guest = await requestPage(path);
      expect(guest.status).toBe(302);
      expect(guest.headers.get("location")).toBe("/ru");
      expect((await requestPage(path, a)).status).toBe(404);
    }
    expect(copy.slug).toBe(track.slug);
    const collision = await requestPage("/tracks/" + copy.slug);
    expect(collision.status).toBe(302);
    expect(collision.headers.get("location")).toBe(page);
    expect((await requestPage("/tracks/" + copy.slug, b)).status).toBe(200);
    expect((await requestPage(cabinet, b)).status).toBe(200);
    expect((await requestPage(sourcePath, b)).headers.get("location")).toBe(
      cabinet + "?track=" + copy.slug,
    );
    await redirects(cabinet, sourcePath);
    await unavailable("/ru/lessons/" + extra.id);
    const published = (await recipient.updateTrack(copy.id, {
      slug: fixtureIdentity("published-fork"),
    }))!;
    await recipient.setTrackVisibility(copy.id, true, true);
    const publishedLessonPath = `/t/${published.slug}/lessons/${copiedLesson.id}`;
    await redirects(cabinet, publishedLessonPath);
    await owner.setTrackVisibility(track.id, false);
    await redirects(cabinet, publishedLessonPath);
    await recipient.setTrackVisibility(copy.id, false);
    await unavailable("/ru" + cabinet);
    await unavailable(`/ru/tracks/${published.slug}`);
    await owner.setTrackVisibility(track.id, true, true);
    await owner.detachTopicFromTrack(track.id, lesson.topicId);
    await unavailable("/ru" + cabinet);
  });
  test.runIf(!!chromePath())(
    "cabinet Share offers the public destination for a Track and its Lessons",
    async () => {
      const { origin, owner, recipient, track, lesson, page: source, b, fork } = await curriculum();
      await owner.setTrackVisibility(track.id, true, true);
      const copy = await (await fork(b)).json();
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
        await share("/tracks/" + copy.slug, source, ".s-page-header__actions");
        const copied = (await recipient.getLesson(copy.lessonId))!;
        const extra = (await recipient.createLesson({
          topicId: copied.topicId,
          title: "My notes",
          blocks: [{ type: "theory", markdown: "A personal reading note." }],
        }))!;
        await share("/lessons/" + extra.id, null, ".s-page-header__title-actions");
        const shared = (await recipient.updateTrack(copy.id, {
          slug: fixtureIdentity("shared-fork"),
        }))!;
        await recipient.setTrackVisibility(copy.id, true, true);
        await share(path, `/t/${shared.slug}${path}`, ".s-page-header__title-actions");
        await share(`/tracks/${shared.slug}`, `/t/${shared.slug}`, ".s-page-header__actions");
        await owner.setTrackVisibility(track.id, false);
        await recipient.setTrackVisibility(copy.id, false);
        await share(path, null, ".s-page-header__title-actions");
        await share(`/tracks/${shared.slug}`, null, ".s-page-header__actions");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );
  test("private pages redirect guests to the locale Landing regardless of resource existence", async () => {
    const { owner, track, hidden, topic, privateLesson } = await curriculum();
    await owner.setTrackVisibility(track.id, true, true);
    const missing = crypto.randomUUID();
    for (const prefix of ["", "/ru"]) {
      for (const path of [
        "/dashboard",
        "/onboarding/connect",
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
    expect(res.headers.get("location")).toBe("/");
  });

  test("Settings validate public identity and keep Track and Fork URLs in sync", async () => {
    const { authorHandle, readerHandle, owner, recipient, track, page, a, b } = await curriculum();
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
    await owner.setTrackVisibility(track.id, true, true);
    expect((await patch({ pinnedTrackIds: [track.id] }, b)).status).toBe(404);
    const fork = (await recipient.forkTrack(authorHandle, track.slug))!;
    const publishedFork = (await recipient.updateTrack(fork.id, {
      slug: fixtureIdentity("my-fork"),
    }))!;
    await recipient.setTrackVisibility(fork.id, true, true);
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
    const attribution = (
      await (await request(`/api/public/${readerHandle}/${publishedFork.slug}`)).json()
    ).forkedFrom;
    expect(attribution).toEqual({
      login: newHandle,
      slug: track.slug,
      source: { login: newHandle, slug: track.slug },
    });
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
    await owner.setTrackVisibility(track.id, true, true);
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
    await owner.setTrackVisibility(track.id, true, true);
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
    const siteImage = async (lang: string) =>
      Buffer.from(await (await request("/og/site.png?lang=" + lang)).arrayBuffer());
    const english = await siteImage("en");
    expect((await siteImage("ru")).equals(english)).toBe(false);
    expect(Buffer.from(await (await request("/og/site.png")).arrayBuffer()).equals(english)).toBe(
      true,
    );
    for (const path of [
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
  test("the stream overlay is public and renders catalog copy without site chrome", async () => {
    for (const lang of ["ru", "en"] as const) {
      const res = await request(lang === "ru" ? "/ru/overlay" : "/overlay");
      expect(res.status).toBe(200);
      expectPublicHtml(res);
      const html = await res.text();
      const messages = lang === "ru" ? ru : en;
      expect(html).toContain(`<title>${messages.overlay.title} · ${messages.brand}</title>`);
      expect(html).toContain(messages.overlay.pitch);
      expect(html).toContain(messages.overlay.summary);
      expect(html).toContain(messages.overlay.goal);
      for (const key of [
        "done",
        "now",
        "next",
        "doneMcp",
        "doneBlocks",
        "doneEmail",
        "nowEditor",
        "nowFeedback",
        "nowSpec",
        "nextGated",
        "nextAnalytics",
      ] as const)
        expect(html).toContain(messages.overlay[key]);
      expect(html).toContain('class="s-overlay');
      expect(html).toContain('data-theme="dark"');
      expect(html).not.toContain('class="s-site"');
      expect(html).not.toContain('class="s-footer"');
      expect(html).not.toContain('class="s-shell"');
      expectSocialHead(html, "/overlay", lang);
    }
  });
  test("guests can read the cached repository count without a Session", async () => {
    const response = await request("/api/github-stars");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(await response.json()).toEqual({ count: 42 });
  });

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
      const headings = [
        messages.home.hero.agent,
        messages.home.hero.learner,
        messages.home.problem.title,
        messages.home.solution.title,
        messages.home.track.title,
        messages.home.lesson.sample,
        messages.home.quiz.prompt,
        messages.home.paths.title,
        messages.home.open.title,
        messages.home.cta.title,
      ];
      let position = -1;
      for (const heading of headings) {
        const next = rendered.indexOf(heading);
        expect(next, heading).toBeGreaterThan(position);
        position = next;
      }
      expect(rendered).toContain(messages.home.hero.entry);
      expect(rendered).toContain(messages.home.paths.connect);
      expect(rendered).toContain('href="https://www.youtube.com/@kosarev_space"');
      expect(rendered.match(/href="https:\/\/github.com\/startodel\/startodel"/g)).toHaveLength(2);
      // The body links off the site only to the repository and the channel.
      const offsite = [...rendered.matchAll(/href="(https?:[^"]*)"/g)].map(([, url]) => url);
      expect(new Set(offsite)).toEqual(
        new Set([
          "https://github.com/startodel/startodel",
          "https://www.youtube.com/@kosarev_space",
        ]),
      );
      // One page heading, and chapters numbered in order with none skipped.
      expect(rendered.match(/<h1\b/g)).toHaveLength(1);
      const chapters = [...rendered.matchAll(/class="s-chapter__index"[^>]*>(\d+)</g)];
      expect(chapters.length).toBeGreaterThanOrEqual(6);
      expect(chapters.map(([, index]) => index)).toEqual(
        chapters.map((_, at) => String(at + 1).padStart(2, "0")),
      );
      expectSocialHead(html, "/", lang);
      expectIconLinks(html);
    }
  });
  test("the homepage shows the featured public curriculum and its prerequisites to guests", async () => {
    const { owner, track, topic, kept } = await curriculum();
    const { slug, handle } = env().featured;
    await owner.updateTrack(track.id, { slug, language: "ru", title: "Node.js runtime" });

    async function featured(path: string) {
      const res = await requestPage(path);
      expect(res.status).toBe(200);
      const html = await res.text();
      return html.match(/<section\b[^>]*\bid="public"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
    }

    expect(await featured("/")).toBe("");
    await owner.setTrackVisibility(track.id, true, true);
    expect(await featured("/")).toBe("");
    await owner.updatePublicProfile({ handle });
    for (const [prefix, copy] of [
      ["", en],
      ["/ru", ru],
    ] as const) {
      const html = await featured(prefix || "/");
      expect(html).toContain(copy.home.readyMade.title);
      expect(html).toContain(copy.home.readyMade.study);
      expect(html).toContain("Node.js runtime");
      expect(html).toContain('href="' + prefix + "/t/" + slug + '"');
      expect(html).not.toMatch(/href="https?:/);
      expect(html).toContain(copy.next.openTrack);
      expect(html).toContain(prefix ? "2 темы" : "2 Topics");
      if (!prefix) expect(html).toContain("Russian");
      expect(html).toContain(topic.title);
      expect(html).toContain(kept.title);
      expect(html).not.toContain("Hidden-topic-sentinel");
      expect(html.match(/class="s-trace"/g)).toHaveLength(1);
      expect(html).not.toMatch(/is-(ready|complete|blocked)|class="s-mastery/);
    }
    await owner.updateTopic(topic.id, { title: "Revised runtime topic" });
    expect(await featured("/")).toContain("Revised runtime topic");
  });
  test.runIf(!!chromePath())(
    "a wide homepage Track graph can be read through its last Topic",
    async () => {
      // Publish a wide featured Track and open the homepage as a guest. The graph
      // must come from the real public catalog (SSR and hydration), not from a
      // Playwright route after a hop through /signin: that path is a full document
      // load when hydration is still finishing, and the mock never applies.
      const { owner, track } = await curriculum();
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
      await owner.updateTrack(track.id, {
        slug: env().featured.slug,
        title: "Node.js",
        language: "en",
      });
      await owner.setTrackVisibility(track.id, true, true);
      await owner.updatePublicProfile({ handle: env().featured.handle });
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        await page.goto(env().origin + "/");
        const view = page.getByRole("region", { name: "Topic prerequisites for Node.js" });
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
          expectPublicHtml(res);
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
      public: true,
      acceptTerms: true,
    });
    expect(blocked.status).toBe(409);
    const body = await blocked.json();
    const issues = body.data?.issues ?? body.issues;
    expect(issues, JSON.stringify(body)).toEqual([
      { code: "topic_without_lessons", params: { topic: "gap" } },
    ]);
    expect(String(body.message ?? body.statusMessage)).toContain("Topic gap has no Lessons.");
    expect(await owner.getTrack(track.id)).toMatchObject({ public: false });
    const filled = (await owner.createLesson({
      topicId: topic.id,
      title: "Filled",
      blocks: [{ type: "theory", markdown: "Ready." }],
    }))!;
    await owner.setTrackVisibility(track.id, true, true);
    await owner.deleteLesson(filled.id);
    const again = await request("/api/tracks/" + track.id + "/visibility", cookie, "PATCH", {
      public: true,
    });
    expect(again.status).toBe(200);
    expect(await again.json()).toMatchObject({ public: true });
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
    const published = await request(visibility, a, "PATCH", { public: true, acceptTerms: true });
    expect(published.status).toBe(200);
    expect(await published.json()).toMatchObject({ public: true });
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
            .replace("{lesson}", lesson.id)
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
        await page.getByRole("menuitem", { name: en.visibility.makePublic }).click();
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
    const { authorHandle, a, b, owner, api, visibility, fork } = await curriculum();
    expect((await fork("")).status).toBe(401);
    expect((await request(visibility, "", "PATCH", { public: true })).status).toBe(401);
    expect(
      (await request(visibility, b, "PATCH", { public: true, acceptTerms: true })).status,
    ).toBe(404);
    expect((await request(visibility, a, "PATCH", { public: true })).status).toBe(409);
    expect(await owner.termsAcceptance()).toEqual({ version: null, at: null });
    expect((await fork(b)).status).toBe(404);
    expect((await request("/u/" + absentHandle)).status).toBe(404);
    expect((await request(`/u/${authorHandle}`)).status).toBe(200);
    expect(await (await request(`/api/public/${authorHandle}`)).json()).toMatchObject({
      tracks: [],
    });
    expect(
      (await request(visibility, a, "PATCH", { public: true, acceptTerms: true })).status,
    ).toBe(200);
    expect(await owner.termsAcceptance()).toEqual({
      version: LEGAL_TERMS_VERSION,
      at: expect.any(Date),
    });
    expect((await fork(a)).status).toBe(400);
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
    await owner.setTrackVisibility(track.id, true, true);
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
            expect(main).toContain("s-part is-outline");
            expect(main).not.toMatch(/s-part__mastery|s-part__lock/);
            const syllabus = main.match(
              /<ol[^>]*class="s-public-programme"[^>]*>([\s\S]*?)<\/section>/,
            )?.[1];
            expect(syllabus).toBeDefined();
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
            expect(main).toContain("Implement it");
            expect(main).not.toMatch(
              /s-quiz__feedback|s-exercise__solution|type="radio"|type="submit"/,
            );
            expect(html).toContain(messages.lesson.forkPractice);
            expect(html).not.toContain(messages.lesson.solution);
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
    expect(Object.keys(graph).sort()).toEqual([
      "author",
      "availableLanguages",
      "createdAt",
      "description",
      "edges",
      "forkCount",
      "forkedFrom",
      "forks",
      "language",
      "readingLanguage",
      "shownLanguage",
      "slug",
      "sources",
      "title",
      "topics",
      "translation",
      "updatedAt",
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
      summary: null,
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
          // Counted from the Blocks, which stay out of the Track: one question, one Exercise.
          effort: { minutes: 5, questions: 1, exercises: 1 },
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
      { type: "exercise", id: "e", prompt: "Implement it", hints: ["Start small"] },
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
        expect(body).toContain(`<h1>${title}</h1>`);
        expect(body).toContain(`<title>${title} · ${brand}</title>`);
        expect(body).toContain('<meta name="robots" content="noindex"');
        expectNoLanding(body);
        expect(body).toContain(`<a href="${english ? "/" : "/ru"}">${brand}</a>`);
        expectIconLinks(body);
      }
    }
  });
  test.runIf(!!chromePath())(
    "Start track resumes after sign-in and onboarding and opens the learner's Lesson",
    async () => {
      const { owner, recipient, track, lesson, page: path, origin, b } = await curriculum();
      await owner.setTrackVisibility(track.id, true, true);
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
          origin + "/auth/github?" + new URLSearchParams({ code: "forker", state }),
          { maxRedirects: 0 },
        );
        expect(callback.headers().location).toBe(intent);
        await visit(callback.headers().location!);
        expect(new URL(page.url()).pathname).toBe("/onboarding");
        const questions = page.getByRole("button", { name: en.onboarding.optionalQuestions });
        expect(await questions.getAttribute("aria-expanded")).toBe("false");
        await questions.press("Enter");
        expect(await page.getByText(en.onboarding.goal, { exact: true }).first().isVisible()).toBe(
          true,
        );
        await questions.press("Enter");
        const startTrack = page.getByRole("button", { name: en.public.startTrack, exact: true });
        expect(await startTrack.isDisabled()).toBe(true);
        const terms = page.getByRole("checkbox", { name: /Publishing rules/ });
        const privacy = page.getByRole("checkbox", { name: /personal data/ });
        expect(await terms.isChecked()).toBe(false);
        expect(await privacy.isChecked()).toBe(false);
        for (const path of ["/terms", "/rules", "/privacy"]) {
          expect(await page.locator(`form a[href="${path}"]`).getAttribute("target")).toBe(
            "_blank",
          );
        }
        await terms.check();
        expect(await startTrack.isDisabled()).toBe(true);
        await privacy.check();
        await startTrack.click();
        await page.waitForURL((url) => url.pathname.startsWith("/lessons/"));
        const [copy] = await recipient.listTracks();
        const copiedTopic = await recipient.getTopicBySlug("public-topic");
        const [first] = await recipient.listLessonSummaries(copiedTopic!.id);
        expect(first!.id).not.toBe(lesson.id);
        const expected = "/lessons/" + first!.id;
        expect(new URL(page.url()).pathname).toBe(expected);
        expect(new URL(page.url()).searchParams.get("track")).toBe(copy!.slug);

        expect(await recipient.getProfile()).toMatchObject({
          goals: [],
          stack: [],
          experience: null,
          onboardedAt: expect.any(Date),
        });
        expect(await (await request("/api/next-step", b)).json()).toMatchObject({
          state: { onboarded: true, tracks: 1 },
          lessonId: first!.id,
        });
        await visit("/dashboard");
        const connect = page.getByRole("link", { name: en.dashboard.connect, exact: true });
        expect(await connect.getAttribute("href")).toBe("/onboarding/connect");
        await page.getByRole("button", { name: en.dashboard.hideAgentOffer, exact: true }).click();
        await visit("/dashboard");
        expect(await connect.count()).toBe(0);
        await visit("/settings");
        expect(await connect.getAttribute("href")).toBe("/onboarding/connect");
        await page.getByRole("link", { name: en.settings.edit }).click();
        expect(await terms.count()).toBe(0);
        expect(await privacy.count()).toBe(0);
        await page.getByText(en.onboarding.internals, { exact: true }).click();
        await page.getByText(en.skill.typescript, { exact: true }).click();
        await page.getByRole("radio", { name: en.onboarding.levelSenior }).click();
        await page.getByRole("button", { name: en.onboarding.save, exact: true }).click();
        await page.waitForURL((url) => url.pathname === "/settings");
        expect(await recipient.getProfile()).toMatchObject({
          goals: ["Understand internals"],
          stack: ["TypeScript"],
          experience: "senior",
        });

        await recipient.markLessonRead(first!.id);
        await recipient.setMastery(copiedTopic!.id, 2, "Ready to continue");
        const nextTopic = await recipient.getTopicBySlug("reuse");
        const [next] = await recipient.listLessonSummaries(nextTopic!.id);
        await visit(path);
        expect(
          await page.locator("#topic-public-topic .s-mastery").getAttribute("aria-label"),
        ).toBe(en.ui.mastery.replace("{level}", "2").replace("{name}", en.mastery.level2));
        await page.getByRole("link", { name: en.public.openFork }).first().click();
        await page.waitForURL((url) => url.pathname === "/lessons/" + next!.id);
        await visit(path);
        await page.locator("#topic-public-topic").getByRole("link").click();
        await page.waitForURL(origin + expected + "?track=" + copy!.slug);
        expect(await recipient.listTracks()).toHaveLength(1);

        // Start again as an onboarded learner who has removed their copy.
        await recipient.deleteTrack(copy!.id);
        await visit(path);
        await page.locator("#start").getByRole("button", { name: en.public.startTrack }).click();
        await page.waitForURL((url) => url.pathname === expected);
        expect(await (await request("/api/tracks", b)).json()).toHaveLength(1);
      } finally {
        await browser.close();
      }
    },
    45_000,
  );

  test.runIf(!!chromePath())(
    "the Public Track shares its canonical URL from a menu, and from the share sheet where there is one",
    async () => {
      const { owner, track, page: path, origin } = await curriculum();
      await owner.setTrackVisibility(track.id, true, true);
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
        await owner.setTrackVisibility(original.id, true, true);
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

  test("Forks preserve source content, reuse owned Topics and list only Public Forks", async () => {
    const {
      authorHandle,
      readerHandle,
      db,
      owner,
      recipient,
      reader,
      a,
      b,
      track,
      kept,
      topic,
      lesson,
      sourceLesson,
      fork,
      api,
      page,
      visibility,
    } = await curriculum();
    await owner.setTrackVisibility(track.id, true, true);
    const retained = await recipient.upsertTopic({ slug: kept.slug, title: "My retained topic" });
    const retainedLesson = await recipient.createLesson({
      topicId: retained.id,
      title: "My retained lesson",
      blocks: [{ type: "theory", markdown: "Retained text." }],
    });
    await recipient.setMastery(retained.id, 3, "My assessment");
    const activity = async () =>
      await Promise.all(
        [
          "topic_mastery",
          "lesson_progress",
          "quiz_attempts",
          "grill_sessions",
          "grill_questions",
          "review_items",
        ].map(
          async (table) =>
            (
              await db.$client.query("select id from " + table + " where user_id=$1 order by id", [
                reader.id,
              ])
            ).rows,
        ),
      );
    const beforeActivity = await activity();
    const beforeSource = await owner.getTrackGraph(track.id);
    const result = await fork(b);
    expect(result.status).toBe(201);
    const copy = await result.json();
    expect(copy).toMatchObject({
      title: track.title,
      language: "en",
      slug: track.slug,
      public: false,
      forkedFromTrackId: track.id,
      forkedFromLogin: authorHandle,
    });
    expect((await request("/api/tracks/" + copy.id, a)).status).toBe(404);
    expect((await request("/tracks/" + copy.slug, b)).status).toBe(200);
    expect((await recipient.getTrackGraph(copy.id))?.edges).toHaveLength(1);
    expect(await recipient.getTopicBySlug(kept.slug)).toEqual(retained);
    expect(await recipient.getMastery(retained.id)).toMatchObject({
      level: 3,
      evidence: "My assessment",
    });
    expect(await recipient.listLessonsForTopic(retained.id)).toEqual([retainedLesson]);
    const copiedTopic = (await recipient.getTopicBySlug(topic.slug))!;
    const [copiedLesson] = (await recipient.listLessonsForTopic(copiedTopic.id))!;
    expect(copiedLesson!.terms).toEqual(lesson.terms);
    expect(copiedLesson!.blocks).toEqual(lesson.blocks);
    expect(copiedLesson!.id).not.toBe(lesson.id);
    expect(await activity()).toEqual(beforeActivity);
    expect(await recipient.recordQuizAttempt(copiedLesson!.id, "q", [1], "ui")).toMatchObject({
      correct: 1,
    });
    expect(await owner.getLesson(lesson.id)).toEqual(lesson);
    expect(await owner.getTrackGraph(track.id)).toEqual({
      ...beforeSource,
      track: { ...beforeSource!.track, forkCount: 1 },
    });
    expect(await (await request(api)).json()).toMatchObject({ forkCount: 1, forks: [] });
    const repeated = await fork(b);
    expect(repeated.status).toBe(200);
    expect((await repeated.json()).id).toBe(copy.id);
    expect(await recipient.listTracks()).toHaveLength(1);
    expect(copy.lessonId).toBe(copiedLesson!.id);
    expect((await recipient.listLessonsForTopic(copiedTopic.id))?.length).toBe(1);
    const blocked = await request("/api/tracks/" + copy.id + "/visibility", b, "PATCH", {
      public: true,
      acceptTerms: true,
    });
    expect(blocked.status).toBe(409);
    expect((await blocked.json()).message).toContain(
      `Public Track slug "${track.slug}" is already used by @${authorHandle}`,
    );
    const publicCopy = (await recipient.updateTrack(copy.id, {
      slug: fixtureIdentity("reader-copy"),
    }))!;
    const lessonPath = page + "/lessons/" + lesson.id;
    const mapped = await requestPage(lessonPath, b);
    expect(mapped.status).toBe(302);
    expect(mapped.headers.get("location")).toBe(
      "/lessons/" + copiedLesson!.id + "?track=" + publicCopy.slug,
    );
    expect(mapped.headers.get("cache-control")).toBe("private, no-store");
    const unmapped = await requestPage(page + "/lessons/" + sourceLesson.id, b);
    expect(unmapped.status).toBe(200);
    expect(unmapped.headers.get("cache-control")).toBe("private, no-store");
    expect(await unmapped.text()).toContain('href="' + page + '?start=1"');
    expect(
      await (
        await request(`/api/tracks/${track.slug}/lessons/${sourceLesson.id}/viewer`, b)
      ).json(),
    ).toEqual({
      role: "learner",
      lessonId: null,
      trackSlug: publicCopy.slug,
    });
    const publicApi = "/api/public/catalog/tracks/" + track.slug + "/lessons/" + lesson.id;
    const anonymous = await request(publicApi);
    const signedIn = await request(publicApi, b);
    for (const response of [anonymous, signedIn]) {
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    const publicLesson = await anonymous.json();
    expect(await signedIn.json()).toEqual(publicLesson);
    expect(publicLesson.terms).toEqual(lesson.terms);
    const guest = await requestPage(lessonPath);
    expectPublicHtml(guest);
    const preview = await guest.text();
    expect(preview).toMatch(
      /<dt[^>]*>XML<\/dt><dd[^>]*>A markup language for structured data\.<\/dd>/,
    );
    for (const privateValue of [copiedLesson!.id, publicCopy.slug]) {
      expect(preview).not.toContain(privateValue);
      expect(JSON.stringify(publicLesson)).not.toContain(privateValue);
    }
    await recipient.setTrackVisibility(copy.id, true, true);
    expect((await (await request(api)).json()).forks).toEqual([
      {
        login: readerHandle,
        profileEnabled: true,
        slug: publicCopy.slug,
        title: copy.title,
        language: "en",
        visibleLanguages: ["en"],
        createdAt: copy.createdAt,
      },
    ]);
    expect(
      (await (await request(`/api/public/${readerHandle}/${publicCopy.slug}`)).json()).forkedFrom,
    ).toEqual({
      login: authorHandle,
      slug: track.slug,
      source: { login: authorHandle, slug: track.slug },
    });
    await recipient.setTrackVisibility(copy.id, false);
    expect(await (await request(api)).json()).toMatchObject({ forkCount: 1, forks: [] });
    const sitemap = () => request("/sitemap.xml").then((r) => r.text());
    const published = await sitemap();
    for (const path of [page, page + "/lessons/" + lesson.id]) {
      const loc = "<loc>https://startodel.example" + path + "</loc>";
      const entries = published.match(/<url>.*?<\/url>/g)!.filter((entry) => entry.includes(loc));
      expect(entries).toHaveLength(1);
      expect(entries[0]).toContain(
        'hreflang="x-default" href="https://startodel.example' + path + '"',
      );
      expect(published).not.toContain("https://startodel.example/ru" + path + "<");
    }
    expect((await request(visibility, a, "PATCH", { public: false })).status).toBe(200);
    for (const p of [api, page, api + "/lessons/" + lesson.id, page + "/lessons/" + lesson.id])
      expect((await request(p)).status).toBe(404);
    const afterUnpublishing = await sitemap();
    expect(afterUnpublishing).not.toContain(page);
    for (const prefix of ["", "/ru"]) {
      expect(afterUnpublishing).toContain(
        `<loc>https://startodel.example${prefix}/u/${authorHandle}</loc>`,
      );
    }
    expect((await recipient.getTrackGraph(copy.id))?.track.forkedFrom).toEqual({
      login: authorHandle,
      slug: track.slug,
      source: null,
    });
    await owner.deleteTrack(track.id);
    expect(await recipient.getTrack(copy.id)).toMatchObject({
      forkedFromTrackId: null,
      forkedFromLogin: authorHandle,
      forkedFromSlug: track.slug,
    });
  });
  test("the first page contains four Public Forks and excludes private Forks from pagination", async () => {
    const { authorHandle, owner, recipient, track, api, page } = await curriculum();
    await owner.setTrackVisibility(track.id, true, true);
    const html = () => request(page).then((r) => r.text());
    // Existing installations can have multiple copies from before Forks became idempotent.
    const source = { id: track.id, slug: track.slug, login: authorHandle };
    const first = await recipient.createTrack(
      { title: "Public fork 0", slug: fixtureIdentity("fork-0") },
      source,
    );
    await recipient.setTrackVisibility(first.id, true, true);
    for (let i = 1; i < 7; i++) {
      if (i === 6) expect(await html()).not.toContain('class="s-pagination"');
      const copy = await recipient.createTrack(
        { title: "Public fork " + i, slug: fixtureIdentity("fork-" + i) },
        source,
      );
      if (i < 4 || i === 6) await recipient.setTrackVisibility(copy.id, true, true);
    }
    expect((await recipient.forkTrack(source.login, source.slug))?.id).toBe(first.id);
    const trackData = await (await request(api)).json();
    expect(trackData.forkCount).toBe(7);
    expect(trackData.forks).toHaveLength(5);
    const rendered = await html();
    expect(rendered).toContain('class="s-pagination"');
    expect(rendered.match(/class="s-trackcard"/g)).toHaveLength(4);
    for (const [i, f] of trackData.forks.entries()) {
      expect(rendered.includes('href="/t/' + f.slug + '"')).toBe(i < 4);
    }
  });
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
      for (const path of ["/login", "/dashboard"])
        expect(sitemap).not.toContain(prefix + path + "</loc>");
      for (const path of ["/terms", "/privacy", "/rules", "/overlay"]) {
        expect(sitemap).toContain("<loc>https://startodel.example" + prefix + path + "</loc>");
      }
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
    await owner.setTrackVisibility(track.id, true, true);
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
    const { authorHandle, readerHandle, owner, b, fork } = await curriculum();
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
    await owner.setTrackVisibility(bilingual.id, true, true);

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
    await owner.setTrackVisibility(russian.id, true, true);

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
      ["/ru/lessons/" + translated.id, "/ru" + stalePath],
      ["/ru/lessons/" + missing.id, missingPath],
      ["/tracks/" + russian.slug, onlyRu],
      ["/lessons/" + ruLesson.id, onlyRu + "/lessons/" + ruLesson.id],
      ["/tracks/" + bilingual.slug + "?language=ru&learner=private", ruTrack],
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
    const copy = await (await fork(b, bilingual.slug)).json();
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
