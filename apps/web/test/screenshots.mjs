import { checkBoardVisuals } from "./board-visual-screenshots.mjs";
import { checkBoardWorkspace } from "./board-workspace-screenshots.mjs";
import { checkTrackExercisePage } from "./exercise-check-screenshots.mjs";
import { checkEditor } from "./editor-screenshots.mjs";
import { checkBoardScene } from "./board-scene-screenshots.mjs";
import { fakeRunner } from "./fake-runner.ts";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity.ts";
import { capturePublishQuizWording } from "./publish-screenshots.mjs";
import { checkTrackWorkspace } from "./track-workspace-screenshots.mjs";
import { checkAuthorAnalytics } from "./analytics-screenshots.mjs";
import { checkEasyStart } from "./easy-start-screenshots.mjs";
import { checkHomepage } from "./homepage-screenshots.mjs";
import { checkLessonFlags } from "./flag-screenshots.mjs";
import { checkLessonBlocks, checkReadingSurfaces } from "./lesson-block-screenshots.mjs";
import {
  checkCodePanel,
  checkLessonInteractions,
  checkQuizSignals,
  checkSidebarProgress,
  checkTopicCompletion,
  checkTopicHeader,
} from "./lesson-screenshots.mjs";
import { checkConnectAnother } from "./connect-screenshots.mjs";
import { checkOnboarding } from "./onboarding-screenshots.mjs";
import { checkOAuth } from "./oauth-screenshots.mjs";
import { checkSignIn, checkUnavailableSignIn } from "./signin-screenshots.mjs";
import { checkDashboard } from "./dashboard-screenshots.mjs";
import { checkProgress } from "./progress-screenshots.mjs";
import { checkCascade } from "./cascade.mjs";
import en from "../i18n/locales/en.json" with { type: "json" };
import ru from "../i18n/locales/ru.json" with { type: "json" };
import { icons } from "../app/ui-types/icons.ts";
import { localGoogle } from "./google.ts";
import { localGitHub } from "./github.ts";
import { createDatabase, forUser } from "@startodel/db";
import { freePort, githubEnv, signInFixture, startScreenshotServer } from "./screenshot-server.mjs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
import { readFile, mkdir, stat } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const flags = new Set(process.argv.slice(2));
const flows = [
  "--home-refresh",
  "--google-signin",
  "--signin",
  "--onboarding",
  "--easy-start",
  "--oauth",
  "--dashboard",
  "--progress",
  "--lesson-blocks",
  "--track-exercise",
  "--code-run",
  "--editor",
  "--board-scene",
  "--board-workspace",
  "--topic-completion",
  "--topic-header",
  "--quiz-signals",
  "--lesson-flags",
  "--author-analytics",
  "--track-workspace",
  "--overlay",
];
const selected = flows.filter((flow) => flags.has(flow));
assert(selected.length <= 1, "Choose one screenshot flow: " + flows.join(", "));
for (const flag of flags)
  assert(
    [...flows, "--cascade", "--deterministic", "--pr11", "--pr12", "--include-pr8"].includes(flag),
    "Unknown screenshot option: " + flag,
  );
const [flow] = selected;
const directory = resolve(
  repo,
  flow === "--easy-start"
    ? ".screenshots/easy-start"
    : flow === "--lesson-flags"
      ? ".screenshots/lesson-flags"
      : process.env.SCREENSHOT_DIR ||
        (flow === "--home-refresh"
          ? ".screenshots/home-redesign"
          : flow === "--google-signin"
            ? ".screenshots/google-signin"
            : ".screenshots"),
);
const cascade = flags.has("--cascade");
const deterministic = flags.has("--deterministic") || process.env.SCREENSHOT_SEED !== undefined;
const screenshotSlug = deterministic ? (slug) => slug : fixtureIdentity;
const signinOnly = flow === "--signin";
const onboardingOnly = flow === "--onboarding";
const progressOnly = flow === "--progress";
const oauthOnly = flow === "--oauth";
const overlayOnly = flow === "--overlay";
const dbUrl = process.env.DATABASE_URL_TEST;
assert(dbUrl, "Set DATABASE_URL_TEST to a dedicated, migrated test database");
const db = createDatabase(dbUrl);
const port = await freePort();
const origin = "http://127.0.0.1:" + port;
const publicOrigin =
  deterministic && flow !== "--board-workspace" ? "https://startodel.example" : origin;
const mail = new Map();
const sessionSecret = randomBytes(32).toString("hex");
let google, github, browser, server, runner;
function startServer(capture) {
  return startScreenshotServer({
    cwd: repo,
    dev: cascade,
    port,
    mail,
    env: {
      ...process.env,
      SMTP_HOST: "",
      NUXT_SESSION_COOKIE: JSON.stringify({ secure: false }),
      MAIL_TRANSPORT: capture ? "capture" : "",
      NODE_ENV: capture ? (cascade ? "development" : "test") : "production",
      TEST_BOARD_VISUAL_WRITES: capture && !cascade ? "1" : undefined,
      SCREENSHOT_SEED: deterministic ? (process.env.SCREENSHOT_SEED ?? "1") : undefined,
      ...runner?.env,
      // The Code Block walkthrough makes 16 runs against the loopback fixture.
      NUXT_RUNNER_PER_MINUTE: "20",
      NUXT_PUBLIC_DESIGN_SHOWCASE: "true",
      DATABASE_URL: dbUrl,
      NUXT_APP_SECRET: sessionSecret,
      ...google.env,
      NUXT_OAUTH_GOOGLE_REDIRECT_URL: publicOrigin + "/auth/google",
      ...githubEnv(github, publicOrigin),
    },
  });
}
async function checkTopicSurfaces(cards) {
  const { fills, scheme } = await cards.evaluateAll((els) => ({
    fills: els.map((el) => getComputedStyle(el).backgroundColor),
    scheme:
      document.documentElement.dataset.theme ??
      (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"),
  }));
  const raised = scheme === "dark" ? "rgb(36, 34, 31)" : "rgb(255, 255, 255)";
  assert.deepEqual(fills, Array(4).fill(raised));
}

async function checkNarrowShowcase(page, visit) {
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 900 });
  for (const path of ["/ru/design/components", "/ru/design", "/design/components", "/design"]) {
    await visit(path);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page
        .locator(".s-table")
        .evaluateAll((tables) => tables.every((table) => table.scrollWidth <= table.clientWidth)),
      path + " clips table columns",
    );
    if (path.endsWith("/components")) {
      const catalog = await page
        .locator('[id^="specimen-board-"] .s-board-visual')
        .evaluateAll((els) => els.map((el) => el.dataset.variant));
      assert.equal(new Set(catalog).size, 19, path + " needs all Board visuals");
      // The gallery also loads the Lesson diagram's skeleton connector styles.
      const arrows = page.locator("#specimen-board-relation .s-board-diagram__path svg");
      assert.deepEqual(
        await arrows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height)),
        [20, 20],
        path,
      );
      const titles = page.locator("#specimen-topic-part .s-part__title");
      assert.ok(
        await titles.evaluateAll((els) => els.length && els.every((el) => el.clientHeight > 0)),
        path,
      );
      const small = await page
        .locator(
          ".s-diff__copy, .s-lesson-expand, .s-copy__action, .s-chip__remove, .s-toast__close, .s-heat__cell, .s-table__sort, .s-document__toc a, .s-form-errors__list a",
        )
        .evaluateAll((controls) =>
          controls
            .filter((el) => {
              const { width, height } = el.getBoundingClientRect();
              return width && (width < 44 || height < 44);
            })
            .map((el) => el.className),
        );
      assert.deepEqual(small, [], path + " undersized controls");
    }
    const specimens = page.locator(".specimen");
    assert.ok(await specimens.count(), path);
    const clipped = await specimens.evaluateAll((frames) =>
      frames.flatMap((frame) => {
        const bounds = frame.getBoundingClientRect();
        return [
          ...frame.querySelectorAll(
            ".specimen__label,.specimen__note,.s-crumbs__link,.s-crumbs__here,.s-tabbar__label,.s-button__text,.s-label,.s-field__label,.s-segmented__option",
          ),
        ].flatMap((el) => {
          const box = el.getBoundingClientRect();
          return box.width &&
            (el.scrollWidth > el.clientWidth + 1 ||
              box.right > bounds.right + 1 ||
              box.left < bounds.left - 1)
            ? [frame.id + " " + el.className + " " + el.textContent.trim()]
            : [];
        });
      }),
    );
    assert.deepEqual(clipped, [], path);
    if (path.endsWith("/design")) {
      const scale = page.locator("#scales");
      const digits = ["0", "1", "2", "3", "4"];
      const cells = scale.locator(".s-trackstrip__cells i");
      assert.deepEqual(await cells.allTextContents(), digits);
      assert.deepEqual(await scale.locator(".s-mastery__level").allTextContents(), digits);
      for (const theme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme: theme });
        const colors = await cells.evaluateAll((els) =>
          els.map((el) => {
            const style = getComputedStyle(el);
            return { fill: style.backgroundColor, ink: style.color, border: style.borderTopWidth };
          }),
        );
        assert.equal(colors[0].border, "1px");
        assert.equal(colors[0].fill, theme === "light" ? "rgb(246, 244, 240)" : "rgb(30, 29, 27)");
        assert.equal(new Set(colors.map(({ fill }) => fill)).size, 5);
        const marks = await scale.locator(".s-mastery").evaluateAll((rings) =>
          rings.map((ring) => ({
            digit: getComputedStyle(ring.querySelector(".s-mastery__level")).color,
            arcs: [...ring.querySelectorAll("path.is-filled")].map(
              (path) => getComputedStyle(path).stroke,
            ),
          })),
        );
        for (const [level, mark] of marks.entries()) {
          const ink = level < 3 ? colors[level].ink : colors[level].fill;
          assert.equal(mark.digit, ink);
          assert.deepEqual(mark.arcs, Array(level).fill(ink));
        }
      }
      await page.emulateMedia({ colorScheme: null });
      const glyphs = page.locator("#icons .icons li > svg");
      assert.ok(await glyphs.count());
      assert.deepEqual(
        await glyphs.evaluateAll((icons) =>
          icons.flatMap((svg) => {
            const rect = svg.getBoundingClientRect();
            const shapes = [...svg.querySelectorAll("path, circle, rect")];
            const fits = shapes.every((shape) => {
              // getBBox excludes the stroke, including all the height of a horizontal line.
              const { x, y, width, height } = shape.getBBox();
              const style = getComputedStyle(shape);
              const pad = style.stroke === "none" ? 0 : parseFloat(style.strokeWidth) / 2;
              const matrix = svg.getScreenCTM().inverse().multiply(shape.getScreenCTM());
              const start = new DOMPoint(x - pad, y - pad).matrixTransform(matrix);
              const end = new DOMPoint(x + width + pad, y + height + pad).matrixTransform(matrix);
              return (
                width + height > 0 &&
                end.x > start.x &&
                end.y > start.y &&
                start.x >= -0.01 &&
                start.y >= -0.01 &&
                end.x <= 16.01 &&
                end.y <= 16.01
              );
            });
            return rect.width === rect.height && rect.width >= 16 && shapes.length && fits
              ? []
              : [svg.parentElement.textContent];
          }),
        ),
        [],
        "Every icon stays inside its square",
      );
    }
    if (path.endsWith("/components")) {
      const copy = path.startsWith("/ru/") ? ru : en;
      const meters = page.locator("#specimen-mastery .s-mastery--sm");
      assert.equal(await meters.count(), 5);
      for (let level = 0; level <= 4; level++) {
        const meter = meters.nth(level);
        const label = copy.ui.mastery
          .replace("{level}", String(level))
          .replace("{name}", copy.mastery["level" + level]);
        assert.equal(await meter.getAttribute("aria-label"), label);
        assert.equal(await meter.locator(".s-mastery__level").innerText(), String(level));
        const widths = await meter
          .locator("svg path")
          .evaluateAll((paths) =>
            paths.map((path) => parseFloat(getComputedStyle(path).strokeWidth)),
          );
        assert.equal(widths.length, 4);
        assert.equal(widths.filter((width) => width > 3).length, level);
      }
    }
    if (path === "/ru/design/components") {
      for (const id of ["mastery", "shell-narrow", "lesson-end", "invite-codes"]) {
        await page.locator("#specimen-" + id).screenshot({
          path: directory + "/specimen-" + id + "-ru-320.png",
          style: ".s-root .docs .docs__bar { position: static }",
          animations: "disabled",
        });
      }
    }
  }
  await visit("/ru/design/screens/reviews?chrome=0");
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".s-reviews__future summary").click();
  await page.locator(".s-table").waitFor();
  await page.locator(".s-review-entry__actions button").first().click();
  await page.locator(".s-prompt").waitFor();
  for (const selector of [".s-review-entry", ".s-prompt", ".s-table"]) {
    const widths = await page
      .locator(selector)
      .evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth));
    assert.ok(
      widths.length && widths.every((overflow) => overflow <= 1),
      selector + " overflow " + widths,
    );
  }
  await page.keyboard.press("Escape");
  await page.setViewportSize(viewport);
}

