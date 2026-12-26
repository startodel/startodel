import { lessonReviewHttpTests } from "./lesson-review-http";
import { cookie as readCookie, cookieHeader, cookieValue, setCookies } from "./cookies";
import { createFlagSource } from "../../../packages/db/test/flag-fixtures";
import { explanation } from "../../../packages/db/test/exercise-lesson";
import { checkTrackExercisePage } from "./exercise-check-screenshots.mjs";
import { fakeRunner } from "./fake-runner";
import { startBuiltServer } from "./built-server";
import { trackResetHttpTests } from "./track-reset-http";
import { checkBoardMcp } from "./board-mcp";
import { checkBoardSync } from "./board-sync";
import { boardHttpTests } from "./boards-http";
import { CallToolResultSchema } from "@modelcontextprotocol/core";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createHash, randomBytes } from "node:crypto";
import { fork, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { afterAll, beforeAll, describe, expect, test } from "vite-plus/test";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity";

import { createDatabase, forUser } from "@startodel/db";
import { quizAnswersMessage } from "@startodel/core";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { scopedOAuthHttpTests } from "./scoped-oauth-http";
import { oauthHttpTests } from "./oauth-http";
import { emailHttpTests, type CapturedMail } from "./email-http";
import { localGoogle } from "./google";
import { localGitHub } from "./github";
import { publicHttpTests } from "./public-http";
import { lessonLockHttpTests } from "./lesson-lock-http";
import { readingHttpTests } from "./reading-http";
import { analyticsHttpTests } from "./analytics-http";
import { exerciseAuditHttpTests } from "./track-exercise-audit-http";
import { translationVisibilityHttpTests } from "./translation-visibility-http";
import { enrollmentHttpTests } from "./enrollment-http";
import { flagHttpTests } from "./flag-http";
import { practiceHttpTests } from "./practice-http";
import { topicSelectionHttpTests } from "./topic-selection-http";
import { platformOwnerHttpTests } from "./platform-owner-http";
import { learningMcpTests } from "./learning-mcp";
import { chromePath, chromium } from "./browser";
import { serverIcons } from "../shared/server-icons";
import { deriveContractVersion, sections } from "../server/mcp/guide";

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)("HTTP authentication and Owner isolation", () => {
  const sessionSecret = randomBytes(32).toString("hex");
  const publicOrigin = "https://startodel.example";
  const featured = {
    slug: fixtureIdentity("featured-track"),
    handle: fixtureIdentity("featured-author"),
  };
  let app: ChildProcess;
  let origin: string;
  let google: Awaited<ReturnType<typeof localGoogle>>;
  let github: Awaited<ReturnType<typeof localGitHub>>;
  let db: ReturnType<typeof createDatabase>;

  platformOwnerHttpTests();
  learningMcpTests(() => ({ db, origin, publicOrigin, sessionSecret }));
  lessonReviewHttpTests(() => ({ db, origin, sessionSecret }), request, signIn);

  function request(path: string, cookie = "", method = "GET", body?: unknown) {
    return fetch(origin + path, {
      method,
      redirect: "manual",
      headers: { cookie, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
  }

  test("MCP diagnostics deletion requires a Session and clears only its Owner, even with collection off", async () => {
    const cookies = [await signIn("alice"), await signIn("bob")];
    const ids = await Promise.all(
      cookies.map(
        async (cookie) => (await (await request("/api/me", cookie)).json()).user.id as string,
      ),
    );
    await db.$client.query(
      `insert into mcp_outcomes (user_id,day,tool,outcome,calls,duration_ms)
      select id,current_date,'get_profile','success',1,1 from users where id=any($1)`,
      [ids],
    );
    await db.$client.query(
      `insert into mcp_friction(user_id,day,tool,category,effect,reports)
      select id,current_date,'get_profile','missing_projection','blocked',1 from users where id=any($1)`,
      [ids],
    );
    await db.$client.query(
      `insert into mcp_friction_limits(user_id,hour_utc,used)
      select id,date_trunc('hour',now() at time zone 'UTC'),1 from users where id=any($1)`,
      [ids],
    );
    const path = "/api/mcp-diagnostics";
    expect((await request(path, "", "DELETE")).status).toBe(401);
    expect((await request(path + "?userId=" + ids[1], cookies[0], "DELETE")).status).toBe(400);
    expect((await request(path, cookies[0], "DELETE", { userId: ids[1] })).status).toBe(204);
    for (const table of ["mcp_outcomes", "mcp_friction", "mcp_friction_limits"]) {
      expect(
        (await db.$client.query(`select user_id from ${table} where user_id=any($1)`, [ids])).rows,
      ).toEqual([{ user_id: ids[1] }]);
    }
    expect((await request(path, cookies[1], "DELETE")).status).toBe(204);
  });

  const mail = new Map<string, CapturedMail>();
  emailHttpTests(
    () => ({ db, origin, publicOrigin, mail, githubEmail: github.email, sessionSecret }),
    request,
    signIn,
  );
  async function setServerTime(time: string | null) {
    const updated = once(app, "message");
    app.send({ clock: time });
    await updated;
  }
  trackResetHttpTests(() => ({ db, origin, publicOrigin }), request, signIn, setServerTime, rpc);
  boardHttpTests(() => ({ origin, publicOrigin }), signIn, rpc, restartBuiltApp);
  analyticsHttpTests(() => db, request, signIn, rpc);
  exerciseAuditHttpTests(() => db, request, signIn, rpc, sessionSecret);
  enrollmentHttpTests(
    () => db,
    request,
    signIn,
    rpc,
    () => origin,
  );
  translationVisibilityHttpTests(
    () => db,
    request,
    signIn,
    rpc,
    () => origin,
  );
  flagHttpTests(() => db, request, signIn, rpc);
  publicHttpTests(() => ({ db, origin, featured, sessionSecret }), request, signIn);
  practiceHttpTests(() => ({ db, origin }), request, signIn, setServerTime);
  lessonLockHttpTests(() => ({ db, origin }), request, signIn);
  readingHttpTests(() => ({ db, origin }), request, signIn, rpc);
  topicSelectionHttpTests(() => ({ db, origin }), request, signIn);

  async function signIn(login: string, language?: string) {
    const start = await request("/auth/github");
    expect(start.status).toBe(302);
    const state = new URL(start.headers.get("location")!).searchParams.get("state");
    expect(state).toBeTruthy();
    const stateCookie = readCookie(start, "nuxt-auth-state");
    expect(stateCookie).toBeTruthy();
    const callback = await request(
      `/auth/github?code=${login}&state=${state}`,
      stateCookie + (language ? "; startodel_language=" + language : ""),
    );
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe(language === "ru" ? "/ru/app" : "/app");
    const session = readCookie(callback, "nuxt-auth-session");
    expect(setCookies(callback).get("nuxt-auth-session")).toContain("HttpOnly");
    return session;
  }

  test.runIf(!!chromePath())(
    "a private MCP Board branch survives a lost receipt and selective undo on two Nitro processes",
    async () => checkBoardMcp(await signIn("board-owner"), sessionSecret),
    45000,
  );

  test.runIf(!!chromePath())(
    "a new Board card clears MCP additions during typing and between measurement and commit",
    async () => checkBoardMcp(await signIn("board-mcp-peer"), sessionSecret, "placement"),
    45000,
  );

  test.runIf(!!chromePath())(
    "a live compact layout keeps both cameras and the Owner's draft on the existing Board",
    async () => checkBoardMcp(await signIn("board-owner"), sessionSecret, "compact"),
    45000,
  );

  test.runIf(!!chromePath())(
    "a live Board keeps the newest geometry across two Nitro processes",
    async () => checkBoardSync(await signIn("board-owner"), sessionSecret),
    45000,
  );

  test.runIf(!!chromePath())(
    "the Track Exercise page runs Checks, shows one hint and reopens read-only",
    async () => {
      const cookie = await signIn("exercise-browser");
      const { user } = await (await request("/api/me", cookie)).json();
      const learner = forUser(db, user.id);
      const author = await (await request("/api/me", await signIn("exercise-stranger"))).json();
      const owner = forUser(db, author.user.id);
      await learner.updateProfile({ onboardedAt: new Date() });
      const runner = await fakeRunner();
      const app = await startBuiltServer({
        DATABASE_URL: url,
        NUXT_APP_SECRET: sessionSecret,
        ...runner.env,
      });
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage();
        const [name, value] = cookie.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: app.origin }]);
        async function visit(path: string) {
          await page.goto(app.origin + path);
          await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        }
        await checkTrackExercisePage({ page, owner, learner, runner, visit, shot: undefined });
      } finally {
        await browser.close();
        await app.close();
        runner.close();
      }
    },
    45000,
  );

  async function startApp(built: boolean, phase?: "readers" | "visual-readers") {
    app = fork(new URL("./serve.mjs", import.meta.url), built ? ["--built"] : [], {
      execArgv: [],
      env: {
        ...process.env,
        DATABASE_URL: url,
        TRUST_PROXY_IP: undefined,
        NUXT_MCP_SCOPED_GRANTS: undefined,
        TEST_FEATURED_TRACK: JSON.stringify(featured),
        // Exercise the release default unless simulating a reader-only rollback.
        TEST_BOARD_DETAILS_WRITES: phase === "readers" ? "0" : undefined,
        TEST_BOARD_VISUAL_WRITES: phase === "visual-readers" ? "0" : undefined,
        MAIL_TRANSPORT: "capture",
        NODE_ENV: "test",
        SMTP_HOST: "",
        NUXT_OAUTH_GITHUB: JSON.stringify({
          clientId: "test-client",
          clientSecret: "test-secret",
          authorizationURL: github.origin + "/authorize",
          tokenURL: github.origin + "/token",
          apiURL: github.origin,
        }),
        ...google.env,
        NUXT_OAUTH_GOOGLE_REDIRECT_URL: publicOrigin + "/auth/google",
        NUXT_OAUTH_GITHUB_REDIRECT_URL: publicOrigin + "/auth/github",
        NUXT_APP_SECRET: sessionSecret,
      },
    });
    app.on("message", (message: { mail?: CapturedMail }) => {
      if (message.mail) mail.set(message.mail.to, message.mail);
    });
    const [{ port }] = await Promise.race([
      once(app, "message"),
      once(app, "exit").then(([code]) => {
        throw new Error(`Test app exited with code ${code}`);
      }),
    ]);
    origin = `http://127.0.0.1:${port}`;
  }
  async function restartBuiltApp(phase?: "readers" | "visual-readers") {
    const stopped = once(app, "exit");
    app.disconnect();
    await stopped;
    await startApp(true, phase);
  }
  scopedOAuthHttpTests(() => ({ origin, publicOrigin, db, sessionSecret }), signIn);
  oauthHttpTests(() => ({ db, origin, publicOrigin, mail }), signIn, rpc, restartBuiltApp);
  beforeAll(async () => {
    github = await localGitHub();
    google = await localGoogle(github.email);
    db = createDatabase(url!);
    await startApp(false);
  }, 120_000);
  afterAll(async () => {
    if (app?.connected) app.disconnect();
    google?.close();
    github?.close();
    if (db) {
      try {
        await db.$client.query(
          "delete from users where id in (select user_id from provider_identities where (provider='github' and subject=any($1)) or (provider='google' and subject=any($2)))",
          [github.users.map((user) => String(user.id)), google.subjects],
        );
      } finally {
        await db.$client.end();
      }
    }
  });

  test.each(["github", "google"])(
    "%s signup attributes the callback browser's landing",
    async (provider) => {
      const headers = { accept: "text/html", "user-agent": "Mozilla/5.0 " + crypto.randomUUID() };
      await fetch(origin + "/privacy?utm_source=" + provider, { headers });
      const route = origin + "/auth/" + provider;
      const start = await fetch(route, { headers, redirect: "manual" });
      const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
      const cookie = cookieHeader(start);
      const callback = await fetch(route + "?" + new URLSearchParams({ code: "traffic", state }), {
        headers: { ...headers, cookie },
        redirect: "manual",
      });
      expect(callback.headers.get("location")).toBe("/app");
      const email = github.email(provider === "github" ? "traffic" : "google-traffic");
      expect(
        (
          await db.$client.query(
            `select path,utm_source from signup_sources s join users u on u.id=s.user_id where u.email=$1`,
            [email],
          )
        ).rows,
      ).toEqual([{ path: "/privacy", utm_source: provider }]);
    },
  );

  test.each(["github", "google"] as const)(
    "%s sign-in from a Russian page opens the Russian home",
    async (provider) => {
      const start = await fetch(origin + "/auth/" + provider, {
        redirect: "manual",
        headers: { referer: publicOrigin + "/ru/signin", accept: "text/html" },
      });
      const language = cookieValue(start, "startodel_language");
      expect(language).toBe("ru");
      const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
      const cookies = cookieHeader(start);
      const callback = await fetch(
        origin + "/auth/" + provider + "?" + new URLSearchParams({ code: "locale", state }),
        { redirect: "manual", headers: { cookie: cookies, accept: "text/html" } },
      );
      expect(callback.status).toBe(302);
      expect(callback.headers.get("location")).toBe("/ru/app");
      const home = await fetch(origin + "/ru/app", {
        redirect: "manual",
        headers: { cookie: cookieHeader(callback, cookies), accept: "text/html" },
      });
      expect(home.status).toBe(200);
      const html = await home.text();
      expect(html).toContain('lang="ru"');
      expect(html).toContain(ru.platformEntry.title);
      expect(html).toContain('href="/ru/boards"');
      expect(html).toContain('href="/ru/dashboard"');
      expect(html).toContain(`aria-label="${ru.nav.account}"`);
      expect(html).not.toContain("/onboarding");
    },
  );

  test("the private product hub has owner-scoped state and locale-correct destinations", async () => {
    const owner = await signIn("hub-owner");
    const other = await signIn("hub-other");
    async function render(path: string, session: string) {
      const response = await fetch(origin + path, {
        redirect: "manual",
        headers: { cookie: session, accept: "text/html" },
      });
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      return response.text();
    }
    const empty = await render("/app", owner);
    expect(empty).toContain(`aria-label="${en.nav.account}"`);
    expect(empty).toContain(en.platformEntry.newLearning);
    expect(empty).toContain(en.platformEntry.newBoards);
    const title = "Hub-specific private Board";
    const created = await fetch(origin + "/api/boards", {
      method: "POST",
      headers: { cookie: owner, origin: publicOrigin, "content-type": "application/json" },
      body: JSON.stringify({ name: title, requestId: crypto.randomUUID() }),
    });
    expect(created.status).toBe(200);
    const board = await created.json();
    const track = await request("/api/tracks", owner, "POST", {
      title: "Hub-specific Track",
    });
    expect(track.status).toBe(201);
    const connected = await request("/api/mcp-tokens", owner, "POST", { name: "Hub fixture" });
    expect(connected.status).toBe(201);
    const { token } = await connected.json();
    expect((await rpc("ping", {}, { authorization: "Bearer " + token })).status).toBe(200);
    for (const [prefix, copy] of [
      ["", en],
      ["/ru", ru],
    ] as const) {
      const html = await render(prefix + "/app", owner);
      expect(html).toContain(copy.platformEntry.returnLearning);
      expect(html).toContain(copy.platformEntry.recentBoard);
      expect(html).toContain(`aria-label="${copy.nav.account}"`);
      expect(html).not.toContain("s-hub__shared");
      expect(html).not.toContain("s-hub__account-links");
      expect(html).toContain(title);
      for (const path of ["/dashboard", "/boards", "/boards/" + board.id])
        expect(html).toContain('href="' + prefix + path + '"');
      expect(html).toContain('content="noindex"');
      const foreign = await render(prefix + "/app", other);
      expect(foreign).not.toContain(title);
      expect(foreign).not.toContain(board.id);
      expect(foreign).toContain(copy.platformEntry.newBoards);
      expect(foreign).toContain(copy.platformEntry.newLearning);
    }
  });

  test("Google sign-in only resumes the validated intent bound to its state", async () => {
    const returnTo = "/ru/t/sql?start=1";
    for (const [requested, expected] of [
      [returnTo, returnTo],
      ["/ru/boards", "/ru/boards"],
      ["//example.test", "/app"],
    ] as const) {
      const start = await request("/auth/google?" + new URLSearchParams({ returnTo: requested }));
      const state = new URL(start.headers.get("location")!).searchParams.get("state")!;
      const cookies = cookieHeader(start);
      const callback = await request(
        "/auth/google?" +
          new URLSearchParams({
            code: "learner",
            state,
            returnTo: "/t/other?start=1",
          }),
        cookies,
      );
      expect(callback.status).toBe(302);
      expect(callback.headers.get("location")).toBe(expected);
    }
  });

  test("health is public while Profile, Tracks and new API routes require a Session", async () => {
    expect(await (await fetch(origin + "/api/health")).json()).toEqual({ ok: true, db: "up" });
    for (const path of [
      "/api/profile",
      "/api/tracks",
      "/api/boards",
      "/api/flags",
      "/api/new-route",
      "/api/health/private",
    ]) {
      const response = await fetch(origin + path);
      expect(response.status, path).toBe(401);
      expect(response.headers.get("cache-control"), path).toBe("private, no-store");
    }
  });

  test("the design showcase is not served unless its flag is set", async () => {
    for (const path of ["/design", "/design/components", "/design/og", "/ru/design"]) {
      const response = await request(path);
      expect(response.headers.get("location"), path).toBe(path.startsWith("/ru") ? "/ru" : "/");
      expect(await response.text(), path).not.toContain("s-root");
    }
  });

  test.each([
    ["/en", "/"],
    ["/en/dashboard", "/dashboard"],
    ["/en/login?error=oauth&from=a%20b", "/login?error=oauth&from=a%20b"],
    ["/en/api/profile", "/api/profile"],
  ])("legacy English URL %s permanently redirects before routing", async (from, to) => {
    const response = await request(from);
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe(to);
  });

  test("legacy English redirects preserve the method for a POST", async () => {
    const response = await request("/en/dashboard", "", "POST");
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("/dashboard");
  });

  test("guests see the Landing and logout expires the sealed Session", async () => {
    expect((await request("/")).status).toBe(200);
    for (const [path, label] of [
      ["/ru", ru.nav.signIn],
      ["/", en.nav.signIn],
    ] as const) {
      const html = await (await request(path)).text();
      expect(html).toContain(label);
      expect(html).toContain('href="#lesson"');
      expect(html).toMatch(/<a\b[^>]*href="(?:\/ru)?\/signin"[^>]*>[\s\S]*?<\/a>/);
      expect(html.match(/id="s-layer"/g)).toHaveLength(1);
    }
    expect((await request("/?from=link", "startodel_language=ru")).headers.get("location")).toBe(
      "/ru?from=link",
    );
    const unknown = await request("/auth/github?error=access_denied", "startodel_language=unknown");
    expect(unknown.headers.get("location")).toBe("/?error=oauth");
    for (const prefix of ["", "/ru"]) {
      const failed = await request(
        "/auth/github?error=access_denied",
        prefix ? "startodel_language=ru" : "",
      );
      expect(failed.headers.get("location")).toBe((prefix || "/") + "?error=oauth");
      const legacy = await request(prefix + "/login?error=oauth");
      expect(legacy.status).toBe(302);
      expect(legacy.headers.get("location")).toBe((prefix || "/") + "?error=oauth");
      const landing = await (await request((prefix || "/") + "?error=oauth")).text();
      expect(landing).toContain((prefix ? ru : en).login.error);
      for (const path of [
        "/settings",
        "/settings/connect",
        "/progress",
        "/flags",
        "/grills",
        "/reviews",
        "/tracks/" + fixtureIdentity("absent"),
      ]) {
        const response = await request(prefix + path);
        expect(response.status).toBe(302);
        expect(response.headers.get("location"), prefix + path).toBe(prefix || "/");
        expect(response.headers.get("cache-control")).toBe("private, no-store");
      }
      for (const path of ["/onboarding", "/onboarding/connect"]) {
        const response = await request(prefix + path);
        expect(response.status, prefix + path).toBe(302);
        expect(response.headers.get("location")).toBe((prefix || "") + "/dashboard");
      }
      for (const path of [prefix + "/dashboard", prefix + "/mcp", prefix + "/api/profile"]) {
        expect((await request(path)).headers.get("cache-control"), path).toBe("private, no-store");
      }
      expect((await request(prefix + "/api/profile")).status).toBe(401);
    }
    const cookie = await signIn("alice");
    const page = await request("/", cookie);
    expect(page.status).toBe(200);
    expect(await page.text()).not.toContain("Alice");
    for (const path of ["/settings", "/settings/connect"]) {
      const response = await request(path, cookie);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("cache-control"), path).toBe("private, no-store");
    }
    const login = await request("/login", cookie);
    expect(login.headers.get("location")).toBe("/app");
    for (const kind of ["tracks", "lessons"]) {
      const missing = await request("/" + kind + "/" + crypto.randomUUID(), cookie);
      expect(missing.status).toBe(404);
      expect(missing.headers.get("cache-control")).toBe("private, no-store");
    }
    expect((await request("/onboarding", cookie)).headers.get("location")).toBe("/dashboard");
    const html = await (await request("/ru/dashboard", cookie)).text();
    expect(html).toContain("Alice");
    expect(html).toContain('lang="ru"');
    expect(html).toContain(ru.homeStart.title);
    expect(html).toContain(ru.homeStart.browse);
    expect(html).toContain(`aria-label="${ru.nav.account}"`);
    expect(html).not.toContain("/onboarding");
    const { user } = await (await request("/api/_auth/session", cookie)).json();
    expect(user).toEqual({
      id: expect.any(String),
      login: "alice",
      name: "Alice",
      avatarUrl: github.users[0].avatar_url,
    });
    const logout = await request("/api/_auth/session", cookie, "DELETE");
    expect(logout.status).toBe(200);
    const expired = readCookie(logout, "nuxt-auth-session");
    expect(setCookies(logout).get("nuxt-auth-session")).toMatch(/max-age=0/i);
    expect((await request("/api/profile", expired)).status).toBe(401);
  });

  test("each Session can read and change only its own Profile", async () => {
    const a = await signIn("alice");
    const b = await signIn("bob");
    const write = await request("/api/profile", b, "PATCH", { goals: ["Bob only"] });
    expect(write.status).toBe(200);
    const foreign = await write.json();
    expect(await (await request("/api/profile", a)).json()).toMatchObject({ goals: [] });
    expect((await request(`/api/profile/${foreign.id}`, a)).status).toBe(404);
    expect((await request(`/api/profile?userId=${foreign.userId}`, a)).status).toBe(400);
    expect(
      (await request("/api/profile", a, "PATCH", { userId: foreign.userId, goals: [] })).status,
    ).toBe(400);
    expect(await (await request("/api/profile", b)).json()).toEqual(foreign);
  });

  test("foreign and missing Tracks return 404 for GET, PATCH and DELETE and leave the Owner's row intact", async () => {
    const a = await signIn("alice");
    const b = await signIn("bob");
    const mine = await request("/api/tracks", a, "POST", {
      title: "Alice only",
      language: "pt-br",
    });
    expect(mine.status).toBe(201);
    const own = await mine.json();
    expect(own.language).toBe("pt-br");
    const created = await request("/api/tracks", b, "POST", { title: "Bob only" });
    expect(created.status).toBe(201);
    const foreign = await created.json();
    const bob = forUser(db, foreign.userId);
    const before = await bob.getTrack(foreign.id);
    expect(before).toMatchObject({ title: "Bob only" });
    expect(await (await request("/api/tracks", a)).json()).toEqual([own]);
    for (const id of [foreign.id, crypto.randomUUID()]) {
      for (const method of ["GET", "PATCH", "DELETE"]) {
        const response = await request(
          `/api/tracks/${id}`,
          a,
          method,
          method === "PATCH" ? { title: "changed" } : undefined,
        );
        expect(response.status).toBe(404);
      }
    }
    expect(await bob.getTrack(foreign.id)).toEqual(before);
    expect(
      (await request("/api/tracks", a, "POST", { title: "invalid", userId: foreign.userId }))
        .status,
    ).toBe(400);
    expect((await request(`/api/tracks/${own.id}`, a, "PATCH", { title: "updated" })).status).toBe(
      200,
    );
    for (const language of ["EN", "", null]) {
      expect((await request("/api/tracks", a, "POST", { title: "Invalid", language })).status).toBe(
        400,
      );
      expect((await request(`/api/tracks/${own.id}`, a, "PATCH", { language })).status).toBe(400);
    }
    expect((await request(`/api/tracks/${own.id}`, a, "PATCH", {})).status).toBe(400);
    expect(
      await (await request(`/api/tracks/${own.id}`, a, "PATCH", { language: "fr" })).json(),
    ).toMatchObject({ title: "updated", language: "fr" });
    expect((await request(`/api/tracks/${own.id}`, a, "DELETE")).status).toBe(204);
  });

  test("MCP and HTTP independently refuse each Track deletion trigger; only MCP can confirm", async () => {
    const cookie = await signIn("delete-track-owner"),
      otherCookie = await signIn("delete-track-learner");
    const idOf = async (cookie: string) =>
      (await (await request("/api/me", cookie)).json()).user.id;
    const ownerId = await idOf(cookie);
    const owner = forUser(db, ownerId),
      reader = forUser(db, await idOf(otherCookie));
    const { token } = await owner.mcpTokens.create("Track delete");
    const call = async (name: string, args: Record<string, unknown>) =>
      (
        await (
          await rpc("tools/call", { name, arguments: args }, { authorization: "Bearer " + token })
        ).json()
      ).result;
    for (const trigger of ["enrollment", "attempt", "flag"]) {
      const { track, target } = await createFlagSource(db, ownerId);
      const id = track.id,
        opts = { confirmDeleteTrack: true, expectedRevision: track.revision };
      if (trigger === "enrollment")
        await reader.enrollTrack((await owner.getPublicHandle())!, track.slug);
      if (trigger === "flag")
        expect(await reader.submitFlag(target, { kind: "unclear" })).toBeDefined();
      if (trigger === "attempt") {
        const ex = (await owner.createTrackExercise(id, {
          body: explanation,
          unlockedBy: [target.lessonId],
        }))!;
        await owner.markLessonRead(target.lessonId);
        expect(
          (await call("submit_exercise_attempt", { exerciseId: ex.id, answer: "One then two." }))
            .isError,
        ).not.toBe(true);
      }
      const refusal = await call("delete_track", { id });
      expect(refusal.isError).toBe(true);
      const { error } = refusal.structuredContent;
      const expected =
        trigger === "enrollment"
          ? "Enrollments: 1"
          : trigger === "flag"
            ? "Flags: 1"
            : "Track Exercises: 1, Exercise Attempts: 1 from 1 learner";
      expect(error).toContain(`Track ${id} has data for 1 learner (${expected})`);
      expect(error).toContain("confirmDeleteTrack: true");
      expect(error).toContain("expectedRevision");
      const path = "/api/tracks/" + id;
      for (const res of [
        await request(path, cookie, "DELETE"),
        await request(path, cookie, "DELETE", opts),
      ]) {
        expect(res.status).toBe(409);
        expect(await res.json()).toMatchObject({ message: error });
      }
      const query = await request(
        path + "?confirmDeleteTrack=true&expectedRevision=" + track.revision,
        cookie,
        "DELETE",
      );
      expect(query.status).toBe(400);
      expect(await query.json()).toMatchObject({ message: "Unexpected query parameters" });
      expect(await call("delete_track", { id })).toMatchObject({
        isError: true,
        structuredContent: { error },
      });
      expect((await call("delete_track", { id, ...opts })).structuredContent).toEqual({ id });
    }
  });

  test("learning pages and writes bind each Session to its own Profile, Track, Topic and Lesson", async () => {
    const a = await signIn("alice");
    const b = await signIn("bob", "ru");
    const me = await (await request("/api/me", b)).json();
    expect(me).toMatchObject({
      user: { login: "bob" },
      mcpUrl: publicOrigin + "/mcp",
    });
    expect(me).not.toHaveProperty("onboarded");
    const bob = forUser(db, me.user.id);
    const track = await bob.createTrack("Private learning");
    const topic = await bob.upsertTopic({ slug: "queues", title: "Queues" });
    await bob.attachTopicToTrack(track.id, topic.id, 0);
    await bob.recordReviewResult(topic.id, "weak");
    await db.$client.query(
      "update review_items set due_at = now() where user_id = $1 and topic_id = $2",
      [me.user.id, topic.id],
    );
    expect((await (await request("/api/dashboard", a)).json()).dueReviewsCount).toBe(0);
    expect((await (await request("/api/dashboard", b)).json()).dueReviewsCount).toBe(1);
    const lesson = (await bob.createLesson({
      topicId: topic.id,
      title: "Delivery",
      blocks: [
        {
          type: "quiz",
          id: "q",
          questions: [{ prompt: "Pick", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 }],
        },
      ],
    }))!;
    const routes = (trackId: string, topicId: string, lessonId: string) =>
      [
        ["/api/tracks/" + trackId + "/graph", "GET"],
        ["/api/topics/" + topicId, "GET"],
        ["/api/lessons/" + lessonId, "GET"],
        ["/api/lessons/" + lessonId + "/read", "POST"],
        ["/api/lessons/" + lessonId + "/quiz/q", "POST", { answers: [1] }],
      ] as const;
    const own = routes(track.id, topic.id, lesson.id);
    for (const [path, method, body] of [
      ...own,
      ["/api/me", "GET"],
      ["/api/dashboard", "GET"],
    ] as const) {
      expect((await request(path, "", method, body)).status, path).toBe(401);
    }
    const missing = crypto.randomUUID();
    for (const [path, method, body] of [...own, ...routes(missing, missing, missing)]) {
      expect((await request(path, a, method, body)).status, path).toBe(404);
    }
    for (const path of ["/api/me", "/api/dashboard"]) {
      expect((await request(path + "?userId=" + me.user.id, a)).status).toBe(400);
    }
    expect((await (await request("/api/me", a)).json()).user.id).not.toBe(me.user.id);
    const before = await bob.getProfile();
    expect(
      (await request("/api/profile/questionnaire", a, "PUT", { goals: ["Learn"] })).status,
    ).toBe(404);
    expect(await (await request("/api/me", a)).json()).not.toHaveProperty("onboarded");
    expect(await bob.getProfile()).toEqual(before);
    for (const prefix of ["", "/ru"]) {
      const landing = await request((prefix || "/") + "?from=link", a);
      expect(landing.status).toBe(200);
      expect(landing.headers.get("cache-control")).toBe("private, no-store");
      expect(await landing.text()).not.toContain("Alice");
      const login = await request(prefix + "/login?from=link", a);
      expect(login.headers.get("location")).toBe(prefix + "/app?from=link");
      const missing = await fetch(origin + prefix + "/topics/" + crypto.randomUUID(), {
        headers: { cookie: a, accept: "text/html" },
      });
      expect(missing.status).toBe(404);
      const html = await missing.text();
      const messages = prefix ? ru : en;
      expect(html).toMatch(new RegExp('<html[^>]* lang="' + (prefix ? "ru" : "en") + '"'));
      expect(html).toContain(`<title>${messages.common.notFound} · ${messages.brand}</title>`);
      expect(html).toContain(`<h1 class="s-title">${messages.common.notFound}</h1>`);
      expect(html).toContain(
        '<a class="s-link" href="' + (prefix || "/") + '">' + messages.common.home + "</a>",
      );
      const dashboard = await request(prefix + "/dashboard", a);
      expect(dashboard.status).toBe(200);
      expect(dashboard.headers.get("cache-control")).toBe("private, no-store");
      const body = await dashboard.text();
      expect(body).toContain(messages.homeStart.title);
      expect(body).toContain(messages.homeStart.connectTitle);
      expect(body).toContain(messages.homeStart.browse);
      expect(body).toContain('href="' + (prefix || "") + '/settings/connect?learn=1"');
      expect(body).toContain(`aria-label="${messages.nav.account}"`);
    }
    const russianRoot = await request("/?from=link", a + "; startodel_language=ru");
    expect(russianRoot.headers.get("location")).toBe("/ru?from=link");
    expect((await request("/onboarding/connect", a)).headers.get("location")).toBe("/dashboard");
    expect((await (await request("/api/dashboard", a)).json()).tracks).not.toContainEqual(
      expect.objectContaining({ trackId: track.id }),
    );
    expect(await (await request(own[0][0], b)).json()).toMatchObject({
      topics: [{ id: topic.id, level: 0 }],
    });
    expect(await (await request(own[1][0], b)).json()).toMatchObject({
      topic: { id: topic.id },
      lessons: [{ id: lesson.id, readAt: null }],
      prerequisites: [],
      dependents: [],
    });
    const lessonView = await (await request(own[2][0], b)).json();
    expect(lessonView.lesson.blocks[0].questions[0]).toEqual({
      prompt: "Pick",
      options: ["A", "B"],
      lang: lesson.language,
    });
    expect(lessonView).toMatchObject({
      lesson: { id: lesson.id },
      readAt: null,
      mastery: 0,
    });
    expect(await (await request(own[3][0], b, "POST")).json()).toMatchObject({ mastery: 1 });
    expect((await request(own[4][0], b, "POST", { answers: [20] })).status).toBe(400);
    for (const response of [
      { choice: 1, unknown: true },
      { unknown: true, confidence: "sure" },
      { choice: 1, reasoning: "A guess" },
      { unknown: true, extra: "A guess" },
    ]) {
      const bad = await request(own[4][0], b, "POST", { answers: [response] });
      expect(bad.status).toBe(400);
      expect((await bad.json()).message).toContain(quizAnswersMessage);
    }
    expect(
      await (
        await request(own[4][0], b, "POST", {
          answers: [{ unknown: true }],
        })
      ).json(),
    ).toMatchObject({
      correct: 0,
      total: 1,
      perQuestion: [null],
      questionResults: [{ unknown: true }],
      mastery: 1,
    });
    expect(await (await request(own[4][0], b, "POST", { answers: [1] })).json()).toEqual({
      correct: 1,
      total: 1,
      perQuestion: [true],
      questionResults: [
        { hash: expect.any(String), prompt: "Pick", chosen: "B", correct: true, unknown: false },
      ],
      feedback: [{ correctIndex: 1 }],
      mastery: 2,
    });
    expect((await (await request(own[2][0], b)).json()).quizAttempts).toEqual([
      {
        lessonId: lesson.id,
        blockId: "q",
        answers: [1],
        questionResults: [
          { hash: expect.any(String), prompt: "Pick", chosen: "B", correct: true, unknown: false },
        ],
        perQuestion: [true],
        feedback: [{ correctIndex: 1 }],
        correct: 1,
        total: 1,
      },
    ]);
    expect((await bob.getProgress()).recentQuizAttempts[0]).toMatchObject({ source: "ui" });
    expect((await (await request("/api/dashboard", b)).json()).tracks).toContainEqual(
      expect.objectContaining({ trackId: track.id, total: 1, completed: 1, percent: 100 }),
    );
  });

  async function issueToken(cookie: string) {
    const issued = await request("/api/mcp-tokens", cookie, "POST", { name: "Learning agent" });
    expect(issued.status).toBe(201);
    const result = await issued.json();
    expect(Object.keys(result).sort()).toEqual([
      "clientName",
      "clientVersion",
      "createdAt",
      "id",
      "lastUsedAt",
      "name",
      "prefix",
      "revokedAt",
      "token",
    ]);
    return result as { token: string; id: string; prefix: string };
  }

  test("a Session creates an MCP Token once and lists only its metadata", async () => {
    const a = await signIn("alice");
    const { token, id, prefix } = await issueToken(a);
    expect(/^sto_[A-Za-z0-9_-]{43}$/.test(token)).toBe(true);
    expect(token.startsWith(prefix) && prefix.length < token.length).toBe(true);
    const {
      rows: [stored],
    } = await db.$client.query("select * from mcp_tokens where id = $1", [id]);
    expect(JSON.stringify(stored).includes(token)).toBe(false);
    expect(stored.token_hash === createHash("sha256").update(token).digest("hex")).toBe(true);
    expect(stored.token_prefix).toBe(prefix);
    const listed = await request("/api/mcp-tokens", a);
    expect(listed.status).toBe(200);
    const body = await listed.text();
    expect(body.includes(token) || body.includes(stored.token_hash)).toBe(false);
    expect(JSON.parse(body)).toContainEqual({
      id,
      prefix,
      name: "Learning agent",
      clientName: null,
      clientVersion: null,
      createdAt: expect.any(String),
      lastUsedAt: null,
      revokedAt: null,
    });
    const settings = await request("/settings", a);
    expect(settings.status).toBe(200);
    const html = await settings.text();
    expect(html.match(/id="s-layer"/g)).toHaveLength(1);
    expect(html).toContain(prefix + "…");
    expect(html.includes(token)).toBe(false);
  });

  test.runIf(!!chromePath())(
    "an Owner can create a token in Advanced, copy it once and revoke it from Connections",
    async () => {
      const session = await signIn("settings");
      const profile = await (await request("/api/profile", session)).json();
      expect(profile.onboardedAt).toBeNull();
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const page = await browser.newPage({ permissions: ["clipboard-read", "clipboard-write"] });
        const [name, value] = session.split("=");
        await page.context().addCookies([{ name: name!, value: value!, url: origin }]);
        await page.goto(origin + "/settings");
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await page
          .locator("#connections")
          .getByRole("link", { name: en.dashboard.connect })
          .click();
        await page.waitForURL(origin + "/settings/connect");
        await page.getByRole("radio", { name: en.agent.chatgptHint }).click();
        await page.getByText(en.agent.chatgptAdd).waitFor();
        await page.getByRole("button", { name: en.agent.advanced }).click();
        await page.getByLabel(en.token.name).fill("Workstation");
        await page.getByRole("button", { name: en.token.create }).click();
        const notice = page.getByRole("status").filter({ hasText: en.token.once });
        await notice
          .getByRole("button", { name: en.ui.show.replace("{label}", en.settings.token) })
          .click();
        const secret = await notice.locator("code").innerText();
        expect(/^sto_[A-Za-z0-9_-]{43}$/.test(secret)).toBe(true);
        await notice.getByRole("button", { name: en.ui.copy, exact: false }).click();
        expect((await page.evaluate(() => navigator.clipboard.readText())) === secret).toBe(true);
        await notice.getByRole("button", { name: en.token.dismiss }).click();
        expect(await page.getByText(secret, { exact: true }).count()).toBe(0);
        await page.getByRole("link", { name: en.settings.back }).click();
        await page.waitForURL(origin + "/settings");
        const list = page.getByRole("list", { name: en.settings.connections });
        const row = list.getByRole("listitem").filter({ hasText: "Workstation" });
        await row.getByText(en.connectedAgent.unused).waitFor();
        await row.getByRole("button", { name: en.token.revoke }).click();
        const dialog = page.getByRole("dialog", { name: en.settings.confirm });
        await dialog.getByText(en.settings.revokeEffect.replace("{name}", "Workstation")).waitFor();
        await dialog.getByRole("button", { name: en.common.cancel }).click();
        await row.getByRole("button", { name: en.token.revoke }).click();
        await dialog.getByRole("button", { name: en.token.revoke }).click();
        await page.getByText(en.settings.connectionsEmpty).waitFor();
        expect((await rpc("ping", {}, { authorization: "Bearer " + secret })).status).toBe(401);
        expect(await (await request("/api/profile", session)).json()).toEqual(profile);
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  function rpc(method: string, params: unknown, headers: Record<string, string> = {}) {
    return fetch(origin + "/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
  }

  test("the zero-Track dashboard follows the Owner's first active MCP connection", async () => {
    const cookie = await signIn("dashboard");
    const { user } = await (await request("/api/me", cookie)).json();
    const owner = forUser(db, user.id);
    await owner.updateProfile({ onboardedAt: new Date(), goals: ["queues"] });

    async function connected() {
      const response = await request("/api/dashboard", cookie);
      expect(response.status).toBe(200);
      const board = await response.json();
      const probe = await request("/api/dashboard/onboarding", cookie);
      expect(probe.status).toBe(200);
      expect(probe.headers.get("cache-control")).toBe("private, no-store");
      expect(await probe.json()).toEqual({
        hasTrack: board.tracks.length > 0,
        hasConnectedAgent: board.hasConnectedAgent,
      });
      return board.hasConnectedAgent;
    }

    async function page(prefix: string, cookies = cookie) {
      const response = await request(prefix + "/dashboard", cookies);
      expect(response.status).toBe(200);
      const html = await response.text();
      return html.slice(html.indexOf("<body"), html.indexOf("</main>"));
    }

    expect((await request("/api/dashboard/onboarding")).status).toBe(401);
    expect(await connected()).toBe(false);
    const foreign = await issueToken(await signIn("bob"));
    expect((await rpc("ping", {}, { authorization: "Bearer " + foreign.token })).status).toBe(200);
    const token = await owner.mcpTokens.create("First connection");
    expect(await connected()).toBe(false);

    const locales = [
      ["/ru", ru],
      ["", en],
    ] as const;
    for (const [prefix, messages] of locales) {
      const html = await page(prefix);
      expect(html).toContain(`href="${prefix}/settings/connect?learn=1"`);
      expect(html).toContain(messages.dashboard.connect);
      expect(html).toContain(messages.homeStart.connectText);
      expect(html).toContain(messages.homeStart.browse);
      expect(html).not.toMatch(/class="s-prompt"|class="s-empty|is-collapsed|s-rail--collapsed/);
    }
    const collapsed = await page("", cookie + "; startodel-rail-collapsed=true");
    expect(collapsed).toContain("is-collapsed");
    expect(collapsed).toContain("s-rail--collapsed");

    expect((await rpc("ping", {}, { authorization: "Bearer " + token.token })).status).toBe(200);
    expect(await connected()).toBe(true);
    for (const [prefix, messages] of locales) {
      const html = await page(prefix);
      expect(html).toContain(messages.dashboard.waiting);
      expect(html).toContain(messages.dashboard.first);
      expect(html).toContain(messages.dashboard.sendPrompt);
      expect(html).toContain(messages.next.buildPrompt.replace("{goals}", "queues"));
      expect(html).toContain(messages.agent.copy);
      expect(html).not.toMatch(/class="s-empty|href="(?:\/ru)?\/settings\/connect"/);
    }
    await owner.mcpTokens.revoke(token.id);
    expect(await connected()).toBe(false);
    await owner.createTrack({ title: "First Track", slug: "first-dashboard-track" });
    expect(await connected()).toBe(false);
  });

  test("the first connection from an empty dashboard shows the starter prompt and a way back to Tracks", async () => {
    const cookie = await signIn("first-prompt");
    const { user } = await (await request("/api/me", cookie)).json();
    const owner = forUser(db, user.id);
    await owner.updateProfile({ onboardedAt: new Date(), goals: ["queues"] });

    function mainOf(html: string) {
      const start = html.indexOf("<main");
      const end = html.indexOf("</main>");
      expect(start, html.slice(0, 200)).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      return html.slice(start, end);
    }
    async function main(path: string) {
      const response = await request(path, cookie);
      expect(response.status, path).toBe(200);
      return mainOf(await response.text());
    }
    function anchors(html: string) {
      return [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map((match) => match[0]);
    }

    const locales = [
      ["", en],
      ["/ru", ru],
    ] as const;
    for (const [prefix, messages] of locales) {
      const dashboard = await main(prefix + "/dashboard");
      expect(dashboard).toContain(`href="${prefix}/settings/connect?learn=1"`);
      const settingsPage = await main(prefix + "/settings");
      expect(settingsPage).toContain(`href="${prefix}/settings/connect"`);
      expect(settingsPage).not.toContain("learn=1");
      const waiting = await main(prefix + "/settings/connect?learn=1");
      expect(waiting).toContain(messages.agent.choose);
      expect(waiting).not.toContain("s-prompt__text");
      // The setup-specific return action remains hidden until a connection exists;
      // the shared Settings shell still provides a way back to Learning.
      expect(waiting).not.toContain(messages.dashboard.returnTracks);
      expect(
        anchors(waiting).some(
          (anchor) =>
            anchor.includes(`href="${prefix}/settings?from=learning"`) &&
            anchor.includes(messages.settings.back),
        ),
      ).toBe(true);
    }

    const token = await owner.mcpTokens.create("First prompt");
    expect((await rpc("ping", {}, { authorization: "Bearer " + token.token })).status).toBe(200);

    for (const [prefix, messages] of locales) {
      const prompt = messages.next.buildPrompt.replace("{goals}", "queues");
      const learning = await main(prefix + "/settings/connect?learn=1");
      expect(learning).toContain(messages.agent.connected);
      expect(learning).toContain(messages.dashboard.sendPrompt);
      expect(learning).toContain(prompt);
      expect(learning).toContain("s-prompt__copy");
      expect(learning).toContain(messages.agent.copy);
      const returned = anchors(learning).filter(
        (anchor) =>
          anchor.includes(`href="${prefix}/dashboard"`) &&
          anchor.includes(messages.dashboard.returnTracks),
      );
      expect(returned).toHaveLength(1);
      expect(
        anchors(learning).some(
          (anchor) =>
            anchor.includes(`href="${prefix}/settings?from=learning"`) &&
            anchor.includes(messages.settings.back),
        ),
      ).toBe(true);

      const fromSettings = await main(prefix + "/settings/connect");
      expect(fromSettings).toContain(messages.agent.choose);
      expect(fromSettings).not.toContain("s-prompt__text");
      expect(fromSettings).not.toContain(messages.dashboard.sendPrompt);
      expect(fromSettings).not.toContain(prompt);
      expect(fromSettings).not.toContain(messages.dashboard.returnTracks);
      expect(
        anchors(fromSettings).some((anchor) => anchor.includes(`href="${prefix}/dashboard"`)),
      ).toBe(false);
      expect(
        anchors(fromSettings).some(
          (anchor) =>
            anchor.includes(`href="${prefix}/settings"`) && anchor.includes(messages.settings.back),
        ),
      ).toBe(true);
    }
  });

  test("proxied OAuth and MCP requests use the configured public origin", async () => {
    const forwarded = { "x-forwarded-host": "startodel.example", "x-forwarded-proto": "https" };
    const start = await fetch(origin + "/auth/github", { redirect: "manual", headers: forwarded });
    expect(new URL(start.headers.get("location")!).searchParams.get("redirect_uri")).toBe(
      publicOrigin + "/auth/github",
    );
    const { token } = await issueToken(await signIn("alice"));
    const headers = { ...forwarded, authorization: "Bearer " + token, origin: publicOrigin };
    expect((await rpc("ping", {}, headers)).status).toBe(200);
    expect((await rpc("ping", {}, { ...headers, origin: "https://other.example" })).status).toBe(
      403,
    );
  });

  test.each(["2025-11-25", "2026-07-28"] as const)(
    "an MCP client pinned to %s connects, lists Tools and reads its Owner's Profile",
    async (revision) => {
      const cookie = await signIn("sdk-owner");
      const { token, id } = await issueToken(cookie);
      const clientInfo = { name: "revision-client", version: revision };
      const client = new Client(clientInfo, {
        supportedProtocolVersions: [revision],
        versionNegotiation: { mode: revision === "2025-11-25" ? "legacy" : { pin: revision } },
      });
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL("/mcp", origin), {
            requestInit: { headers: { authorization: "Bearer " + token } },
          }),
        );
        expect(client.getNegotiatedProtocolVersion()).toBe(revision);
        expect(client.getServerVersion()).toMatchObject({
          name: "Startodel",
          icons: serverIcons(publicOrigin),
        });
        const { tools } = await client.listTools();
        expect(tools).toHaveLength(97);
        expect(tools).toContainEqual(expect.objectContaining({ name: "get_profile" }));
        const catalog = Object.fromEntries(tools.map(({ name, ...tool }) => [name, tool]));
        const contractVersion = deriveContractVersion(catalog, sections);
        expect(client.getServerVersion()?.version).toBe("1.0.0+" + contractVersion);
        const guide = await client.callTool({ name: "get_guide", arguments: {} });
        expect(guide.structuredContent).toMatchObject({ contractVersion });
        expect((await client.listTools()).tools).toEqual(tools);
        const profile = await client.callTool({ name: "get_profile", arguments: {} });
        expect(profile.structuredContent).toMatchObject({ login: "sdk-owner" });
        const tokens = await (await request("/api/mcp-tokens", cookie)).json();
        expect(tokens).toContainEqual(
          expect.objectContaining({ id, clientName: clientInfo.name, clientVersion: revision }),
        );
      } finally {
        await client.close();
      }
    },
  );

  test("MCP challenges missing, malformed, unknown, revoked and cookie-only credentials before a Tool runs", async () => {
    const cookie = await signIn("alice");
    const { token, id } = await issueToken(cookie);
    expect((await request("/api/mcp-tokens/" + id, cookie, "DELETE")).status).toBe(204);
    const profile = await (await request("/api/profile", cookie)).json();
    const headersToReject: Record<string, string>[] = [
      {},
      { authorization: "Bearer invalid" },
      { authorization: "Bearer sto_" + "a".repeat(43) },
      { authorization: "Bearer " + token },
      { cookie },
      { cookie, authorization: "Bearer " + token },
      { accept: "text/html" },
    ];
    for (const headers of headersToReject) {
      const response = await rpc(
        "tools/call",
        { name: "update_profile", arguments: { goals: ["unauthorized"] } },
        headers,
      );
      expect(response.status).toBe(401);
      expect(response.headers.get("www-authenticate")).toBe(
        `Bearer resource_metadata="${publicOrigin}/.well-known/oauth-protected-resource/mcp"`,
      );
    }
    expect((await fetch(origin + "/mcp")).status).toBe(401);
    expect(await (await request("/api/profile", cookie)).json()).toEqual(profile);
    const { rows } = await db.$client.query(
      "select last_used_at, revoked_at from mcp_tokens where id = $1",
      [id],
    );
    expect(rows[0]).toEqual({ last_used_at: null, revoked_at: expect.any(Date) });
  });

  test("only the issuing Session's User can list and revoke an MCP Token", async () => {
    const a = await signIn("alice");
    const b = await signIn("bob");
    const foreign = await issueToken(b);
    const list = await request("/api/mcp-tokens", a);
    expect(list.status).toBe(200);
    expect((await list.json()).some((row: { id: string }) => row.id === foreign.id)).toBe(false);
    for (const id of [foreign.id, crypto.randomUUID()]) {
      expect((await request("/api/mcp-tokens/" + id, a, "DELETE")).status).toBe(404);
    }
    for (const method of ["GET", "POST", "DELETE"]) {
      const path = "/api/mcp-tokens" + (method === "DELETE" ? "/" + foreign.id : "");
      const response = await fetch(origin + path, {
        method,
        headers: { authorization: "Bearer " + foreign.token },
      });
      expect(response.status).toBe(401);
    }
    const { rows } = await db.$client.query("select revoked_at from mcp_tokens where id = $1", [
      foreign.id,
    ]);
    expect(rows[0]).toEqual({ revoked_at: null });
  });

  test("the SDK client discovers the learning Tools and the Bearer Owner scopes every Profile and Track operation", async () => {
    const a = await signIn("sdk-owner");
    const b = await signIn("bob");
    const profileA = await (await request("/api/profile", a)).json();
    const profileB = await (await request("/api/profile", b)).json();
    const before = await (await request("/api/tracks", a)).json();
    const foreign = await (
      await request("/api/tracks", b, "POST", { title: "Private Track" })
    ).json();
    const bob = forUser(db, profileB.userId);
    const original = await bob.getTrack(foreign.id);
    expect(original).toMatchObject({ title: "Private Track" });
    const { token } = await issueToken(a);
    const client = new Client({ name: "integration-test", version: "1.0.0" });
    async function call(name: string, args: Record<string, unknown> = {}, error = false) {
      const result = CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
      expect(result.isError ?? false).toBe(error);
      const [content] = result.content;
      if (content?.type !== "text") throw new Error("Expected text content");
      return JSON.parse(content.text);
    }
    try {
      // Supply the other User's Session alongside the token on every request.
      await client.connect(
        new StreamableHTTPClientTransport(new URL("/mcp", origin), {
          requestInit: { headers: { authorization: "Bearer " + token, cookie: b } },
        }),
      );
      const { tools } = await client.listTools();
      expect(tools.map(({ name }) => name).sort()).toEqual([
        "add_edges",
        "add_grill_questions",
        "apply_board_ops",
        "assess_exercise_attempt",
        "attach_topics_to_track",
        "cancel_track_verification",
        "check_teaching_plan",
        "check_track",
        "compact_board",
        "create_board",
        "create_lesson",
        "create_track",
        "create_track_exercise",
        "delete_lesson",
        "delete_lesson_block",
        "delete_topic",
        "delete_track",
        "delete_track_exercise",
        "detach_topic_from_track",
        "edit_lesson_blocks",
        "finish_audit_run",
        "finish_grill",
        "get_board",
        "get_board_review",
        "get_grill",
        "get_grill_candidates",
        "get_guide",
        "get_lesson",
        "get_lesson_review_view",
        "get_next_exercise_hint",
        "get_probe_evidence",
        "get_probe_packet",
        "get_probe_validity",
        "get_profile",
        "get_progress",
        "get_topic",
        "get_track",
        "get_track_analytics",
        "get_track_audit",
        "get_track_content",
        "get_track_exercise",
        "get_track_graph",
        "get_track_scorecard",
        "get_track_verification",
        "get_translation_status",
        "insert_lesson_block",
        "issue_invite_codes",
        "judge_grill_answer",
        "list_audit_runs",
        "list_boards",
        "list_due_reviews",
        "list_exercise_attempts",
        "list_flags",
        "list_grills",
        "list_invite_codes",
        "list_lessons",
        "list_topics",
        "list_track_exercises",
        "list_track_probes",
        "list_tracks",
        "mark_lesson_read",
        "move_lesson",
        "move_lesson_block",
        "read_guide",
        "read_track_exercise",
        "record_block_audits",
        "record_board_review",
        "record_lesson_rubrics",
        "record_probe_evidence",
        "record_probe_validity",
        "record_quiz_result",
        "record_review_result",
        "record_subject_audits",
        "remove_edge",
        "rename_board",
        "request_track_reset",
        "resolve_flag",
        "retract_probe_isolation",
        "reveal_exercise_solution",
        "revoke_invite_code",
        "search_track_content",
        "set_mastery",
        "set_track_visibility",
        "start_audit_run",
        "start_grill",
        "start_track_verification",
        "submit_exercise_attempt",
        "submit_grill_answer",
        "update_grill",
        "update_lesson",
        "update_lesson_block",
        "update_profile",
        "update_topic",
        "update_track",
        "update_track_exercise",
        "upsert_topics",
        "validate_exercise",
      ]);
      for (const tool of tools) {
        expect(tool.description?.trim().length).toBeGreaterThan(0);
        expect(tool.inputSchema).toMatchObject({ type: "object", additionalProperties: false });
        expect(JSON.stringify(tool.inputSchema)).not.toMatch(/"(userId|ownerId|user_id)"\s*:/);
      }
      expect(await call("get_profile")).toEqual({
        ...profileA,
        login: "sdk-owner",
        preferredLanguage: null,
      });
      const updated = await call("update_profile", { goals: ["Transactions"] });
      expect(updated).toMatchObject({ id: profileA.id, goals: ["Transactions"] });
      expect(await (await request("/api/profile", a)).json()).toEqual(updated);
      expect(await (await request("/api/profile", b)).json()).toEqual(profileB);

      const { authoring, ...own } = await call("create_track", {
        title: "Databases",
        slug: "db-foundations",
        language: "pt-br",
      });
      expect(authoring.track.id).toBe(own.id);
      expect(own).toMatchObject({ title: "Databases", language: "pt-br", userId: profileA.userId });
      expect(await call("get_track", { id: own.id })).toEqual(own);
      expect(await call("list_tracks")).toEqual([
        ...before.map((t: { slug: string }) => ({
          ...t,
          url: publicOrigin + "/tracks/" + t.slug,
          translation: "original",
        })),
        own,
      ]);
      const renamed = await call("update_track", {
        id: own.id,
        title: "Database design",
        language: "ru",
      });
      expect(renamed).toMatchObject({
        id: own.id,
        title: "Database design",
        language: "ru",
        slug: "db-foundations",
      });
      expect(renamed).toEqual({
        ...(await (await request("/api/tracks/" + own.id, a)).json()),
        url: publicOrigin + "/tracks/db-foundations",
        translation: "original",
      });
      const slug = fixtureIdentity("database-design");
      expect(await call("update_track", { id: own.id, slug })).toMatchObject({ slug });
      const visibility = { trackId: own.id, visibility: "public" };
      expect(await call("set_track_visibility", visibility, true)).toEqual({
        error: `The user must accept the current Publishing rules and Terms of Use in the Startodel app before sharing a Track. Ask them to open ${publicOrigin}/tracks/${slug} and accept the terms for the requested visibility.`,
      });
      expect(
        (
          await request("/api/tracks/" + own.id + "/visibility", a, "PATCH", {
            visibility: "public",
            acceptTerms: true,
          })
        ).status,
      ).toBe(200);
      const published = await call("get_track", { slug });
      expect(published).toMatchObject({
        id: own.id,
        url: publicOrigin + "/tracks/" + slug,
        publicUrl: publicOrigin + "/ru/t/" + slug,
      });
      expect(await call("list_tracks")).toContainEqual(published);
      const english = { id: own.id, language: "en" };
      expect((await call("get_track", english)).publicUrl).toBe(published.publicUrl);
      const translated = await call("update_track", {
        id: own.id,
        availableLanguages: ["ru", "en"],
        translation: {
          language: "en",
          title: "Translated design",
          description: "English overview",
        },
      });
      const englishUrl = publicOrigin + "/t/" + slug;
      expect(translated.publicUrl).toBe(englishUrl);
      expect(
        (await call("get_track_graph", { trackId: own.id, language: "en" })).track.publicUrl,
      ).toBe(englishUrl);
      expect((await call("get_track", english)).publicUrl).toBe(englishUrl);
      expect((await call("get_track", { id: own.id })).publicUrl).toBe(published.publicUrl);
      for (const next of ["private", "public", "private"])
        expect(
          await call("set_track_visibility", { ...visibility, visibility: next }),
        ).toMatchObject({ visibility: next });
      expect(await call("get_track", { id: own.id })).not.toHaveProperty("publicUrl");
      for (const id of [foreign.id, crypto.randomUUID()]) {
        expect(
          await call("set_track_visibility", { trackId: id, visibility: "public" }, true),
        ).toEqual({
          error: "Not found",
        });
        expect(await call("get_track", { id }, true)).toEqual({ error: "Not found" });
        expect(await call("update_track", { id, title: "changed" }, true)).toEqual({
          error: "Not found",
        });
      }
      for (const [name, args] of [
        ["get_profile", { userId: profileB.userId }],
        ["create_track", { title: "   " }],
        ["create_track", { title: "SQL", language: "EN" }],
        ["update_track", { id: own.id, language: "" }],
        ["create_track", { title: "Invalid slug", slug: "a/b" }],
        ["update_track", { id: own.id, slug: "Upper" }],
        ["set_track_visibility", { ...visibility, acceptTerms: true }],
        ["update_profile", { goals: [7] }],
        ["get_track", { id: "invalid" }],
        ["update_track", { id: foreign.id, title: "other", ownerId: profileB.userId }],
      ] as const) {
        expect((await client.callTool({ name, arguments: args })).isError).toBe(true);
      }
      expect(await bob.getTrack(foreign.id)).toEqual(original);
    } finally {
      await client.close();
    }
  });

  test("initialize records the reported client only on the authenticated MCP Token", async () => {
    const a = await signIn("alice");
    const b = await signIn("bob");
    const { token, id } = await issueToken(a);
    const spare = await issueToken(a);
    const other = await issueToken(b);
    const headers = { authorization: "Bearer " + token, cookie: b };
    const initialize = (name: string, version: string) =>
      rpc(
        "initialize",
        {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name, version },
        },
        headers,
      );
    const list = async (cookie: string) => (await request("/api/mcp-tokens", cookie)).json();
    const current = async () => (await list(a)).find((row: { id: string }) => row.id === id);

    const initialized = await (await initialize("  <editor>  ", "  1.2  ")).json();
    const guided = await (
      await rpc("tools/call", { name: "get_guide", arguments: {} }, headers)
    ).json();
    expect(guided.result.content[0].type).toBe("text");
    const { contractVersion } = JSON.parse(guided.result.content[0].text);
    expect(contractVersion).toMatch(/^[a-f0-9]{12}$/);
    expect(initialized.result.serverInfo).toMatchObject({
      name: "Startodel",
      version: `1.0.0+${contractVersion}`,
      icons: serverIcons(publicOrigin),
    });
    expect(initialized.result.serverInfo.version).toMatch(/^1\.0\.0\+[a-f0-9]{12}$/);
    const first = await current();
    expect(first).toMatchObject({
      clientName: "<editor>",
      clientVersion: "1.2",
      lastUsedAt: expect.any(String),
    });
    // An unchanged timestamp alone would also pass if every request rewrote the same values.
    const rowVersion = async () =>
      (await db.$client.query("select xmin from mcp_tokens where id=$1", [id])).rows[0].xmin;
    const initialVersion = await rowVersion();
    await rpc("ping", {}, headers);
    const warmed = await (await initialize("<editor>", "1.2")).json();
    expect(warmed.result.serverInfo.version).toBe(`1.0.0+${contractVersion}`);
    expect(await rowVersion()).toBe(initialVersion);
    expect(await current()).toEqual(first);
    await initialize("🧭".repeat(129), "v".repeat(65));
    expect(await current()).toMatchObject({
      clientName: "🧭".repeat(128),
      clientVersion: "v".repeat(64),
      lastUsedAt: first.lastUsedAt,
    });
    const { user } = await (await request("/api/me", b)).json();
    await forUser(db, user.id).recordMcpActivity(
      { kind: "token", id },
      { name: "foreign", version: "9" },
    );
    expect((await current()).clientName).toBe("🧭".repeat(128));
    await initialize(" \u0000  ", " 2\u202e.0 ");
    expect(await current()).toMatchObject({ clientName: null, clientVersion: "2 .0" });
    expect(await list(a)).toContainEqual(
      expect.objectContaining({
        id: spare.id,
        clientName: null,
        clientVersion: null,
        lastUsedAt: null,
      }),
    );
    const foreign = await list(b);
    expect(foreign).not.toContainEqual(expect.objectContaining({ id }));
    expect(foreign).toContainEqual(
      expect.objectContaining({
        id: other.id,
        clientName: null,
        clientVersion: null,
        lastUsedAt: null,
      }),
    );
  });

  test("successful MCP requests advance lastUsedAt", async () => {
    const a = await signIn("alice");
    const { token, id } = await issueToken(a);
    const headers = { authorization: "Bearer " + token };
    async function lastUse() {
      const list = await (await request("/api/mcp-tokens", a)).json();
      return list.find((row: { id: string }) => row.id === id).lastUsedAt;
    }
    expect(await lastUse()).toBeNull();
    const first = await rpc("tools/list", {}, headers);
    expect(first.status).toBe(200);
    expect(Date.parse(await lastUse())).toBeGreaterThan(0);
    // An existing last-use value makes the second check independent of clock resolution.
    const earlier = "2000-01-01T00:00:00.000Z";
    await db.$client.query("update mcp_tokens set last_used_at = $1 where id = $2", [earlier, id]);
    const second = await rpc("tools/call", { name: "get_profile" }, headers);
    expect((await second.json()).result.content[0].type).toBe("text");
    const lastSuccessfulUse = await lastUse();
    expect(Date.parse(lastSuccessfulUse)).toBeGreaterThan(Date.parse(earlier));
    expect((await request("/api/mcp-tokens/" + id, a, "DELETE")).status).toBe(204);
    expect((await rpc("tools/list", {}, headers)).status).toBe(401);
    expect(await lastUse()).toBe(lastSuccessfulUse);
  });
});