async function exercise() {
  browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    hasTouch: flow === "--topic-header" || flow === "--editor",
    deviceScaleFactor: 1,
  });
  const request = context.request;
  const signIn = (login, provider) => signInFixture(request, origin, login, provider);
  const page = await context.newPage();
  // SSR links and form controls become visible before their click handlers are attached.
  const hydrated = () => page.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
  async function visit(path) {
    await page.goto(origin + path);
    await hydrated();
  }
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Keep browser navigation and embedded resources on the local test app.
  await page.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(origin + "/")
      ? r.continue()
      : r.abort(),
  );
  await mkdir(directory, { recursive: true });
  const captureBoards = async () => {
    // The local provider supplies real Session profile fields, with and without a picture.
    github.users.find((account) => account.login === "board-owner").name = "Мария Орлова";
    github.users.find((account) => account.login === "board-visitor").avatar_url =
      "/brand/icon-maskable.svg";
    await checkBoardWorkspace({ page, visit, directory, signIn, request, origin, publicOrigin });
    // Production build in the isolated writer phase. The dev server uses the released gate.
    if (!cascade) await checkBoardVisuals({ page, origin, publicOrigin, directory });
  };
  if (flow === "--board-workspace") {
    await captureBoards();
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--board-scene") {
    await checkBoardScene({ page, visit, directory });
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--editor") {
    await checkEditor({ page, visit, directory });
    assert.deepEqual(errors, []);
    return;
  }
  if (!flow) await checkNarrowShowcase(page, visit);
  const captureDashboard = () =>
    checkDashboard({ page, visit, signIn, request, origin, db, directory });
  if (flow === "--dashboard") {
    await captureDashboard();
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--home-refresh") {
    await checkHomepage({ browser, origin, directory });
    assert.deepEqual(errors, []);
    return;
  }
  await signIn("bob");
  const me = await (await request.get(origin + "/api/me")).json();
  const profilePath = "/u/" + me.handle;
  const owner = forUser(db, me.user.id);
  if (flow === "--easy-start") {
    await checkEasyStart({
      browser,
      context,
      origin,
      db,
      owner,
      userId: me.user.id,
      signIn,
      directory,
      cascade,
    });
    return;
  }
  const captureWorkspace = () =>
    checkTrackWorkspace({
      db,
      page,
      signIn,
      visit,
      request,
      origin,
      directory: resolve(directory, "track-workspace"),
      deterministic,
    });
  if (flow === "--track-workspace") {
    await captureWorkspace();
    assert.deepEqual(errors, []);
    return;
  }
  const captureAnalytics = () =>
    checkAuthorAnalytics({
      db,
      page,
      signIn,
      visit,
      request,
      origin,
      directory: resolve(directory, "author-analytics"),
      deterministic,
      sessionSecret,
    });
  if (flow === "--author-analytics") {
    await captureAnalytics();
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--lesson-flags") {
    await checkLessonFlags({
      page,
      context,
      visit,
      request,
      origin,
      directory,
      db,
      me,
      owner,
      signIn,
    });
    assert.deepEqual(errors, []);
    return;
  }
  const pr12 = process.argv.includes("--pr12");
  const shot = async (name, { fullPage = true, locator } = {}) => {
    if (cascade && !onboardingOnly) return;
    if (pr12 && !name.startsWith("pr12-")) return;
    if (process.argv.includes("--pr11") && !name.startsWith("pr11-")) return;
    if (
      !onboardingOnly &&
      !name.startsWith("public-profile-") &&
      !name.startsWith("track-exercise-") &&
      !name.startsWith("lesson-") &&
      !name.startsWith("quiz-flow-") &&
      !name.startsWith("quiz-buttons-") &&
      !name.startsWith("publish-quiz-wording-warning-") &&
      !name.startsWith("invite-audit-required-") &&
      !name.startsWith("practice-reask-") &&
      !name.startsWith("track-header-") &&
      flow !== "--topic-header" &&
      !name.startsWith("pr12-") &&
      !name.startsWith("pr11-") &&
      !name.startsWith("pr9-") &&
      !process.argv.includes("--include-pr8")
    )
      return;
    const options = {
      path: directory + "/" + name + ".png",
      animations: "disabled",
    };
    if (locator) {
      // Keep the whole row clear of the fixed mobile tab bar.
      await locator.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await locator.screenshot(options);
    } else await page.screenshot({ ...options, fullPage });
    console.log(name);
  };
  if (flow === "--quiz-signals") {
    await checkQuizSignals({ page, owner, visit, shot });
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--topic-header") {
    await checkTopicHeader({ db, page, owner, visit, shot, screenshotSlug, cascade });
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--topic-completion") {
    await checkTopicCompletion({ page, owner, visit, shot });
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--google-signin") {
    await signIn("consent", "google");
    assert.equal((await (await request.get(origin + "/api/me")).json()).user.id, me.user.id);
    await owner.updateProfile({ onboardedAt: new Date() });
    async function capture(path, theme, width, name) {
      await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
      await page.setViewportSize({ width, height: 900 });
      await visit(path);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(new URL(page.url()).pathname, path);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: directory + "/" + name + ".png", animations: "disabled" });
    }
    await capture("/settings", "light", 1440, "settings-light-1440");
    await page.getByRole("button", { name: "Unlink Google" }).waitFor();
    await context.clearCookies();
    await capture("/signin", "light", 1440, "signin-light-1440");
    await page.getByRole("link", { name: "Continue with Google" }).waitFor();
    await capture("/signin", "dark", 390, "signin-dark-390");
    await capture("/privacy", "light", 1440, "privacy-light-1440");
    await page.getByRole("heading", { name: "Privacy Policy" }).waitFor();
    assert.deepEqual(errors, []);
    return;
  }
  async function captureOverlay() {
    const previous = page.viewportSize();
    const kept = await context.cookies();
    await context.addCookies([{ name: "startodel-theme", value: "light", url: origin }]);
    for (const [locale, path] of [
      ["ru", "/ru/overlay"],
      ["en", "/overlay"],
    ]) {
      await visit(path + "?demo=1");
      await page.evaluate(() => document.fonts.ready);
      const overlay = page.locator(".s-overlay");
      await overlay.waitFor();
      assert.equal(await page.locator(".s-site, .s-footer, .s-shell, .s-focus").count(), 0);
      assert.equal(await overlay.evaluate((el) => getComputedStyle(el).colorScheme), "dark");
      for (const [width, height] of [
        [320, 500],
        [380, 720],
        [440, 800],
        [1280, 900],
      ]) {
        await page.setViewportSize({ width, height });
        const bounds = await page.evaluate(() => {
          const column = document.querySelector(".s-overlay__column").getBoundingClientRect();
          return {
            top: column.top,
            right: column.right,
            bottom: column.bottom,
            width: column.width,
            backgrounds: [
              document.documentElement,
              document.body,
              document.querySelector(".s-root"),
              document.querySelector(".s-overlay"),
            ].map((el) => getComputedStyle(el).backgroundColor),
            overflow:
              document.documentElement.scrollWidth > innerWidth ||
              document.documentElement.scrollHeight > innerHeight,
          };
        });
        assert(
          bounds.top >= 0 &&
            bounds.width <= 384 &&
            Math.abs(width - bounds.right) <= 9 &&
            Math.abs(height - bounds.bottom) <= 9,
          locale + ":" + width + " " + JSON.stringify(bounds),
        );
        assert(!bounds.overflow);
        for (const label of await page.locator(".s-overlay__metrics dt").all()) {
          assert(
            await label.evaluate((dt) => {
              const parts = [...dt.querySelectorAll("span")];
              return (
                parts.length === 2 &&
                parts.every((span) => {
                  const text = document.createRange();
                  text.selectNodeContents(span);
                  const rects = [...text.getClientRects()];
                  return rects.length === 1 && rects[0].width <= dt.clientWidth + 1;
                })
              );
            }),
            locale + ":" + width + " orphan/overflowing metric label",
          );
        }
        assert(bounds.backgrounds.every((x) => x === "rgba(0, 0, 0, 0)"));
        if (width === 380 && !cascade) {
          const buffer = await page.screenshot({
            path: directory + "/overlay-" + locale + "-380.png",
            animations: "disabled",
            omitBackground: true,
          });
          const cornerAlpha = await page.evaluate(
            async (src) => {
              const img = new Image();
              img.src = src;
              await img.decode();
              const canvas = document.createElement("canvas");
              const ctx = canvas.getContext("2d");
              ctx.drawImage(img, 0, 0);
              return ctx.getImageData(0, 0, 1, 1).data[3];
            },
            "data:image/png;base64," + buffer.toString("base64"),
          );
          assert.equal(cornerAlpha, 0);
        }
      }
    }
    const probe = await context.newPage();
    try {
      // Advance the actual browser timers, without a 30s sleep in screenshots CI.
      await probe.clock.install();
      let polls = 0;
      const frame = {
        generatedAt: new Date().toISOString(),
        metrics: { onlineNow: 42, newcomers24h: 2, completions24h: 15 },
        feed: [
          {
            id: "local-event",
            kind: "lesson_read",
            handle: null,
            trackTitle: "Public track",
            itemTitle: "Local poll fixture",
            detail: null,
            at: new Date().toISOString(),
          },
        ],
      };
      frame.feed = [
        ...frame.feed,
        ...Array.from({ length: 5 }, (_, i) => ({
          ...frame.feed[0],
          id: "local-" + i,
          handle: "fixture" + i,
          kind: i === 4 ? "new_learner" : "quiz_passed",
          itemTitle: null,
          trackTitle: null,
        })),
      ];
      const changed = { ...frame, metrics: { ...frame.metrics, onlineNow: 43 } };
      const nextEvent = {
        ...frame.feed[0],
        id: "added",
        handle: "fresh",
        itemTitle: null,
        trackTitle: null,
      };
      const responses = [
        { json: frame },
        {
          json: {
            ...frame,
            generatedAt: new Date(Date.parse(frame.generatedAt) + 10000).toISOString(),
          },
        },
        { json: changed },
        { status: 503 },
        { json: { ...changed, feed: [nextEvent, ...frame.feed.slice(0, 5)] } },
        { json: { ...changed, feed: [] } },
      ];
      await probe.route("**/api/public/overlay", (route) => route.fulfill(responses[polls++]));
      await probe.setViewportSize({ width: 380, height: 720 });
      // Watch both node identity and layout at mutations: a transient seventh
      // row can shift the header for a frame without replacing a single node.
      const watch = () =>
        probe.evaluateHandle(() => {
          const header = document.querySelector(".s-overlay__header");
          const metrics = document.querySelector(".s-overlay__metrics");
          const card = document.querySelector(".s-overlay__feed");
          const list = card.querySelector("ol");
          const nums = [...metrics.querySelectorAll("dd")];
          // A first live poll can replace all SSR fixtures. A leaving row is
          // deliberately retained out of flow until Chromium finishes its
          // transition; it is not part of the current keyed snapshot.
          const activeRows = () => [
            ...list.querySelectorAll(":scope > li:not(.s-overlay-event-leave-active)"),
          ];
          const rows = activeRows();
          const initial = header.getBoundingClientRect().top;
          const state = {
            header,
            metrics,
            card,
            list,
            nums,
            rows,
            activeRows,
            initial,
            maxJump: 0,
          };
          const observer = new MutationObserver(() => {
            state.maxJump = Math.max(
              state.maxJump,
              Math.abs(header.getBoundingClientRect().top - initial),
            );
          });
          observer.observe(card, { subtree: true, childList: true });
          return { ...state, read: () => state.maxJump, stop: () => observer.disconnect() };
        });
      const stable = (handle, n, offset = 0) =>
        handle.evaluate(
          (s, [n, offset]) => ({
            shell:
              s.header === document.querySelector(".s-overlay__header") &&
              s.card === document.querySelector(".s-overlay__feed") &&
              s.metrics === document.querySelector(".s-overlay__metrics") &&
              s.list === s.card.querySelector("ol") &&
              s.nums.every((v, i) => v === s.metrics.querySelectorAll("dd")[i]),
            rows:
              s.rows.length === 6 &&
              s.activeRows().length === 6 &&
              s.rows.slice(0, n).every((v, i) => v === s.activeRows()[i + offset]),
            order: s.activeRows().map((e) => e.innerText),
            previous: s.rows.map((e) => e.innerText),
            maxJump: s.read(),
          }),
          [n, offset],
        );
      const assertStable = async (handle, n, offset = 0) => {
        await probe.clock.runFor(250);
        const result = await stable(handle, n, offset);
        assert(result.shell && result.rows && result.maxJump < 1, JSON.stringify(result));
      };
      const ready = () => probe.waitForFunction(() => window.useNuxtApp?.().isHydrating === false);
      await probe.goto(origin + "/overlay?demo=1");
      await ready();
      const demoMetric = probe.locator(".s-overlay__metrics dd").last();
      const before = Number(await demoMetric.textContent());
      const demoWatch = await watch();
      await probe.clock.fastForward(11000);
      await probe.waitForFunction(
        (initial) =>
          Number(document.querySelector(".s-overlay__metrics > :last-child dd").textContent) >
          initial,
        before,
      );
      await assertStable(demoWatch, 5, 1);
      await demoWatch.evaluate((s) => s.stop());
      assert.equal(polls, 0, "demo must never poll the live endpoint");
      await probe.goto(origin + "/overlay");
      await ready();
      assert.equal(polls, 0, "live page hydrates with its SSR snapshot");
      const next = async () => {
        const response = probe.waitForResponse(
          (response) => response.url() === origin + "/api/public/overlay",
        );
        await probe.clock.fastForward(10000);
        return (await response).status();
      };
      assert.equal(await next(), 200);
      await probe.getByText("Local poll fixture").waitFor();
      assert.equal((await probe.locator(".s-overlay__metrics dd").allTextContents())[0], "42");
      await probe.clock.runFor(250);
      assert.equal(
        await probe.locator(".s-overlay__subject").getByText("Personal track").count(),
        4,
      );
      assert.equal(await probe.locator('[data-kind="new_learner"] .s-overlay__subject').count(), 0);
      const liveWatch = await watch();
      assert.equal(await next(), 200); // same feed, newer generatedAt
      await assertStable(liveWatch, 6);
      assert.equal(await next(), 200); // metrics only
      await probe.waitForFunction(
        () => document.querySelector(".s-overlay__metrics dd").textContent === "43",
      );
      await assertStable(liveWatch, 6);
      assert.equal(await next(), 503); // retain last good data
      await assertStable(liveWatch, 6);
      assert.equal(await probe.getByText("Local poll fixture").count(), 1);
      assert.equal(await next(), 200);
      await probe.getByText("@fresh").waitFor();
      await assertStable(liveWatch, 5, 1);
      await liveWatch.evaluate((s) => s.stop());
      assert.equal(await next(), 200);
      await probe.locator(".s-overlay__empty").waitFor();
      assert.equal(polls, 6);
    } finally {
      await probe.close();
    }
    if (previous) await page.setViewportSize(previous);
    await context.clearCookies();
    if (kept.length) await context.addCookies(kept);
  }
  if (overlayOnly || (!flow && !cascade)) await captureOverlay();
  if (overlayOnly) {
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--code-run") {
    await owner.updateProfile({ onboardedAt: new Date() });
    await checkCodePanel({ page, owner, visit, shot, runner });
    const topic = await owner.upsertTopic({ slug: "workers", title: "Worker threads" });
    const lesson = await owner.createLesson({
      topicId: topic.id,
      title: "Start a worker",
      blocks: [
        {
          type: "code",
          id: "workers",
          language: "js",
          runnable: true,
          runtime: "node-26",
          entry: "main.js",
          files: [
            {
              path: "main.js",
              code: "import { Worker } from 'node:worker_threads';\nnew Worker('./worker.js');",
            },
            { path: "worker.js", code: "console.log('Worker ready');" },
          ],
          explanation: "The worker loads its own file and prints one line.",
        },
        {
          type: "code",
          id: "annotated",
          language: "js",
          runnable: true,
          runtime: "node-26",
          entry: "main.js",
          files: [
            {
              path: "main.js",
              code: "import { Worker } from 'node:worker_threads';\nconst file = './worker.js';\nnew Worker(file);",
              notes: [
                { line: 1, text: "The **Worker** constructor starts a separate thread." },
                { from: 2, to: 3, text: "The path tells the worker to load `worker.js`." },
              ],
            },
            {
              path: "worker.js",
              code: "console.log('Worker ready');",
              notes: [{ line: 1, text: "The message comes from the new thread." }],
            },
          ],
          explanation: "Find the thread that prints the message.",
        },
        {
          type: "code",
          id: "predict",
          language: "js",
          runnable: true,
          runtime: "node-26",
          entry: "main.js",
          prediction: "Which message prints first, ready or sum?",
          explanation: "The main thread prints ready before handling the message.",
          files: [
            {
              path: "main.js",
              code: "import { Worker } from 'node:worker_threads';\nconst job = new Worker('./worker.js');\njob.once('message', n => console.log('sum', n));\nconsole.log('ready');",
              notes: [
                { line: 2, text: "The worker starts on another thread." },
                { line: 3, text: "The handler waits for the current work to finish." },
                { line: 4, text: "This call runs immediately." },
              ],
            },
            {
              path: "worker.js",
              code: "import { parentPort } from 'node:worker_threads';\nparentPort.postMessage(3 + 5);",
              notes: [{ line: 2, text: "The worker sends the sum back." }],
            },
          ],
        },
        { type: "theory", id: "next", markdown: "Each thread runs its own JavaScript." },
      ],
    });
    const drawer = page.locator(".s-modal--code[role=dialog]");
    async function openCode(selector, name = en.run.tryIt) {
      await page.locator(selector).getByRole("button", { name, exact: true }).click();
      await drawer.waitFor();
      return drawer;
    }
    async function closeCode() {
      await drawer.getByRole("button", { name: en.ui.close, exact: true }).click();
      await drawer.waitFor({ state: "hidden" });
    }
    for (const theme of ["light", "dark"])
      for (const width of [1440, 390]) {
        await page.emulateMedia({ colorScheme: theme });
        // Keep tall mobile examples clear of the sticky showcase navigation.
        await page.setViewportSize({ width, height: 1500 });
        for (const [name, path, selector, output = "Worker ready"] of [
          ["single", "/design/components", "#specimen-code-run", "42"],
          ["python", "/design/components", "#specimen-code-python", "[0, 1, 4, 9]"],
          ["showcase", "/design/components", "#specimen-code-group"],
          ["group", "/lessons/" + lesson.id, "#lesson-block-workers"],
        ]) {
          await visit(path);
          const block = await openCode(selector);
          await block.locator(".cm-content:visible").waitFor();
          await block.getByRole("button", { name: "Run", exact: true }).click();
          await block.getByText(output, { exact: true }).waitFor();
          assert.equal(await block.getByRole("button", { name: "Copy" }).count(), 1);
          await page.evaluate(() => document.fonts.ready);
          assert.ok(await block.evaluate((el) => el.scrollWidth <= el.clientWidth));
          await shot(`lesson-run-${name}-${theme}-${width}`, { locator: block });
          if (name === "python") {
            await block.locator(".cm-content span").filter({ hasText: /^for$/ }).waitFor();
          }
          await closeCode();
          if (name === "single" || name === "group") {
            const group = name === "group";
            const example = await openCode(
              group ? "#lesson-block-predict" : "#specimen-code-prediction",
            );
            const input = example.getByRole("textbox", { name: "Your prediction", exact: true });
            const run = example.getByRole("button", { name: "Run", exact: true });
            const skip = example.getByRole("button", { name: "Skip and just run" });
            const lead = example.getByText(
              group ? /The main thread prints ready/ : /The timer waits/,
            );
            const notes = example.locator(".s-code__notes");
            const capture = async (state) => {
              assert.ok(
                await example.evaluate((el) =>
                  [el, ...el.querySelectorAll("pre")].every(
                    (node) => node.scrollWidth <= node.clientWidth,
                  ),
                ),
              );
              await shot(`lesson-predict-${name}-${state}-${theme}-${width}`, { locator: example });
            };
            assert.equal(await input.count(), 1);
            assert.equal(await input.getAttribute("maxlength"), "500");
            assert.equal(await run.count(), 0);
            assert.ok(await skip.isEnabled());
            await input.fill("   \n");
            assert.equal(await run.count(), 0);
            assert.equal(await lead.count(), 0);
            assert.equal(await notes.count(), 0);
            if (group) {
              assert.ok(await page.locator("#lesson-block-next").isVisible());
              await example.getByRole("tab", { name: "worker.js" }).click();
              assert.equal(await notes.count(), 0);
              await example.getByRole("tab", { name: /main.js/ }).click();
              runner.result.stdout = "ready\nsum 8\n";
            }
            await example.locator("pre code span[style]").first().waitFor();
            await input.fill("");
            await capture("before");
            const answer = group ? "sum 8\nready" : "timer\nnow";
            await input.fill(answer);
            assert.ok(await run.isEnabled());
            assert.equal(await skip.count(), 0);
            const request = group && page.waitForRequest("**/code/predict/run");
            await run.press("Enter");
            if (request) {
              const { files } = lesson.blocks[2];
              assert.deepEqual((await request).postDataJSON(), {
                files: Object.fromEntries(files.map(({ path, code }) => [path, code])),
              });
            }
            const output = example.locator(".s-output");
            await output.waitFor();
            if (group) runner.result.stdout = "Worker ready\n";
            assert.equal(
              await output.locator(".s-output__streams pre").first().textContent(),
              group ? "ready\nsum 8\n" : "now\ntimer\n",
            );
            assert.equal(await input.count(), 0);
            assert.ok(await lead.isVisible());
            assert.equal(await notes.isVisible(), group);
            assert.ok(await example.getByText("Your prediction", { exact: true }).isVisible());
            const prediction = example.locator(".s-program__prediction pre");
            assert.equal(await prediction.textContent(), answer);
            assert.ok(await example.locator('[role="status"]:focus').count());
            const left = await prediction.boundingBox();
            const right = await output.locator(".s-output__streams").boundingBox();
            assert.ok(
              width === 390 ? left.y + left.height <= right.y : left.x + left.width <= right.x,
            );
            await capture("after");
            if (!group) {
              await example.getByRole("button", { name: en.run.walkthrough }).click();
              assert.ok(await notes.isVisible());
            }
            await closeCode();
          }
          for (const id of name === "single"
            ? ["specimen-code-notes", "specimen-code-file-notes"]
            : name === "group"
              ? ["lesson-block-annotated"]
              : []) {
            const specimen = await openCode(
              "#" + id,
              id === "specimen-code-notes" ? en.run.inspect : en.run.tryIt,
            );
            await specimen.locator("pre code span[style]").first().waitFor();
            await specimen.locator("li button").last().focus();
            await page.evaluate(() => document.fonts.ready);
            assert.ok(
              await specimen.evaluate((el) =>
                [el, ...el.querySelectorAll("pre, ol")].every(
                  (node) => node.scrollWidth <= node.clientWidth,
                ),
              ),
            );
            await shot(`lesson-${id.replace("lesson-block-", "")}-${theme}-${width}`, {
              locator: specimen,
            });
            await closeCode();
          }
        }
      }
    await openCode("#lesson-block-workers");
    const editor = drawer.locator(".cm-content:visible");
    const refresh = () => page.evaluate(() => window.useNuxtApp().callHook("app:data:refresh"));
    await editor.click();
    await page.keyboard.insertText("localEdit");
    await refresh();
    assert.match(await editor.innerText(), /localEdit/);
    lesson.blocks[0].files[0].code = "updated()";
    await owner.updateLesson(lesson.id, { blocks: lesson.blocks });
    await refresh();
    assert.equal(await editor.innerText(), "updated()");
    assert.deepEqual(errors, []);
    return;
  }
  async function captureTrackExercises() {
    await signIn("reader-member");
    const { user } = await (await request.get(origin + "/api/me")).json();
    const learner = forUser(db, user.id);
    await learner.updateProfile({ onboardedAt: new Date() });
    for (const locale of ["en", "ru"])
      await checkTrackExercisePage({ page, owner, learner, visit, runner, shot, locale });
    // The screenshots job uploads PNGs from this directory. Fail if either
    // kind was filtered out, even when the walkthrough itself succeeded.
    if (!cascade && !pr12 && !flags.has("--pr11")) {
      for (const locale of ["en", "ru"])
        for (const state of [
          "answer-text",
          "answer-number",
          "order-initial",
          "order-moved",
          "order-wrong",
          "order-solved",
        ])
          for (const width of [1440, 390]) {
            const name = ["track-exercise", locale, state, width].join("-") + ".png";
            assert.ok((await stat(resolve(directory, name))).size > 0, name);
          }
    }
  }
  if (flow === "--track-exercise") {
    await captureTrackExercises();
    assert.deepEqual(errors, []);
    return;
  }
  if (flow === "--lesson-blocks") {
    await owner.updateProfile({ onboardedAt: new Date() });
    await checkLessonBlocks({ page, owner, visit, shot, cascade, deterministic });
    assert.deepEqual(errors, []);
    return;
  }
  if (oauthOnly || !flow) {
    await signIn("settings");
    const account = await (await request.get(origin + "/api/me")).json();
    await checkOAuth({
      page,
      visit,
      request,
      origin,
      publicOrigin,
      directory,
      cascade,
      deterministic,
      owner: forUser(db, account.user.id),
      db,
    });
    if (oauthOnly) {
      assert.deepEqual(errors, []);
      return;
    }
    await signIn("bob");
    await page.setViewportSize({ width: 1280, height: 900 });
  }
  if ((cascade && !flow) || signinOnly) {
    await visit("/signin");
    await checkSignIn({
      page,
      visit,
      context,
      directory,
      cascade,
      deterministic,
      mail,
      db,
      signIn,
    });
    if (signinOnly) {
      assert.deepEqual(errors, []);
      return;
    }
    await signIn("bob");
  }
  if ((cascade && !flow) || progressOnly) {
    await checkProgress({
      db,
      page,
      visit,
      directory:
        process.env.PROGRESS_SCREENSHOT_DIR ||
        (progressOnly ? directory : process.env.SCREENSHOT_DIR),
      cascade,
      signInOwner: async (login) => {
        await signIn(login);
        const { user } = await (await request.get(origin + "/api/me")).json();
        return forUser(db, user.id);
      },
    });
    if (progressOnly) {
      assert.deepEqual(errors, []);
      return;
    }
    await signIn("bob");
    await page.setViewportSize({ width: 1280, height: 900 });
    await visit("/dashboard");
    await checkCascade(page, "/dashboard");
  }
  await checkOnboarding({
    page,
    visit,
    owner,
    origin,
    publicOrigin,
    cascade,
    shot,
    directory: onboardingOnly || process.env.SCREENSHOT_DIR ? directory : undefined,
  });
  await checkConnectAnother({ page, visit, request, origin, directory, cascade });
  if (onboardingOnly) {
    assert.deepEqual(errors, []);
    return;
  }
  const onboardingRequest = (r) => r.url() === origin + "/api/dashboard/onboarding";
  const fullDashboardRequest = (r) =>
    ["/api/dashboard", "/api/progress", "/api/reviews"].includes(new URL(r.url()).pathname);
  const dashboardRequest = (r) => onboardingRequest(r) || fullDashboardRequest(r);
  const expectQuiet = () =>
    assert.rejects(page.waitForRequest(dashboardRequest, { timeout: 5500 }), {
      name: "TimeoutError",
    });
  if (cascade) {
    await checkCascade(page, "/dashboard");
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await Promise.all([
      expectQuiet(),
      page.evaluate(() => window.dispatchEvent(new Event("focus"))),
    ]);
    await Promise.all([
      page.waitForResponse(onboardingRequest, { timeout: 3000 }),
      page.evaluate(() => {
        Reflect.deleteProperty(document, "visibilityState");
        document.dispatchEvent(new Event("visibilitychange"));
      }),
    ]);
  }
  // An unchanged board stays usable after a failed probe, without reloading any full API.
  const board = await (await request.get(origin + "/api/dashboard")).json();
  assert.equal(board.tracks.length, 0);
  const backgroundReads = [];
  const countFullReads = (r) => {
    if (fullDashboardRequest(r)) backgroundReads.push(r.url());
  };
  page.on("request", countFullReads);
  await page.route("**/api/dashboard/onboarding", (route) => route.fulfill({ status: 503 }), {
    times: 1,
  });
  await page.waitForResponse(
    (response) => onboardingRequest(response) && response.status() === 503,
  );
  const retryProbe = await page.waitForResponse(onboardingRequest);
  assert.deepEqual(await retryProbe.json(), {
    hasTrack: false,
    hasConnectedAgent: board.hasConnectedAgent,
  });
  page.off("request", countFullReads);
  assert.deepEqual(backgroundReads, []);
  const connection = await owner.mcpTokens.create("Second client");
  const ping = await request.post(origin + "/mcp", {
    headers: {
      authorization: "Bearer " + connection.token,
      accept: "application/json, text/event-stream",
    },
    data: { jsonrpc: "2.0", id: 1, method: "ping", params: {} },
  });
  assert.ok(ping.ok());
  await page.getByText(en.dashboard.waiting, { exact: true }).waitFor();
  if (cascade) await checkCascade(page, "/dashboard");
  await context.grantPermissions(["clipboard-write"], { origin });
  await page.getByRole("button", { name: "Copy prompt" }).click();
  await page
    .getByRole("status")
    .filter({ hasText: "Copied. Paste it into your agent’s chat" })
    .waitFor();
  const docs = [
    "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Event_loop",
    "https://html.spec.whatwg.org/multipage/webappapis.html#event-loops",
    "https://developer.mozilla.org/en-US/docs/Web/API/Window/setTimeout",
    "https://developer.mozilla.org/en-US/docs/Web/API/Window/queueMicrotask",
    "https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame",
    "https://www.w3.org/TR/longtasks-1/?view=spec#sec-intro",
  ];
  const track = await owner.createTrack({
    title: "The browser event loop",
    slug: screenshotSlug("walkthrough-event-loop"),
    description:
      "Trace how the browser schedules JavaScript, handles input and decides when to paint.",
    sources: { docs: docs.slice(0, 5) },
  });
  const topics = await owner.upsertTopics([
    {
      slug: "runtime",
      title: "The runtime",
      summary: "Identify the call stack and the host environment.",
    },
    {
      slug: "tasks",
      title: "Tasks and timers",
      summary: "Follow a timer from registration to the next available task.",
    },
    { slug: "microtasks", title: "Microtasks", summary: "Trace promise callbacks between tasks." },
    {
      slug: "rendering",
      title: "Rendering opportunities",
      summary: "Connect task scheduling to painting.",
    },
  ]);
  const by = Object.fromEntries(topics.map((t) => [t.slug, t]));
  await owner.attachTopics(track.id, ["runtime", "tasks", "microtasks", "rendering"]);
  await owner.addEdges([
    { from: "runtime", to: "tasks" },
    { from: "runtime", to: "microtasks" },
    { from: "tasks", to: "rendering" },
    { from: "microtasks", to: "rendering" },
  ]);
  // Earned Mastery opens the two dependent Topics while this empty Topic remains incomplete.
  await owner.setMastery(by.runtime.id, 3);
  const guide = await readFile(
    resolve(repo, "docs/agent-guide/references/browser-tasks.md"),
    "utf8",
  );
  const examples = JSON.parse(guide.split("```json\n")[1].split("\n```")[0]);
  // The walkthrough exercises these Blocks in order and answers one question per Quiz.
  const blocks = [
    "tasks",
    "order",
    "prediction",
    "order-trace",
    "latency",
    "docs",
    "talk",
    "timers",
  ].map((id) => {
    const block = examples.find((example) => example.id === id);
    assert.ok(block, "Missing walkthrough Block: " + id);
    return block.type === "quiz" ? { ...block, questions: block.questions.slice(0, 1) } : block;
  });
  // Exercise the outline fallback for an older Theory Block alongside authored titles.
  delete blocks.find((b) => b.id === "order-trace").title;
  blocks.splice(
    blocks.findIndex((b) => b.id === "latency") + 1,
    0,
    {
      id: "minimum-delay",
      type: "callout",
      variant: "gotcha",
      title: "A minimum delay",
      markdown: "A zero-delay timer still waits for the current task to finish.",
    },
    {
      id: "measure-delay",
      type: "callout",
      variant: "tip",
      title: "Measure the delay",
      markdown: "Compare two performance.now() readings to measure how late the callback ran.",
    },
  );
  async function checkLesson(prefix, isPublic) {
    const trackPath = prefix + (isPublic ? "/t/" : "/tracks/") + track.slug;
    const crumbs = page.locator(".lesson .s-crumbs");
    assert.deepEqual(await crumbs.locator(".s-crumbs__link, .s-crumbs__here").allTextContents(), [
      track.title,
      "Tasks and timers",
    ]);
    assert.deepEqual(
      await crumbs
        .getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href"))),
      [trackPath, trackPath + (isPublic ? "#topic-tasks" : "?topic=" + by.tasks.id)],
    );
    const previousViewport = page.viewportSize();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(
        await crumbs
          .getByRole("link")
          .evaluateAll((links) => links.every((el) => el.clientWidth >= el.scrollWidth)),
      );
      if (!isPublic && width < 400) {
        const tabs = page.locator(".s-tabbar__item");
        const copy = prefix ? ru : en;
        assert.deepEqual(await tabs.locator(".s-tabbar__label").allTextContents(), [
          copy.nav.dashboard,
          copy.nav.reviews,
          copy.nav.grills,
          copy.nav.progress,
          copy.comments.nav,
          copy.nav.settings,
        ]);
        assert.ok(
          await tabs.evaluateAll((items) =>
            items.every((el) => {
              const { width, height } = el.getBoundingClientRect();
              const label = el.querySelector(".s-tabbar__label");
              return (
                width >= 44 &&
                height >= 44 &&
                label.scrollWidth <= label.clientWidth &&
                label.clientHeight <= 18
              );
            }),
          ),
        );
        if (width === 390)
          assert.equal(
            await tabs.evaluateAll(
              (items) => new Set(items.map((el) => el.getBoundingClientRect().top)).size,
            ),
            1,
          );
      }
    }
    await page.setViewportSize(previousViewport);
    const header = page.locator(".lesson .s-page-header");
    assert.equal(await header.locator("h1").textContent(), lesson.title);
    assert.equal(
      await header.locator(".s-page-header__kicker, .s-page-header__description, .s-badge").count(),
      0,
    );
    assert.ok(
      (await header.locator(".lesson-meta").innerText()).includes(prefix ? "5 мин" : "5 min"),
    );
    assert.equal(await header.locator(".s-mastery").count(), isPublic ? 0 : 1);
    if (isPublic) {
      assert.equal(
        await header.getByRole("link", { name: "@" + me.handle }).getAttribute("href"),
        prefix + profilePath,
      );
      assert.equal(await header.getByTitle(prefix ? "Язык трека" : "Track language").count(), 0);
      assert.equal(
        await page.locator('meta[name="description"]').getAttribute("content"),
        lesson.summary,
      );
    }
    const outline = page.locator(".s-index");
    assert.ok(await outline.isVisible());
    if (!isPublic) {
      const ring = await header.locator(".s-mastery").boundingBox();
      const aside = await page.locator(".lesson__aside").boundingBox();
      assert.equal(ring.x, aside.x);
    }
    assert.equal(await outline.locator("svg:not(.s-index__done)").count(), 0);
    const refs = blocks.map((_, i) => (prefix ? "Б" : "B") + String(i + 1).padStart(2, "0"));
    assert.deepEqual(await outline.locator(".s-index__ref").allTextContents(), refs);
    assert.deepEqual(await page.locator(".s-block__ref").allTextContents(), refs);
    await checkReadingSurfaces(page);
    assert.deepEqual(await outline.locator(".s-index__title").allTextContents(), [
      "Two messages from one click",
      "timers.js",
      prefix ? "Тест · 1 вопрос" : "Quiz · 1 question",
      "A task is one piece of work the browser runs to…",
      "When the timer is late",
      "A minimum delay",
      "Measure the delay",
      blocks.find((b) => b.id === "docs").title,
      blocks.find((b) => b.id === "talk").title,
      prefix ? "Тест · 1 вопрос" : "Quiz · 1 question",
    ]);
    assert.equal(await page.locator(".s-code__title").textContent(), "timers.js");
    assert.equal(
      (await page.locator("#lesson-block-timers .s-code__pre").textContent()).trimEnd(),
      blocks.find((block) => block.id === "timers").questions[0].code.source,
    );
    await shot("lesson-" + (isPublic ? "public-" : "private-") + (prefix ? "ru" : "en"));
    const viewport = page.viewportSize();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      for (const [id, variant, label] of [
        ["latency", "production", prefix ? "В продакшене" : "Production"],
        ["minimum-delay", "gotcha", prefix ? "Нюанс" : "Gotcha"],
        ["measure-delay", "tip", prefix ? "Совет" : "Tip"],
      ]) {
        const anchor = "#lesson-block-" + id;
        const block = page.locator(anchor);
        const kind = block.locator(".s-block__kind");
        assert.equal((await kind.textContent()).trim(), label);
        const matches = await kind.locator("svg").evaluate((svg, markup) => {
          const expected = svg.cloneNode(false);
          expected.innerHTML = markup;
          return svg.isEqualNode(expected);
        }, icons[variant]);
        assert.ok(matches, id + " uses the " + variant + " glyph");
        assert.ok(await block.locator(".s-callout__kind").isHidden());
        assert.ok(await block.locator(".s-callout__body").isVisible());
        const bounds = await kind.boundingBox();
        const box = await block.locator(".s-callout").boundingBox();
        const reference = await page.locator("#lesson-block-order .s-block__kind").boundingBox();
        assert.ok(
          await kind.evaluate((el) => {
            const range = document.createRange();
            range.selectNodeContents(el.lastChild);
            return range.getClientRects().length === 1;
          }),
          label + " fits on one line",
        );
        assert.ok(bounds.y + bounds.height <= box.y, "kind above the Callout");
        assert.ok(Math.abs(bounds.x - reference.x) <= 1, "Block headers align");
        assert.ok(bounds.x >= box.x && bounds.x + bounds.width <= box.x + box.width);
        if (!isPublic)
          await shot(`lesson-callout-${prefix ? "ru" : "en"}-${width}-${variant}`, {
            locator: block,
          });
      }
    }
    await page.setViewportSize(viewport);
    if (isPublic) {
      const shareName = prefix ? "Поделиться" : "Share";
      assert.equal(await header.getByRole("button", { name: shareName, exact: true }).count(), 0);
      await checkShare(prefix + "/t/" + track.slug + "/lessons/" + lesson.id, lesson.title, {
        ru: !!prefix,
        root: ".s-public-lesson-end",
        text: prefix
          ? "Урок из трека «" + track.title + "» на Startodel"
          : "A Lesson from " + track.title + " on Startodel",
      });
    }
  }
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.locator("main").getByRole("link", { name: track.title }).waitFor();
  await page.locator(".s-rail__item--track").filter({ hasText: track.title }).waitFor();
  if (cascade) {
    async function heroStyles(path) {
      await visit(path);
      return page.locator(".s-next").evaluate((card) => {
        const style = (selector) => getComputedStyle(card.querySelector(selector));
        return {
          border: getComputedStyle(card).border,
          background: getComputedStyle(card).backgroundColor,
          padding: style(".s-next__main").padding,
          kicker: style(".s-next__kicker").color,
          title: style(".s-next__title").fontSize,
          status: style(".s-next__why").color,
          button: style(".s-button--primary").backgroundColor,
          arrow: !!card.querySelector(".s-button--primary > svg:last-child"),
          footer: style(".s-next__prompt").backgroundColor,
        };
      });
    }
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"]) {
        await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
        const reference = await heroStyles("/design/screens/dashboard?state=author&chrome=0");
        assert.deepEqual(await heroStyles("/dashboard"), reference);
      }
    }
    await Promise.all([
      expectQuiet(),
      page.evaluate(() => window.dispatchEvent(new Event("focus"))),
    ]);
  }
  // The dashboard specimen above shows a ready Topic that still needs its first Lesson.
  const lesson = await owner.createLesson({
    topicId: by.tasks.id,
    title: "When does a timer run?",
    summary: "Trace a timer callback through a single browser task.",
    blocks,
  });
  for (const path of ["/ru/dashboard", "/ru/progress", "/progress", "/dashboard"]) {
    await visit(path);
    const strip = path.endsWith("/dashboard")
      ? page.locator(".s-agenda__progress .s-trackstrip")
      : page.locator(".s-trackstrip").filter({ hasText: track.title });
    assert.deepEqual(await strip.locator(".s-trackstrip__cells i").allTextContents(), [
      "3",
      "0",
      "0",
      "0",
    ]);
    assert.equal(await strip.locator(".s-badge").count(), 0);
  }
  await shot("dashboard");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator("main").getByRole("link", { name: track.title }).click();
  const sources = page.getByRole("region", { name: "Track Sources" });
  await sources.waitFor();
  assert.equal(await sources.getByRole("link").count(), 5);
  assert.equal(await sources.getByRole("button").count(), 0);
  const header = page.locator(".s-track-about");
  const lessonAction = page.locator(".s-next-lesson");

  async function editLanguage(hint) {
    await page.getByRole("button", { name: en.track.actions, exact: true }).click();
    const item = page.getByRole("menuitem", { name: new RegExp(en.trackLanguage.source) });
    await item.getByText(hint, { exact: true }).waitFor();
    await item.click();
  }
  await editLanguage(en.trackLanguage.english);
  const field = page.getByRole("combobox", { name: en.trackLanguage.source, exact: true });
  await field.click();
  await page.getByRole("option", { name: "Other language" }).click();
  const customTag = page.getByRole("textbox", { name: "Language tag" });
  await customTag.fill("PT-BR");
  const saveLanguage = page.getByRole("button", { name: "Save language" });
  assert.ok(await saveLanguage.isDisabled());
  await customTag.fill("pt-br");
  if (cascade) await checkCascade(page, "/tracks/" + track.slug);
  await saveLanguage.click();
  await field.waitFor({ state: "hidden" });
  await editLanguage("pt-br");
  await field.click();
  await page.getByRole("option", { name: "English" }).click();
  await saveLanguage.click();
  await field.waitFor({ state: "hidden" });
  await editLanguage(en.trackLanguage.english);
  await field.waitFor();
  await page.keyboard.press("Escape");

  const pitch =
    "Trace the browser event loop from a timer callback through the microtask queue to the next paint. Use the performance timeline to explain why a busy page misses a frame.";
  const overview = "Read a browser trace alongside the HTML specification.";
  const outcomes = ["Identify the next task.", "Explain when a frame can paint."];
  const description = [pitch, overview, outcomes.map((line) => "- " + line).join("\n")].join(
    "\n\n",
  );
  await owner.updateTrack(track.id, { description, sources: { docs } });
  for (const prefix of ["/ru", ""]) {
    const locale = prefix ? "ru" : "en";
    await visit(prefix + "/tracks/" + track.slug);
    await page.setViewportSize({ width: 390, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    const start = lessonAction.getByRole("link", { name: prefix ? "Начать" : "Start" });
    assert.equal(
      await start.getAttribute("href"),
      prefix + "/lessons/" + lesson.id + "?track=" + track.slug,
    );
    const actions = page.getByRole("button", {
      name: prefix ? "Действия с треком" : "Track actions",
    });
    assert.ok(await actions.isVisible());
    const about = page.getByRole("button", { name: (prefix ? ru : en).track.about, exact: true });
    await about.click();
    const lead = header.getByRole("paragraph").filter({ hasText: pitch });
    assert.equal(await lead.innerText(), pitch);
    assert.ok(await lead.evaluate((el) => el.scrollHeight <= el.clientHeight));
    for (const text of [overview, ...outcomes])
      assert.ok(!(await header.innerText()).includes(text));
    assert.equal(
      await header
        .getByRole("button", {
          name: prefix ? /Показать полностью|Свернуть/ : /Show more|Show less/,
        })
        .count(),
      0,
    );
    await about.click();
    await shot("track-header-" + locale + "-390", { fullPage: false });
    await page.setViewportSize({ width: 1440, height: 900 });
    const board = page.locator(".s-board");
    const title = prefix ? "Карта тем" : "Topic map";
    await page.getByRole("button", { name: title }).click();
    await board.waitFor();
    const parts = board.locator(".s-part");
    const blocked = parts.filter({ hasText: "Rendering opportunities" });
    await blocked.waitFor();
    await checkTopicSurfaces(parts);
    assert.equal(await blocked.locator(".s-part__head > svg").count(), 1);
    assert.equal(await blocked.locator(".s-part__state").count(), 0);
    const sibling = (tag) => parts.filter({ hasText: tag }).boundingBox();
    const upper = await sibling(prefix ? "Т02" : "T02");
    const lower = await sibling(prefix ? "Т03" : "T03");
    assert.ok(upper.y < lower.y && Math.abs(upper.x - lower.x) < 1);
    assert.deepEqual(
      await board.locator(".s-legend__keys li").allTextContents(),
      prefix ? ["Пройдена", "Доступна", "Закрыта"] : ["Completed", "Available", "Locked"],
    );
    assert.equal(
      (await board.locator(".s-legend__readout span").allTextContents()).join(" "),
      prefix
        ? "Пройдено 0 из 4 · 3 доступны · 1 закрыта"
        : "Topics completed: 0 of 4 · 3 available · 1 locked",
    );
    await page.getByRole("button", { name: (prefix ? ru : en).track.backToProgramme }).click();
    await page.locator(".s-course").waitFor();
    assert.equal(await page.locator(".s-course__row").count(), 4);
    await page.getByRole("button", { name: title }).click();
    await shot("track-header-" + locale + "-1440", { fullPage: false });
  }
  async function checkTrackSources() {
    const links = sources.getByRole("link");
    assert.equal(await links.count(), 5);
    await sources.getByRole("button", { name: "Show all 6" }).click();
    assert.equal(await links.count(), 6);
    assert.equal(
      await sources
        .getByRole("link", { name: "w3.org/TR/longtasks-1", exact: true })
        .getAttribute("href"),
      docs[5],
    );
    await sources.getByRole("button", { name: "Show less" }).click();
    assert.equal(await links.count(), 5);
  }
  await checkTrackSources();
  const node = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Tasks and timers" })
    .getByRole("button", { name: /Tasks and timers/ });
  // The page already opens this Topic: it is the Track Graph's next Topic.
  // Clicking a selected part clears the selection.
  if ((await node.getAttribute("aria-pressed")) !== "true") await node.click();
  await page.locator("main").getByRole("link", { name: lesson.title }).waitFor();
  assert.equal(await page.locator(".s-canvas .vue-flow__edge .s-trace").count(), 4);
  const card = page.locator(".s-topic");
  assert.equal(await card.getByText("tasks", { exact: true }).count(), 0);
  const meter = card.getByRole("img", { name: "Mastery 0 of 4, don't know" });
  assert.equal(await meter.locator(".s-mastery__level").innerText(), "0");
  assert.equal(await meter.locator(".s-mastery__name").innerText(), "don't know");
  await shot("track-graph");
  const lessonApi = "/api/lessons/" + lesson.id;
  let enriched = false;
  await page.route("**" + lessonApi, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    for (const block of json.lesson.blocks) {
      if (block.type === "quiz") {
        for (const q of block.questions)
          Object.assign(q, { correctIndex: 0, explanation: "Preloaded explanation" });
      }
    }
    enriched = true;
    await route.fulfill({ response, json });
  });
  await lessonAction.getByRole("link", { name: "Start" }).click();
  const timersQuiz = page.locator("#lesson-block-timers");
  await timersQuiz.waitFor();
  assert.ok(enriched);
  const projected = await page.evaluate((id) => {
    const payload = Object.values(window.useNuxtApp().payload.data).find(
      (data) => data?.lesson?.id === id,
    );
    return payload.lesson.blocks;
  }, lesson.id);
  function checkReadingBlocks(blocks) {
    for (const block of blocks) {
      if (block.type === "quiz") {
        for (const question of block.questions) {
          const keys = Object.keys(question).sort();
          const optional = ["code", "explanationLang"].filter((key) => keys.includes(key));
          assert.deepEqual(keys, [...optional, "lang", "options", "prompt"].sort());
        }
      }
    }
  }
  checkReadingBlocks(projected);
  const rendered = await page.locator("main").innerText();
  assert.doesNotMatch(rendered, /Preloaded explanation/);
  assert.equal(await page.locator(".s-quiz .is-correct, .s-quiz__feedback").count(), 0);
  const quizSnippet = blocks.find((block) => block.id === "timers").questions[0].code;
  const codeView = timersQuiz.locator(".s-code__pre--numbered");
  await codeView.locator(".s-code__line > span[style]").first().waitFor();
  assert.equal((await codeView.textContent()).trimEnd(), quizSnippet.source);
  const previousSize = page.viewportSize();
  for (const [width, theme] of [
    [1440, "light"],
    [390, "dark"],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await timersQuiz.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const prompt = await timersQuiz.locator("legend").boundingBox();
    const snippet = await codeView.boundingBox();
    const options = await timersQuiz.locator(".s-quiz__options").boundingBox();
    assert.ok(prompt.y + prompt.height <= snippet.y && snippet.y + snippet.height <= options.y);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (width === 390) assert.ok(await codeView.evaluate((el) => el.scrollWidth > el.clientWidth));
    await page.mouse.move(0, 0);
    await shot(`lesson-quiz-question-code-${theme}-${width}`, { fullPage: false });
  }
  await page.setViewportSize(previousSize);
  await page.emulateMedia({ colorScheme: null });
  await timersQuiz.getByRole("radio", { name: /\bsync$/ }).check();
  await timersQuiz.getByRole("button", { name: en.quiz.submitSure }).click();
  await timersQuiz.getByRole("heading", { name: "Passed · 1 of 1", exact: true }).waitFor();
  assert.ok(await timersQuiz.locator("details[open]").isVisible());
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await timersQuiz.getByRole("button", { name: "Copy" }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), quizSnippet.source);
  const lessonPath = new URL(page.url()).pathname + new URL(page.url()).search;
  const [read] = await Promise.all([
    page.waitForResponse(
      (r) => r.url() === origin + lessonApi + "/read" && r.request().method() === "POST",
    ),
    page.locator(".lesson-end").locator("[data-mark-read]").click(),
  ]);
  assert.ok(read.ok());
  await page.getByRole("dialog", { name: en.lesson.read, exact: true }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).search, lessonPath);
  await visit(lessonPath);
  await page.locator(".lesson__end").getByRole("status").getByText(en.lesson.read).waitFor();
  await page.locator("figure pre code span").first().waitFor();
  await shot("lesson");
  await page.locator(".s-video__poster").click();
  assert.equal(
    await page.locator("iframe[title]").getAttribute("src"),
    "https://www.youtube-nocookie.com/embed/8aGhZQkoFbQ?autoplay=1",
  );
  for (const prefix of ["", "/ru"]) {
    await visit(prefix + "/lessons/" + lesson.id);
    await checkLesson(prefix, false);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  const nextLesson = await owner.createLesson({
    topicId: by.microtasks.id,
    title: "Promise callbacks",
    blocks: [{ type: "theory", markdown: "Promise callbacks run at a microtask checkpoint." }],
  });
  await visit("/tracks/" + track.slug);
  assert.equal(
    await lessonAction.getByRole("link", { name: "Continue", exact: true }).getAttribute("href"),
    "/lessons/" + nextLesson.id + "?track=" + track.slug,
  );
  await page.locator(".s-course__row").filter({ hasText: "Tasks and timers" }).click();
  await page.locator("main").getByRole("link", { name: lesson.title }).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.setViewportSize({ width: 1280, height: 900 });
  const finished = await owner.startGrill({ title: "Inside the runtime", trackId: track.id });
  const previous = await owner.addGrillQuestion(finished.id, {
    topicId: by.runtime.id,
    prompt: "What owns the call stack?",
  });
  await owner.answerGrillQuestion(
    previous.id,
    "The engine manages the stack of active calls.",
    "mcp",
  );
  await owner.judgeGrillQuestion(
    previous.id,
    "strong",
    "Correctly distinguished the engine from its host.",
  );
  const reinforce = await owner.addGrillQuestion(finished.id, {
    topicId: by.rendering.id,
    prompt: "Does every task end in a paint?",
  });
  await owner.answerGrillQuestion(reinforce.id, "The browser can paint after a task.", "mcp");
  await owner.judgeGrillQuestion(
    reinforce.id,
    "partial",
    "Painting is an opportunity. The browser can skip a frame.",
  );
  await owner.finishGrill(finished.id);
  const grill = await owner.startGrill({ title: "Timers and the call stack", trackId: track.id });
  const [weak, waiting] = await owner.addGrillQuestions(grill.id, [
    { topicId: by.tasks.id, prompt: "Can a timer interrupt synchronous JavaScript?" },
    { topicId: by.microtasks.id, prompt: "When do pending promise callbacks run?" },
    { topicId: by.rendering.id, prompt: "What can delay the next paint?" },
    { topicId: by.tasks.id, prompt: "How would you measure the duration of a task?" },
    { topicId: by.microtasks.id, prompt: "What happens if a microtask queues another microtask?" },
    {
      topicId: by.rendering.id,
      prompt: "When would you schedule work with requestAnimationFrame?",
    },
  ]);
  await owner.answerGrillQuestion(weak.id, "Yes, once its delay expires.", "ui");
  await owner.judgeGrillQuestion(
    weak.id,
    "weak",
    "An expired timer queues a task. The current task must finish before the callback can run.",
  );
  const grillViewport = page.viewportSize();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await visit("/ru/grills/" + grill.id);
    const pad = page.locator(".s-strip [aria-current]");
    await pad.waitFor();
    const box = await pad.boundingBox();
    assert.ok(box.width >= 44 && box.height >= 44, JSON.stringify(box));
    for (const colorScheme of ["dark", "light"]) {
      await page.emulateMedia({ colorScheme });
      await shot("pr9-grill-ru-" + width + "-" + colorScheme);
    }
  }
  await page.setViewportSize(grillViewport);
  await visit("/grills/" + grill.id);
  await page
    .getByLabel("Your answer")
    .fill("After the current task returns and before the next task starts.");
  await page.getByRole("button", { name: "Submit answer" }).click();
  await page.getByText("Waiting for your agent", { exact: true }).waitFor();
  assert.equal(
    (await owner.getGrill(grill.id)).questions.find((q) => q.id === waiting.id).answerSource,
    "ui",
  );
  await page.getByRole("button", { name: "Previous" }).click();
  await page.locator(".s-judgment__verdict").getByText("weak", { exact: true }).waitFor();
  await shot("pr9-grill-open");
  await visit("/dashboard");
  await page.getByRole("link", { name: "Continue grill session" }).waitFor();
  await shot("pr9-dashboard-next-up");
  await visit("/grills");
  await page.getByRole("link", { name: finished.title }).waitFor();
  await shot("pr9-grills");
  await page.getByRole("link", { name: finished.title }).click();
  await page.getByText("Rendering opportunities Lessons").waitFor();
  await shot("pr9-grill-summary");
  await db.$client.query(
    "update review_items set due_at=now()-interval '1 day' where user_id=$1 and topic_id=$2",
    [me.user.id, by.tasks.id],
  );
  await visit("/reviews");
  const practiceLink = page.locator('main a[href="/reviews/' + by.tasks.id + '/practice"]');
  await practiceLink.waitFor();
  await shot("pr9-reviews");
  await practiceLink.click();
  async function answerPracticeQuiz({ miss = false, capture = false } = {}) {
    const form = page.locator("form.s-quiz");
    const copy = new URL(page.url()).pathname.startsWith("/ru/") ? ru : en;
    const seen = new Set();
    for (let turn = 0; turn < (miss ? 3 : 2); turn++) {
      const field = form.locator("fieldset");
      await field.locator('input[type="radio"]:enabled').first().waitFor();
      assert.equal(await field.count(), 1);
      const prompt = await field.locator(".s-quiz__text").innerText();
      const snippet = prompt === "What will this print?";
      if (snippet)
        assert.equal(
          (await field.locator(".s-code__pre").textContent()).trimEnd(),
          quizSnippet.source,
        );
      const wrong = !snippet && miss && !seen.has(prompt);
      const option = snippet
        ? /\bsync$/
        : wrong
          ? /message from the timer$/
          : /message from the last line$/;
      await field.getByRole("radio", { name: option }).check();
      seen.add(prompt);
      if (capture && turn === 0) {
        await shot("pr9-review-practice");
        if (cascade) await checkCascade(page, "/reviews/" + by.tasks.id + "/practice");
      }
      await form.getByRole("button", { name: copy.quiz.submitSure, exact: true }).click();
      await field.locator(".s-quiz__feedback").waitFor();
      const next = form.getByRole("button", { name: copy.review.nextQuestion, exact: true });
      if (turn + 1 < (miss ? 3 : 2)) await next.click();
    }
  }
  await answerPracticeQuiz({ capture: true });
  await page.getByRole("button", { name: "Submit Practice Quiz" }).click();
  await page.locator(".outcome__title").filter({ hasText: "2 of 2 correct" }).waitFor();
  if (cascade) await checkCascade(page, "/reviews/" + by.tasks.id + "/practice");
  await page.getByRole("button", { name: "Try again" }).click();
  await answerPracticeQuiz({ miss: true });
  await page.getByRole("button", { name: "Submit Practice Quiz" }).click();
  await page.locator(".outcome__title").filter({ hasText: "1 of 2 correct" }).waitFor();
  const missed = page.getByRole("group", { name: /Which message does this code print first/ });
  assert.ok(
    await missed
      .locator(".s-quiz__option.is-wrong")
      .getByText("The message from the timer", { exact: true })
      .isVisible(),
  );
  assert.ok(
    await missed
      .locator(".s-quiz__option.is-correct")
      .getByText("The message from the last line", { exact: true })
      .isVisible(),
  );
  await missed
    .getByText("The last line prints first because it belongs to the current task.")
    .waitFor();
  await shot("pr9-review-practice-wrong");
  await page.getByRole("button", { name: "Try again" }).click();
  await answerPracticeQuiz();
  await page.getByRole("button", { name: "Submit Practice Quiz" }).click();
  await page.locator(".outcome__title").filter({ hasText: "2 of 2 correct" }).waitFor();
  await page.locator('.s-rail a[href="/progress"]').click();
  await page.getByRole("heading", { name: "Progress", exact: true }).waitFor();
  assert.equal(await page.locator(".s-rail .is-current").getAttribute("href"), "/progress");
  assert.equal(await page.locator(".s-topbar__crumbs").innerText(), "Progress");
  await page.getByRole("columnheader", { name: "Mastery" }).getByRole("button").click();
  const levels = await page.locator("tbody .s-mastery").evaluateAll((meters) =>
    meters.map((meter) => {
      const level = Number(meter.getAttribute("aria-label").match(/^Mastery ([0-4]) of 4,/)[1]);
      const numeral = meter.querySelector(".s-mastery__level")?.textContent;
      if (numeral !== String(level))
        throw new Error("Unexpected visible Mastery numeral at level " + level);
      return level;
    }),
  );
  assert.equal(levels.length, topics.length);
  assert.deepEqual(
    levels.map(Number),
    levels.map(Number).sort((a, b) => a - b),
  );
  await page.getByRole("tab", { name: /Activity/ }).click();
  await page.locator(".s-timeline-item").first().waitFor();
  await shot("pr9-progress");
  await owner.createLesson({
    topicId: by.runtime.id,
    title: "The call stack",
    blocks: [{ type: "theory", markdown: "A synchronous call adds a frame to the stack." }],
  });
  const paintLesson = await owner.createLesson({
    topicId: by.rendering.id,
    title: "Finding a paint in the timeline",
    blocks: [{ type: "theory", markdown: "Find the paint event after the rendering update." }],
  });
  if (cascade) {
    async function audit(path) {
      await visit(path);
      if (await page.locator(".s-editor").count())
        await page.locator(".s-editor .cm-content").first().waitFor();
      await checkCascade(page, new URL(path, origin).pathname);
    }
    const previousViewport = page.viewportSize();
    const frame = (selector) =>
      page.locator(selector).evaluate((el) => {
        const { x, width } = el.getBoundingClientRect();
        return { x, width };
      });
    async function capture(name) {
      if (!process.env.SCREENSHOT_DIR) return;
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.screenshot({ path: directory + "/" + name + ".png", animations: "disabled" });
    }
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      if (width === 1440 && process.env.SCREENSHOT_DIR) {
        await visit("/lessons/" + lesson.id);
        await page.evaluate(() => document.fonts.ready);
        await capture("lesson-en-1440");
      }
      for (const locale of ["en", "ru"]) {
        const prefix = locale === "en" ? "" : "/ru";
        let listFrame;
        let sessionFrame;
        for (const specimen of [false, true]) {
          await visit(
            prefix + (specimen ? "/design/screens/grill?state=sessions&chrome=0" : "/grills"),
          );
          await page.evaluate(() => document.fonts.ready);
          const activeNav = page.locator('nav a[aria-current="page"]:visible');
          assert.equal((await activeNav.textContent()).trim(), prefix ? "Разборы" : "Grills");
          const row = page.locator(".s-grill-row__link").first();
          assert.ok(await row.locator("time").innerText());
          const headingBox = await row.getByRole("heading").boundingBox();
          const badge = row.locator(".s-badge");
          assert.equal((await badge.textContent()).trim(), prefix ? "Разбор идёт" : "Open");
          const badgeBox = await badge.boundingBox();
          assert.ok(headingBox.x + headingBox.width <= badgeBox.x);
          const bounds = await frame(".s-grill-row:first-child");
          if (specimen) assert.deepEqual(bounds, listFrame);
          else listFrame = bounds;
          await capture("grills-" + (specimen ? "specimen-" : "list-") + locale + "-" + width);
          const path = specimen ? "/design/screens/grill?chrome=0" : "/grills/" + grill.id;
          await visit(prefix + path);
          await page.evaluate(() => document.fonts.ready);
          const bench = await frame(".s-bench");
          const shell = await page.locator(".s-shell__main").evaluate((main) => {
            const bounds = main.getBoundingClientRect();
            const style = getComputedStyle(main);
            const left = parseFloat(style.paddingLeft);
            const right = parseFloat(style.paddingRight);
            return {
              x: bounds.x + left,
              width: bounds.width - left - right,
              rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
            };
          });
          const expectedWidth = width === 390 ? shell.width : 54 * shell.rem;
          assert.deepEqual(bench, {
            x: shell.x + (shell.width - expectedWidth) / 2,
            width: expectedWidth,
          });
          if (specimen) assert.deepEqual(bench, sessionFrame);
          else sessionFrame = bench;
          for (const part of [
            ".s-bench__head",
            ".s-strip",
            ".s-question",
            ".s-answer",
            ".s-bench__nav",
          ]) {
            assert.deepEqual(await frame(part), bench, part + " must share the Grill column");
          }
          const progress = page.locator(".s-bench").getByRole("status");
          if (!specimen) {
            assert.equal(
              await progress.innerText(),
              prefix ? "2 ответа из 6 · 1 оценён" : "2 of 6 answered · 1 judged",
            );
            const submit = page.getByRole("button", {
              name: prefix ? "Отправить ответ" : "Submit answer",
            });
            assert.ok(await submit.isDisabled());
            const field = page.getByRole("textbox", { name: prefix ? "Ваш ответ" : "Your answer" });
            await field.fill(
              prefix
                ? "Долгая задача в основном потоке задержит отрисовку кадра."
                : "A long task on the main thread can delay painting the next frame.",
            );
            await field.blur();
            assert.ok(await submit.isEnabled());
          }
          const index = specimen ? "07" : "03";
          const tagPrefix = prefix ? "В" : "Q";
          assert.equal(
            await page.locator(".s-question__number span").first().innerText(),
            tagPrefix + index,
          );
          for (const [pad, number] of [
            [page.locator(".s-strip__pad").first(), "01"],
            [page.locator(".s-strip [aria-current]"), index],
          ]) {
            const label = await pad.getAttribute("aria-label");
            assert.ok(label.startsWith(tagPrefix + number + ": "));
            assert.equal(await pad.getAttribute("title"), label);
          }
          const first = page.getByRole("button", {
            name: prefix ? "К первому вопросу без ответа" : "First unanswered",
            exact: true,
          });
          assert.equal(await first.count(), 0);
          const name = "grill-" + (specimen ? "specimen-" : "session-") + locale + "-" + width;
          await capture(name);
          const currentPad = page.locator(".s-strip [aria-current]");
          await currentPad.press("ArrowLeft");
          assert.ok(await currentPad.evaluate((el) => el === document.activeElement));
          await first.click();
          assert.equal(await first.count(), 0);
          assert.ok(await currentPad.evaluate((el) => el === document.activeElement));
          console.log(name + " · centered bench at x=" + bench.x + ", width=" + bench.width);
        }
      }
    }
    await visit("/design/components");
    const standalone = page.getByRole("figure").filter({ hasText: "Callout · kinds" });
    assert.deepEqual(await standalone.locator(".s-callout__kind:visible").allInnerTexts(), [
      "Tip",
      "Gotcha",
      "Production",
    ]);
    const shellWithActions = page
      .locator(".s-topbar")
      .filter({ has: page.locator(".s-topbar__actions button") })
      .first();
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.ok(await shellWithActions.isVisible(), "desktop top bar keeps its actions");
    await page.setViewportSize({ width: 390, height: 900 });
    const specimenCallout = page
      .locator("#lesson .s-block")
      .filter({ has: page.locator(".s-callout") });
    const margin = await specimenCallout.locator(".s-block__margin").boundingBox();
    const box = await specimenCallout.locator(".s-callout").boundingBox();
    assert.ok(margin.y + margin.height <= box.y, "the narrow specimen stacks the Callout gutter");
    for (const prefix of ["", "/ru"]) {
      await audit(prefix + "/progress");
      const names = page.locator(".s-histogram__name");
      assert.equal(await names.count(), 5);
      const splitWords = await names.evaluateAll((names) =>
        names.flatMap((name) => {
          const split = [];
          for (const word of name.textContent.matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(name.firstChild, word.index);
            range.setEnd(name.firstChild, word.index + word[0].length);
            if (range.getClientRects().length > 1) split.push(word[0]);
          }
          return split;
        }),
      );
      assert.deepEqual(splitWords, []);
      await audit(prefix + "/reviews");
      const todayFits = await page.locator(".s-week__day.is-today").evaluate((cell) => {
        const range = document.createRange();
        range.selectNodeContents(cell.querySelector(".s-week__label"));
        const label = range.getBoundingClientRect();
        const bounds = cell.getBoundingClientRect();
        return label.width > 0 && label.left >= bounds.left && label.right <= bounds.right;
      });
      assert.ok(todayFits, "today label must fit inside its day");
      assert.deepEqual(
        await page.locator(".s-rack__interval").allInnerTexts(),
        [1, 3, 7, 16, 35].map((days) => days + (prefix ? " дн." : " d")),
      );
      assert.doesNotMatch(await page.locator(".s-rack").innerText(), /\bbox\b|коробк/iu);
    }
    await page.setViewportSize(previousViewport);
    for (const path of [
      "/ru/dashboard",
      "/dashboard",
      "/design/screens/track",
      "/design/screens/grill",
      "/ru/design/screens/grill",
      "/design/screens/grill?state=sessions",
      "/ru/design/screens/grill?state=sessions",
      "/design/screens/lesson",
      "/ru/design/screens/lesson",
      "/settings",
      "/tracks/" + track.slug,
      "/topics/" + by.tasks.id,
      "/lessons/" + lesson.id,
      "/ru/lessons/" + lesson.id,
      "/grills",
      "/ru/grills",
      "/grills/" + grill.id,
      "/ru/grills/" + grill.id,
      "/grills/" + finished.id,
    ])
      await audit(path);
    await owner.setTrackVisibility(track.id, "public", true);
    await visit("/t/" + track.slug);
    await page.getByRole("link", { name: "Change visibility" }).click();
    await page.getByRole("dialog", { name: "Track visibility" }).waitFor();
    await checkCascade(page, "/tracks/" + track.slug);
    await context.clearCookies();
    const profile = profilePath;
    const publicTrack = "/t/" + track.slug;
    for (const path of [
      "/ru",
      "/",
      "/terms",
      "/rules",
      profile,
      publicTrack,
      "/design/screens/public-track",
      "/ru/design/screens/public-track",
      publicTrack + "/lessons/" + lesson.id,
    ])
      await audit(path);
    // Compare the responsive Landing composition directly with its reference screen.
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"]) {
        await context.addCookies([{ name: "startodel-theme", value: theme, url: origin }]);
        async function composition(path) {
          await visit(path);
          await page.evaluate(() => document.fonts.ready);
          return page.evaluate(() => {
            return {
              ground: getComputedStyle(document.querySelector("#home")).backgroundColor,
              stage: getComputedStyle(document.querySelector(".s-home-hero__field"))
                .backgroundColor,
              cards: [...document.querySelectorAll("#learning-sample .s-part")].map(
                (el) => getComputedStyle(el).backgroundColor,
              ),
              board: document.querySelectorAll("#learning-sample .s-part").length,
              subjects: [...document.querySelectorAll('#learning-sample [role="radio"]')].map(
                (el) => el.textContent.trim(),
              ),
              blocks: document.querySelectorAll(".landing .s-block").length,
              levels: document.querySelectorAll("#learning-sample figcaption li").length,
              sections: [...document.querySelectorAll(".landing section[id]")].map((el) => el.id),
            };
          });
        }
        const reference = await composition("/design/screens/landing?chrome=0");
        const product = await composition("/");
        assert.deepEqual(product, reference);
        assert.equal(product.board, 5);
        assert.deepEqual(
          product.cards,
          Array(5).fill(theme === "light" ? "rgb(255, 255, 255)" : "rgb(36, 34, 31)"),
        );
        assert.equal(product.ground, theme === "light" ? "rgb(255, 255, 255)" : "rgb(20, 20, 19)");
        assert.equal(product.stage, theme === "light" ? "rgb(250, 246, 239)" : "rgb(29, 28, 26)");
        assert.equal(product.subjects.length, 4);
        assert.deepEqual(product.sections, [
          "home",
          "learning-sample",
          "lesson",
          "practice",
          "reviews",
          "start",
        ]);
        assert.equal(product.blocks, 2);
        assert.equal(product.levels, 5);
        if (process.env.SCREENSHOT_DIR)
          await page.screenshot({
            path: directory + "/landing-" + width + "-" + theme + ".png",
            fullPage: true,
            animations: "disabled",
          });
      }
    }
    await visit("/en/login?error=oauth#track");
    await page.waitForURL(origin + "/?error=oauth#track");
    assert.ok(await page.locator("#home .s-notice").isVisible());
  }
  async function addRussianReading() {
    await owner.updateTrack(track.id, {
      availableLanguages: ["en", "ru"],
      translation: {
        language: "ru",
        title: track.title,
        description,
      },
    });
    for (const topic of topics) {
      await owner.updateTopic(topic.id, {
        language: "ru",
        title: topic.title,
        summary: topic.summary,
      });
      for (const item of await owner.listLessonsForTopic(topic.id))
        await owner.updateLesson(item.id, { title: item.title, summary: item.summary }, "ru");
    }
  }
  if (pr12) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit("/ru/dashboard");
    await page.getByRole("heading", { name: ru.ui.today, exact: true }).waitFor();
    const trackLink = page.locator("main").getByRole("link", { name: track.title });
    await trackLink.waitFor();
    assert.equal(await trackLink.getAttribute("href"), "/ru/tracks/" + track.slug);
    await shot("pr12-ru-dashboard");
    await trackLink.click();
    await page.locator(".s-course__row").first().waitFor();
    await page.getByRole("button", { name: "Действия с треком" }).waitFor();
    await shot("pr12-ru-track");
    // The previous successful Practice Quiz moved this Topic into the future.
    await db.$client.query(
      "update review_items set due_at=now() where user_id=$1 and topic_id=$2",
      [me.user.id, by.tasks.id],
    );
    await visit("/ru/reviews");
    await page.getByRole("heading", { name: by.tasks.title, exact: true }).waitFor();
    await page.getByText("Прошлый тест · 2 из 2", { exact: true }).waitFor();
    await shot("pr12-ru-grill-or-reviews");

    // Exercise the real submission handler and check the message visible after each response.
    await page.locator('main a[href="/ru/reviews/' + by.tasks.id + '/practice"]').click();
    await answerPracticeQuiz();
    await page.route("**/api/reviews/*/practice", (route) => route.continue({ postData: "{}" }), {
      times: 1,
    });
    await page.getByRole("button", { name: ru.review.submit }).click();
    await page
      .getByText(ru.review.invalid, {
        exact: true,
      })
      .waitFor();
    await owner.recordReviewResult(by.tasks.id, "strong", "Discussed with the learner");
    await page.getByRole("button", { name: ru.review.submit }).click();
    await page
      .getByText("Вопросы изменились. Загрузите новую версию теста.", { exact: true })
      .waitFor();

    await addRussianReading();
    await owner.setTrackVisibility(track.id, "public", true);
    await context.clearCookies();
    const publicPath = "/t/" + track.slug;
    await visit("/ru" + publicPath);
    await page.locator(".s-map .s-trace").first().waitFor();
    await shot("pr12-ru-public-track");
    await page.getByRole("banner").getByRole("button", { name: /Язык/ }).click();
    await page.getByRole("menuitem", { name: /English/ }).click();
    await page.waitForURL(origin + publicPath);
    await page.getByRole("region", { name: "Topic map" }).waitFor();
    await page.locator(".s-map .s-trace").first().waitFor();
    await shot("pr12-en-public-track");
    await visit("/");
    await page.waitForURL(origin + "/");
    await page
      .locator("footer")
      .getByRole("button", { name: /language/i })
      .click();
    await page.getByRole("menuitem", { name: /Русский/ }).click();
    await page.waitForURL(origin + "/ru");
    await visit("/");
    await page.waitForURL(origin + "/ru");
  }
  if (!cascade && !pr12) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit("/tracks/" + track.slug);
    const actions = page.getByRole("button", { name: "Track actions" });
    await actions.click();
    const trackApi = origin + "/api/tracks/" + track.id;
    const [preview, audit] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url() === trackApi + "/visibility" && response.request().method() === "GET",
      ),
      page.waitForResponse(
        (response) =>
          response.url() === trackApi + "/audit" && response.request().method() === "GET",
      ),
      page.getByRole("menuitem", { name: "Track visibility" }).click(),
    ]);
    assert.deepEqual(await preview.json(), []);
    assert.ok(audit.ok(), "Load the visibility audit: " + audit.status());
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await dialog
      .getByRole("status")
      .getByText(en.ui.loading, { exact: true })
      .waitFor({ state: "hidden" });
    assert.equal(await dialog.getByRole("status").count(), 0);
    await shot("pr11-publish-dialog");
    const terms = page.getByRole("dialog").getByRole("checkbox");
    assert.equal(await terms.count(), 1);
    await terms.check();
    assert.ok(await page.getByRole("button", { name: "Publish", exact: true }).isEnabled());
    const [published] = await Promise.all([
      page.waitForResponse(
        (response) =>
          response.url().endsWith("/visibility") && response.request().method() === "PATCH",
      ),
      page.getByRole("button", { name: "Publish", exact: true }).click(),
    ]);
    assert.ok(published.ok(), "Publish fixture Track: " + (await published.text()));
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    const permalink = publicOrigin + "/t/" + track.slug;
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    await actions.click();
    const openPublic = page.getByRole("menuitem", { name: "Open public page" });
    await openPublic.waitFor();
    assert.equal(await openPublic.getAttribute("href"), "/t/" + track.slug);
    await page.getByRole("menuitem", { name: "Copy public URL" }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), permalink);
    await actions.click();
    await page.getByRole("menuitem", { name: "Track visibility" }).click();
    const visibility = page.getByRole("dialog", { name: "Track visibility" });
    await visibility.getByRole("radio", { name: /^Private/ }).click();
    await visibility.getByRole("button", { name: "Cancel" }).click();
    await visibility.waitFor({ state: "hidden" });
  }
  if (process.argv.includes("--pr11")) {
    const publicPath = "/t/" + track.slug;
    await visit("/terms?lang=en");
    await page.getByRole("heading", { name: "Terms of Use", exact: true }).waitFor();
    await shot("pr11-terms");
    await context.clearCookies();
    await visit(profilePath);
    await page.getByRole("link", { name: track.title }).waitFor();
    await shot("pr11-public-profile");
    await page.getByRole("link", { name: track.title }).click();
    await page.locator(".s-map .s-trace").first().waitFor();
    await page.getByRole("link", { name: "Start Track" }).first().waitFor();
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator(".public__footer").getByRole("link", { name: "Report" }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot("pr11-public-track-" + width);
    }
    await page
      .locator(".s-map")
      .getByRole("button", { name: /Tasks and timers/ })
      .click();
    let enrichedPreview = false;
    await page.route("**/api/public/catalog/tracks/*/lessons/*", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      for (const block of json.blocks) {
        if (block.type === "quiz") {
          for (const q of block.questions)
            Object.assign(q, { correctIndex: 1, explanation: "Hidden explanation" });
        }
      }
      enrichedPreview = true;
      await route.fulfill({ response, json });
    });
    await page.locator("#topic-tasks summary").click();
    await page.getByRole("link", { name: new RegExp(lesson.title) }).click();
    await page.locator("#lesson-block-timers").getByText("Start the Track to practice").waitFor();
    assert.equal(await page.getByText("Show solution", { exact: true }).count(), 0);
    const preview = await page.evaluate(() =>
      Object.values(window.useNuxtApp().payload.data).find((entry) => entry?.blocks),
    );
    assert.ok(enrichedPreview);
    assert.ok(preview.blocks.some((block) => block.type === "quiz"));
    checkReadingBlocks(preview.blocks);
    assert.equal(await page.locator(".s-quiz input, .s-exercise__solution").count(), 0);
    await shot("pr11-public-lesson");
    await page.setViewportSize({ width: 390, height: 900 });
    await context.addCookies([{ name: "startodel-theme", value: "dark", url: origin }]);
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    await hydrated();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(
      await page.locator(".s-root").evaluate((el) => getComputedStyle(el).colorScheme),
      "dark",
    );
    const crumbs = await page
      .locator(".s-crumbs__item")
      .evaluateAll((items) =>
        items
          .slice(0, -1)
          .every(
            (item, i) =>
              item.querySelector("a").getBoundingClientRect().right <=
              items[i + 1].getBoundingClientRect().left + 1,
          ),
      );
    assert.ok(crumbs, "Breadcrumb links must fit inside their items on narrow screens");
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn("reader-member");
    const { user: reader } = await (await request.get(origin + "/api/me")).json();
    const recipient = forUser(db, reader.id);
    await recipient.updateProfile({ onboardedAt: new Date() });
    await visit(publicPath);
    await page.getByRole("button", { name: "Start Track", exact: true }).first().click();
    await page.waitForURL(
      (url) => url.pathname.startsWith("/lessons/") && url.searchParams.get("track") === track.slug,
    );
    await page.locator(".s-block").first().waitFor();
    await shot("started-track");
    await signIn("bob");
    await visit("/tracks/" + track.slug);
    await page.locator(".s-course__row").first().waitFor();
    await page.getByRole("button", { name: en.track.about, exact: true }).click();
    await shot("pr11-track-visibility");
  }
  await owner.setTrackVisibility(track.id, "public", true);
  const publicPath = "/t/" + track.slug;
  await signIn("bob");
  await visit(publicPath);
  // The Owner gets the way to the workspace in the cover and in the last chapter, and no bar.
  const workspace = page.getByRole("link", { name: "Open in your workspace" });
  assert.equal(await workspace.count(), 2);
  for (const link of await workspace.all())
    assert.equal(await link.getAttribute("href"), "/tracks/" + track.slug);
  assert.equal(await page.locator(".s-sticky-action").count(), 0);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  // The cover shares the page from a menu: the link, Telegram, X and the text with the link.
  async function checkShare(
    path,
    title,
    { ru = false, topics = true, root = ".s-cover", text } = {},
  ) {
    const url = publicOrigin + path;
    const share = page
      .locator(root)
      .getByRole("button", { name: ru ? "Поделиться" : "Share", exact: true });
    const menu = page.getByRole("menu");
    const copied = () => page.evaluate(() => navigator.clipboard.readText());
    const toast = (text) => page.locator(".s-toast").filter({ hasText: text }).waitFor();
    // Focus comes back to the button a moment after the menu has gone.
    const focused = async () =>
      page.waitForFunction((el) => el === document.activeElement, await share.elementHandle());
    assert.equal(await share.getAttribute("aria-haspopup"), "menu");
    await share.click();
    assert.deepEqual(
      (await menu.getByRole("menuitem").allTextContents()).map((text) => text.trim()),
      ru
        ? ["Скопировать ссылку", "Telegram", "X (Twitter)", "Скопировать текст со ссылкой"]
        : ["Copy link", "Telegram", "X (Twitter)", "Copy text with link"],
    );
    // An open menu brings rules that the page does not use while the menu is closed.
    if (cascade) await checkCascade(page, path);
    // Telegram and X get the link and the text apart, and open in a new tab.
    const links = [];
    for (const [name, target] of [
      ["Telegram", "https://t.me/share/url"],
      ["X (Twitter)", "https://x.com/intent/post"],
    ]) {
      const item = menu.getByRole("menuitem", { name });
      const href = new URL(await item.getAttribute("href"));
      assert.equal(href.origin + href.pathname, target);
      assert.equal(href.searchParams.get("url"), url);
      assert.equal(await item.getAttribute("target"), "_blank");
      assert.equal(await item.getAttribute("rel"), "noopener noreferrer");
      assert.equal(
        await item
          .getByRole("img", { name: ru ? "откроется в новой вкладке" : "opens in a new tab" })
          .count(),
        1,
      );
      links.push(href.searchParams.get("text"));
    }
    // The text is the title and one line: the Track is free, and how much there is to study.
    // A Track without Topics has nothing to count, so its text is the title alone.
    const [head, line, ...rest] = links[0].split("\n");
    assert.equal(head, title);
    if (typeof text === "string") assert.equal(line, text);
    else if (topics)
      assert.match(
        line,
        ru
          ? /^Бесплатный трек на Startodel: \d+ тем[аы]?, \d+ урок(а|ов)?, ≈ [\d,]+ (мин|ч)$/
          : /^A free Track on Startodel: \d+ Topics?, \d+ Lessons?, ≈ [\d.]+ (min|h)$/,
      );
    else assert.equal(line, undefined);
    assert.equal(rest.length, 0);
    assert.equal(links[1], links[0]);
    // Escape closes the menu and returns to the button, and so does a press outside it.
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    await focused();
    await share.click();
    const copyLink = menu.getByRole("menuitem", { name: ru ? "Скопировать ссылку" : "Copy link" });
    await copyLink.hover();
    await page.mouse.click(4, 4);
    await menu.waitFor({ state: "hidden" });
    await focused();
    // The keyboard opens the menu on its first item, which copies the link and says so.
    await page.keyboard.press("Enter");
    await copyLink.and(page.locator(":focus")).waitFor();
    await page.keyboard.press("Enter");
    await toast(ru ? "Ссылка скопирована" : "Link copied");
    assert.equal(await copied(), url);
    await focused();
    await share.click();
    await menu
      .getByRole("menuitem", { name: ru ? "Скопировать текст со ссылкой" : "Copy text with link" })
      .click();
    await toast(ru ? "Текст скопирован" : "Text copied");
    assert.equal(await copied(), links[0] + "\n" + url);
    // The confirmations leave before the next step looks at the page.
    await page
      .locator(".s-toast__close")
      .evaluateAll((buttons) => buttons.forEach((button) => button.click()));
    await page.waitForFunction(() => !document.querySelector(".s-toast"));
  }
  await checkShare(publicPath, track.title);
  await checkShare(publicPath, track.title, { root: "#start" });
  await checkTrackSources();

  await signIn("reader");
  const { user: visitor } = await (await request.get(origin + "/api/me")).json();
  const recipient = forUser(db, visitor.id);
  await recipient.updateProfile({ onboardedAt: new Date() });
  await visit(publicPath);
  // The action stays in reach at the bottom edge between its place in the cover and its place
  // in the last chapter.
  const bar = page.locator(".s-sticky-action__bar");
  const fromRoute = () =>
    page.locator("#route").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  assert.equal(await bar.isVisible(), false);
  await fromRoute();
  await bar.getByRole("button", { name: "Start Track", exact: true }).waitFor();
  await page
    .locator("#start")
    .getByRole("button", { name: "Start Track" })
    .scrollIntoViewIfNeeded();
  await bar.waitFor({ state: "hidden" });
  await fromRoute();
  await bar.getByRole("button", { name: "Start Track", exact: true }).click();
  await page.waitForURL(
    (url) => url.pathname.startsWith("/lessons/") && url.searchParams.get("track") === track.slug,
  );
  await addRussianReading();
  await signIn("bob");
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const prefix of ["", "/ru"]) {
    const path = prefix + "/lessons/" + lesson.id;
    await visit(path + "?track=" + track.slug);
    const header = page.locator(".lesson .s-page-header");
    await header.scrollIntoViewIfNeeded();
    const blocks = await page.locator(".lesson__blocks").boundingBox();
    const outline = await page.locator(".lesson__aside").boundingBox();
    const share = await header.locator(".s-page-header__title-actions").boundingBox();
    const mastery = await header.locator(".s-mastery").boundingBox();
    assert.equal(share.x + share.width, blocks.x + blocks.width);
    assert.equal(mastery.x, outline.x);
    assert.equal((await header.locator("h1").boundingBox()).x, blocks.x);
    assert.equal((await header.locator(".lesson-meta").boundingBox()).x, blocks.x);
    await shot("lesson-cabinet-share-header-" + (prefix ? "ru" : "en") + "-1440", {
      fullPage: false,
    });
    await checkShare(prefix + publicPath + "/lessons/" + lesson.id, lesson.title, {
      ru: !!prefix,
      topics: false,
      root: ".s-page-header__title-actions",
    });
  }
  await visit("/ru/lessons/" + lesson.id + "?track=" + track.slug);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".lesson .s-page-header").scrollIntoViewIfNeeded();
  await shot("lesson-cabinet-share-header-ru-390", { fullPage: false });
  await page.setViewportSize({ width: 1440, height: 900 });
  await context.clearCookies();
  const noJs = await browser.newPage({ javaScriptEnabled: false });
  for (const prefix of ["", "/ru"]) {
    const path = prefix + publicPath;
    const tag = prefix ? "Т" : "T";
    await visit(path);
    // The Russian pages exist only now, once the Track has a Russian reading.
    if (cascade && prefix) await checkCascade(page, path);
    const syllabus = page.getByRole("region", {
      name: prefix ? "Программа трека" : "Course syllabus",
    });
    const head = page.locator(".s-cover");
    assert.equal(
      await head.evaluate((el) => getComputedStyle(el).backgroundColor),
      await page
        .locator(".s-root")
        .first()
        .evaluate((el) => getComputedStyle(el).backgroundColor),
    );
    const readouts = await head
      .locator(".s-public-cover__readouts > .s-stat")
      .evaluateAll((stats) =>
        stats.map((stat) => [...stat.children].map((el) => el.textContent.trim()).join(" ")),
      );
    assert.deepEqual(
      readouts.slice(0, 2),
      prefix ? ["Темы 4", "Уроки 4"] : ["Topics 4", "Lessons 4"],
    );
    assert.match(readouts.at(-1), prefix ? /^Время ≈\d+мин$/ : /^Study time ≈\d+min$/);
    assert.deepEqual(
      await head.locator(".s-public-cover__facts > span:not([aria-hidden])").allTextContents(),
      prefix ? ["Бесплатно", "русский"] : ["Free", "English"],
    );
    assert.equal(await head.locator("h1").innerText(), track.title);
    assert.equal(await head.locator(".s-cover__lead").innerText(), pitch);
    assert.doesNotMatch(await head.innerText(), /Read a browser trace/);
    assert.equal(
      await head.getByRole("button", { name: prefix ? "Показать полностью" : "Show more" }).count(),
      0,
    );
    const start = head.getByRole("link", { name: prefix ? "Начать трек" : "Start Track" });
    const signInUrl = new URL(await start.getAttribute("href"), origin);
    assert.equal(signInUrl.pathname, prefix + "/signin");
    assert.equal(signInUrl.searchParams.get("returnTo"), path + "?start=1");
    await checkShare(path, track.title, { ru: !!prefix });
    await checkShare(path, track.title, { ru: !!prefix, root: "#start" });
    // The list in the description is what the Track teaches, and it stands in the cover.
    const plate = head.getByRole("list", {
      name: prefix ? "После трека вы сможете" : "After this Track you can",
    });
    assert.deepEqual(
      (await plate.getByRole("listitem").allTextContents()).map((text) => text.trim()),
      outcomes,
    );
    const about = page.locator("section").filter({
      has: page.getByRole("heading", {
        name: prefix ? "О треке" : "About this Track",
        exact: true,
      }),
    });
    assert.equal(await about.locator("p").innerText(), overview);
    assert.equal(await about.getByRole("listitem").count(), 0);
    // The chapters keep one order, and the one about a Lesson shows a question without answers.
    assert.deepEqual(
      await page.locator(".s-chapter").evaluateAll((chapters) => chapters.map((el) => el.id)),
      ["route", "lesson", "programme", "start"],
    );
    const sample = page.locator("#lesson");
    assert.ok((await sample.locator(".s-quiz").count()) <= 1);
    assert.equal(await sample.locator(".s-quiz input, .s-quiz__feedback").count(), 0);

    const graph = page.locator(".s-map");
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => window.scrollTo(0, 0));
      const action = await start.boundingBox();
      assert.ok(
        action && action.y >= 0 && action.y + action.height < 900,
        "The first screen holds the action",
      );
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (width === 390) {
        const list = page.locator("#route .s-tracklist");
        assert.ok(await list.isVisible());
        assert.ok(await list.evaluate((el) => el.scrollWidth <= el.clientWidth));
        const last = list.getByRole("link", { name: /Rendering opportunities/ });
        assert.equal(await last.getAttribute("href"), "#topic-rendering");
        assert.equal(
          await last.locator(".s-tracklist__after").innerText(),
          (prefix ? "после " : "after ") + tag + "02, " + tag + "03",
        );
      }
      const ownerHandle = head.locator(".s-public-cover__login");
      assert.ok(
        await ownerHandle.evaluate(
          (el) => el.offsetHeight <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
        ),
      );
    }
    for (const theme of ["light", "dark"]) {
      await page.emulateMedia({ colorScheme: theme });
      await checkTopicSurfaces(graph.locator(".s-part"));
      await checkTopicSurfaces(syllabus.locator(".s-public-programme__topic"));
      const copper = theme === "light" ? "rgb(179, 67, 18)" : "rgb(245, 164, 111)";
      assert.deepEqual(
        await plate
          .locator("svg")
          .evaluateAll((icons) => icons.map((icon) => getComputedStyle(icon).stroke)),
        outcomes.map(() => copper),
      );
    }
    await page.emulateMedia({ colorScheme: null });
    const rendering = graph.getByRole("button", { name: /Rendering opportunities/ });
    await rendering.click();
    assert.equal(await rendering.getAttribute("aria-pressed"), "true");
    await page
      .locator("figcaption")
      .getByRole("link", { name: tag + "04 · Rendering opportunities" })
      .click();
    assert.equal(new URL(page.url()).hash, "#topic-rendering");
    const toggle = syllabus.locator("#topic-rendering summary");
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await syllabus.getByRole("link", { name: new RegExp(paintLesson.title) }).waitFor();
    await syllabus.locator('#topic-rendering summary[aria-expanded="true"]').waitFor();
    assert.equal(await page.locator(".public__author").getAttribute("href"), prefix + profilePath);
    await noJs.goto(origin + path);
    const rendered = noJs.getByRole("region", {
      name: prefix ? "Программа трека" : "Course syllabus",
    });
    assert.equal(await rendered.locator("details[open]").count(), 1);
    assert.deepEqual(await rendered.locator("summary .public-topic__title").allTextContents(), [
      "The runtime",
      "Tasks and timers",
      "Microtasks",
      "Rendering opportunities",
    ]);
    for (const { item, slug } of [
      { item: lesson, slug: "tasks" },
      { item: paintLesson, slug: "rendering" },
    ]) {
      await rendered.locator("#topic-" + slug + " summary").click();
      const link = rendered.getByRole("link", { name: new RegExp(item.title) });
      assert.ok(await link.isVisible());
      assert.equal(await link.getAttribute("href"), path + "/lessons/" + item.id);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("pr11-" + (prefix ? "ru" : "en") + "-public-syllabus");
    await page.setViewportSize({ width: 390, height: 900 });
    await shot("pr11-" + (prefix ? "ru" : "en") + "-public-syllabus-mobile");
    await page.setViewportSize({ width: 1440, height: 900 });
    await visit(path + "/lessons/" + lesson.id);
    if (cascade && prefix) await checkCascade(page, path + "/lessons/" + lesson.id);
    await checkLesson(prefix, true);
    await visit(prefix + profilePath);
    const profileName = (await page.locator(".profile__who h1").textContent()).trim();
    await checkShare(prefix + profilePath, profileName, {
      ru: !!prefix,
      root: ".profile__head",
      text: prefix ? profileName + " на Startodel" : profileName + " on Startodel",
    });
  }
  await noJs.close();
  await owner.updateTrack(track.id, { description: pitch, availableLanguages: ["en"] });
  await visit(publicPath);
  assert.equal(await page.getByRole("heading", { name: "About this Track" }).count(), 0);
  assert.equal(await page.getByText(pitch, { exact: true }).count(), 1);
  // Mixed-language lists filter their own rows. Public cards open in the selected Visible Language.
  const second = await owner.createTrack({
    title: "Сетевые протоколы",
    language: "ru",
    slug: screenshotSlug("walkthrough-networks"),
  });
  await owner.setTrackVisibility(second.id, "public", true);
  await signIn("bob");
  const filter = page.locator("main").getByRole("combobox", { name: "Filter Tracks by language" });
  for (const path of ["/dashboard", "/progress", profilePath]) {
    await visit(path);
    const links = page.locator("main").getByRole("link", { name: new RegExp(second.title) });
    assert.equal(await links.count(), 0);
    await filter.click();
    await page.getByRole("option", { name: "All languages" }).click();
    await links.waitFor();
    await filter.click();
    await page.getByRole("option", { name: "RU", exact: true }).click();
    const rows =
      path === "/dashboard"
        ? "main .s-track-rows .s-trackstrip"
        : "main .s-trackcard, main .s-trackstrip";
    assert.equal(await page.locator(rows).count(), 1);
    if (path === "/dashboard") {
      assert.equal(
        await page.locator(".s-agenda__track a").getAttribute("href"),
        "/tracks/" + track.slug,
      );
      assert.equal(await page.locator(rows).getByText(second.title, { exact: true }).count(), 1);
    }
    assert.equal(
      await page.locator("main").getByTitle("Track language", { exact: true }).count(),
      0,
    );
    if (cascade) await checkCascade(page, path);
  }
  await page.getByRole("link", { name: second.title, exact: true }).click();
  const englishPath = "/t/" + second.slug;
  const russianPath = "/ru" + englishPath;
  await page.waitForURL(origin + russianPath);
  await page.getByRole("heading", { name: second.title, exact: true }).waitFor();
  await page
    .locator(`link[rel="canonical"][href="${publicOrigin + russianPath}"]`)
    .waitFor({ state: "attached" });
  assert.equal(await page.locator("link[hreflang]").count(), 2);
  await page.locator(".s-public-cover__login").click();
  await page.waitForURL(origin + "/ru" + profilePath);
  await page
    .locator(`link[rel="canonical"][href="${publicOrigin}/ru${profilePath}"]`)
    .waitFor({ state: "attached" });
  assert.equal(await page.locator("html").getAttribute("lang"), "ru");
  assert.equal(await page.locator("link[hreflang]").count(), 3);
  await owner.updateTrack(second.id, {
    availableLanguages: ["ru", "en"],
    translation: {
      language: "en",
      title: "Network protocols",
      description: "Network fundamentals.",
    },
  });
  await visit(profilePath);
  await page.getByRole("link", { name: "Network protocols", exact: true }).click();
  await page.waitForURL(origin + englishPath);
  await checkShare(englishPath, "Network protocols", { topics: false });
  await checkShare(englishPath, "Network protocols", { topics: false, root: "#start" });
  await page.locator('main a[hreflang="ru"]').click();
  await page.waitForURL(origin + russianPath);
  await page.getByRole("heading", { name: second.title, exact: true }).waitFor();
  await page.locator('main a[hreflang="en"]').click();
  await page.waitForURL(origin + englishPath);
  await page.getByRole("heading", { name: "Network protocols", exact: true }).waitFor();
  if (!cascade && !pr12 && !process.argv.includes("--pr11")) {
    await checkCodePanel({ page, owner, visit, shot, runner });
    await checkLessonInteractions({ page, owner, visit, shot });
    await checkTopicCompletion({ page, owner, visit, shot });
    await checkQuizSignals({ page, owner, visit, shot });
  }
  // Populate dated Quiz Attempts on the local fixture so the rolling calendar spans all seasons.
  await db.$client.query(
    `insert into quiz_attempts
    (user_id,lesson_owner_id,lesson_id,block_id,answers,correct,total,source,created_at)
    select $1,$1,$2,$3,'[0]',0,1,'ui',now()-d * interval '1 day'
    from generate_series(1,363) d cross join lateral generate_series(1,1+(d*13)%9) n
    where (d*37)%17 < 5`,
    [me.user.id, lesson.id, blocks.find((b) => b.type === "quiz").id],
  );
  await signIn("bob");
  await visit("/settings");
  const settings = page.locator("#public-profile-settings");
  await settings.getByLabel("Headline", { exact: true }).fill("Frontend engineer");
  await settings
    .getByLabel("Bio", { exact: true })
    .fill("Studying browser scheduling, rendering and the details behind a responsive interface.");
  await settings.getByRole("button", { name: "Add link" }).click();
  await settings.getByLabel("HTTPS URL").fill("https://example.org/notes");
  await settings.getByLabel("Label (optional)").fill("Field notes");
  await settings.getByRole("switch", { name: /Learning progress/ }).click();
  await settings.getByRole("checkbox", { name: track.title, exact: true }).click();
  await settings.getByRole("button", { name: "Save profile" }).click();
  await settings.getByRole("status").filter({ hasText: "Profile saved." }).waitFor();
  for (const prefix of ["", "/ru"]) {
    const lang = prefix ? "ru" : "en";
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await visit(prefix + "/settings");
      assert.equal(
        await settings.getByLabel(prefix ? "Роль или специализация" : "Headline").inputValue(),
        "Frontend engineer",
      );
      // Frame the whole group between the app header and mobile tab bar.
      const groupHeight = (await settings.boundingBox()).height;
      await page.setViewportSize({ width, height: Math.ceil(groupHeight) + 156 });
      await settings.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 68));
      await shot("public-profile-settings-" + lang + "-" + width, { fullPage: false });
      await page.setViewportSize({ width, height: 900 });
      await visit(prefix + profilePath);
      await page.locator(".s-histogram").waitFor();
      await page.locator("main").getByRole("combobox").click();
      await page.getByRole("option", { name: prefix ? "Все языки" : "All languages" }).click();
      assert.ok(
        await page
          .locator(".s-trackcard")
          .first()
          .getByText(prefix ? "Закреплён" : "Pinned", { exact: true })
          .isVisible(),
      );
      assert.equal(await page.locator(".s-heat__cell").count(), 364);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      const heat = page.locator(".s-heat__scroll");
      assert.equal(await heat.evaluate((el) => el.scrollWidth > el.clientWidth), width === 390);
      const today = heat.locator("[data-day='363']");
      await today.focus();
      await today.press("ArrowLeft");
      assert.ok(
        await heat.locator("[data-day='356']").evaluate((el) => el === document.activeElement),
      );
      assert.ok(await page.getByRole("tooltip").isVisible());
      await page.evaluate(() => document.activeElement.blur());
      await page.mouse.move(0, 0);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot("public-profile-page-" + lang + "-" + width);
    }
    if (cascade) {
      await checkCascade(page, prefix + profilePath);
      await visit(prefix + "/settings");
      await checkCascade(page, prefix + "/settings");
    }
  }
  await checkSidebarProgress(page, owner, origin, shot);
  await checkLessonBlocks({ page, owner, visit, shot, cascade, deterministic });
  if (!flow && !cascade && !pr12 && !flags.has("--pr11")) {
    await signIn("publisher");
    const account = await (await request.get(origin + "/api/me")).json();
    await capturePublishQuizWording({
      db,
      userId: account.user.id,
      page,
      visit,
      shot,
      deterministic,
    });
  }
  if (!flow && !cascade) {
    await captureAnalytics();
    await captureDashboard();
    await captureWorkspace();
    if (deterministic && !pr12 && !flags.has("--pr11")) await captureTrackExercises();
    await checkBoardScene({ page, visit, directory });
    await captureBoards();
  }
  assert.deepEqual(errors, []);
}
let fixtureLock;
let startedFlow = false;
let failure;
try {
  // Check the connected database before creating or cleaning up any fixture.
  const {
    rows: [{ name }],
  } = await db.$client.query("select current_database() as name");
  assert(
    process.env.SCREENSHOT_DB_NAME
      ? name === process.env.SCREENSHOT_DB_NAME
      : name.endsWith("_test"),
    "Use a database ending in _test or set SCREENSHOT_DB_NAME to the dedicated test database name",
  );
  if (deterministic) {
    fixtureLock = await db.$client.connect();
    const {
      rows: [{ locked }],
    } = await fixtureLock.query(
      "select pg_try_advisory_lock(hashtext('startodel-screenshots')) as locked",
    );
    assert(locked, "Another deterministic screenshot run is using this test database");
  }
  github = await localGitHub(deterministic);
  google = await localGoogle(github.email, deterministic);
  if (!flow || flow === "--code-run" || flow === "--track-exercise") runner = await fakeRunner();
  server = startServer(true);
  await server.ready();
  startedFlow = true;
  await exercise();
  if (signinOnly && !cascade) {
    await server.stop();
    server = startServer(false);
    await server.ready();
    await checkUnavailableSignIn(browser, origin, directory);
  }
} catch (error) {
  failure = error;
} finally {
  try {
    await browser?.close();
    await server?.stop();
    google?.close();
    github?.close();
    runner?.close();
    if (startedFlow) {
      await db.$client.query(
        "delete from users where id in (select user_id from provider_identities where (provider='github' and subject=any($1)) or (provider='google' and subject=any($2)))",
        [github.users.map((user) => String(user.id)), google.subjects],
      );
    }
  } catch (error) {
    console.error("Screenshot cleanup failed:", cleanupText(error));
    failure ??= cleanupFailure(error);
  } finally {
    try {
      fixtureLock?.release(true);
      await db.$client.end();
    } catch (error) {
      console.error("Screenshot cleanup failed:", cleanupText(error));
      failure ??= cleanupFailure(error);
    }
  }
}
if (failure) throw failure;

function cleanupText(error) {
  const source = error?.cause?.code || error?.cause?.detail ? error.cause : error;
  const parts = [String(source?.message ?? error)];
  if (source?.code) parts.push("code: " + source.code);
  if (source?.detail) parts.push("detail: " + source.detail);
  let text = parts.join("\n");
  if (dbUrl) text = text.split(dbUrl).join("[redacted]");
  return text.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]");
}

function cleanupFailure(error) {
  return new Error("Screenshot cleanup failed: " + cleanupText(error));
}
