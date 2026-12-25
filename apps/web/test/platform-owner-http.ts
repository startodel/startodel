import { BlockAudit, blockHash, type LessonBlocks } from "@startodel/core";
import {
  explanation,
  pastAttempt,
  sourceExercise,
} from "../../../packages/db/test/exercise-lesson.ts";
import { signAccess } from "../server/lib/oauth-jwt";
import {
  beginAuthorization,
  createDatabase,
  exchangeOAuthCode,
  forUser,
  registerOAuthClient,
} from "@startodel/db";
import { createHash, randomBytes } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "vite-plus/test";
import { checkMcpDiagnostics } from "./mcp-diagnostics-http";
import { trafficCollectionTests } from "./traffic-http";
import { startBuiltServer } from "./built-server";

export function platformOwnerHttpTests() {
  describe("Platform Owner reporting through MCP", () => {
    const owner = crypto.randomUUID();
    const otherOwner = crypto.randomUUID();
    const regular = crypto.randomUUID();
    const schema = "platform_" + owner.replaceAll("-", "");
    const reader = crypto.randomUUID();
    const issuer = "https://startodel.example";
    const secret = crypto.randomUUID();
    const date = (offset: number) =>
      new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
    let db: ReturnType<typeof createDatabase>;
    let databaseUrl: string;
    let app: Awaited<ReturnType<typeof startBuiltServer>>;
    let ownerToken: string;
    let ownerOAuth: string;
    let readerOAuth: string;
    let regularToken: string;

    async function rpc(token: string, method: string, params: object) {
      const response = await fetch(app.origin + "/mcp", {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      expect(response.status).toBe(200);
      return response.json();
    }

    beforeAll(async () => {
      // Platform totals require an empty namespace even when other suites are seeding Users.
      const url = new URL(process.env.DATABASE_URL_TEST!);
      url.searchParams.set("options", "-c search_path=" + schema + " -c timezone=UTC");
      databaseUrl = url.href;
      db = createDatabase(databaseUrl);
      await db.$client.query("create schema " + schema);
      const migrations = new URL("../../../packages/db/migrations/", import.meta.url);
      for (const file of (await readdir(migrations)).filter((f) => f.endsWith(".sql")).sort()) {
        const migration = await readFile(new URL(file, migrations), "utf8");
        await db.$client.query(migration.replaceAll('"public".', '"' + schema + '".'));
      }
      await db.$client.query(
        `
        insert into users(id,handle,login,created_at) values
          ($1,'operator','operator',current_date-60), ($2,'member','member',current_date-2),
          ($3,'reader','reader',current_date-1), (uuidv7(),'dormant','dormant',current_date-40),
          (uuidv7(),'waiting','waiting',now()), (uuidv7(),'offline','offline',now())`,
        [owner, regular, reader],
      );
      await db.$client.query(`
        insert into profiles(user_id,onboarded_at)
        select id,created_at from users where handle <> 'waiting'`);
      await db.$client.query(`
        insert into signup_sources(user_id,path,utm_source,referrer_host)
          select id,'/start',case when handle='member' then 'letter' end,
            case handle when 'reader' then 'news.example' when 'waiting' then 'www.startodel.example' end
          from users where handle in ('member','reader','waiting')`);
      ownerToken = (await forUser(db, owner).mcpTokens.create("reporting")).token;
      regularToken = (await forUser(db, regular).mcpTokens.create("studying")).token;
      await db.$client.query("update mcp_tokens set last_used_at=now()");
      await db.$client
        .query(`insert into mcp_tokens(user_id,name,token_prefix,token_hash,revoked_at)
        select id,'retired','old','retired',now() from users where handle='dormant'`);
      const redirectUri = "https://client.example/callback";
      const { id: clientId } = await registerOAuthClient(db, secret, {
        redirectUris: [redirectUri],
        authMethod: "none",
      });
      const oauth = async (userId: string) => {
        const verifier = randomBytes(32).toString("base64url");
        const params = { clientId, redirectUri, resource: issuer + "/mcp" };
        const request = await beginAuthorization(db, secret, {
          ...params,
          challenge: createHash("sha256").update(verifier).digest("base64url"),
        });
        const approval = await forUser(db, userId).connections.decide(secret, request, true);
        const grant = await exchangeOAuthCode(db, secret, {
          ...params,
          code: approval!.code!,
          verifier,
        });
        return signAccess(secret, issuer, grant!);
      };
      ownerOAuth = await oauth(owner);
      readerOAuth = await oauth(reader);
      await seedContent(db, owner, reader);
      await seedStudy(db);
      app = await startBuiltServer({
        DATABASE_URL: databaseUrl,
        NUXT_MCP_DIAGNOSTICS: undefined,
        NUXT_APP_SECRET: secret,
        MAIL_TRANSPORT: "capture",
        NUXT_OAUTH_GITHUB_REDIRECT_URL: issuer + "/auth/github",
        NUXT_PLATFORM_OWNER_IDS: otherOwner + ", " + owner.toUpperCase(),
      });
    });
    afterAll(async () => {
      if (app) await app.close();
      if (db) {
        try {
          await db.$client.query("drop schema " + schema + " cascade");
        } finally {
          await db.$client.end();
        }
      }
    });

    const tools = [
      "get_platform_overview",
      "get_signup_funnel",
      "get_traffic",
      "get_acquisition_funnel",
      "get_growth",
      "get_content_health",
      "get_learning_outcomes",
      "get_learner_study",
    ];
    async function call(name: string, args: object = {}, token = ownerToken) {
      const { error, result } = await rpc(token, "tools/call", { name, arguments: args });
      expect(error, name).toBeUndefined();
      expect(result.isError, name).toBeFalsy();
      expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
      return result.structuredContent;
    }

    beforeEach(async () => {
      await db.$client.query(`
        truncate page_visits, traffic_state;
        insert into traffic_state (salt, salt_day, collected_since) values ('fixture',current_date,current_date-40);
        insert into page_visits(created_at,visitor_hash,path,device,utm_source,referrer_host) values
          (current_date-40,'old','/old','desktop',null,null),
          (current_date-9,'prior','/start','desktop',null,null),
          (current_date-2,'a','/start','mobile','letter','news.example'),
          (current_date-2 + interval '1 minute','a','/more','mobile',null,'news.example'),
          (current_date-1,'a','/start','desktop',null,'startodel.example'),
          (current_date-1,'b','/more','tablet',null,'news.example'),
          (current_date,'c','/start','mobile','letter',null);`);
    });
    test("only the allowlisted User can discover and call each read-only Tool with either credential", async () => {
      for (const token of [regularToken, readerOAuth, ownerToken, ownerOAuth]) {
        const { tools: listed } = (await rpc(token, "tools/list", {})).result;
        for (const name of tools) {
          if (token === regularToken || token === readerOAuth) {
            expect(listed.some((tool: { name: string }) => tool.name === name)).toBe(false);
            expect((await rpc(token, "tools/call", { name, arguments: {} })).error).toMatchObject({
              code: -32602,
              message: expect.stringContaining(name + " not found"),
            });
          } else {
            expect(
              listed.find((tool: { name: string }) => tool.name === name)?.annotations.readOnlyHint,
            ).toBe(true);
            await call(name, {}, token);
          }
        }
      }
    });

    test("the Platform Owner's extended Tool catalog has its own contract version", async () => {
      const owner = await call("get_guide", {}, ownerToken);
      const learner = await call("get_guide", {}, regularToken);
      expect(owner.contractVersion).toMatch(/^[a-f0-9]{12}$/);
      expect(owner.contractVersion).not.toBe(learner.contractVersion);
    });

    test("the first initialize on a fresh server reports each catalog contractVersion", async () => {
      const databaseUrl = new URL(process.env.DATABASE_URL_TEST!);
      databaseUrl.searchParams.set("options", "-c search_path=" + schema + " -c timezone=UTC");
      const fresh = await startBuiltServer({
        DATABASE_URL: databaseUrl.href,
        NUXT_APP_SECRET: secret,
        MAIL_TRANSPORT: "capture",
        NUXT_OAUTH_GITHUB_REDIRECT_URL: issuer + "/auth/github",
        NUXT_PLATFORM_OWNER_IDS: otherOwner + ", " + owner.toUpperCase(),
      });
      try {
        const post = (token: string, method: string, params: object) =>
          fetch(fresh.origin + "/mcp", {
            method: "POST",
            headers: {
              authorization: "Bearer " + token,
              accept: "application/json, text/event-stream",
              "content-type": "application/json",
            },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          });
        const initialize = async (token: string) => {
          const response = await post(token, "initialize", {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "catalog", version: "0" },
          });
          expect(response.status).toBe(200);
          return response.json();
        };
        const guideVersion = async (token: string) => {
          const response = await post(token, "tools/call", { name: "get_guide", arguments: {} });
          expect(response.status).toBe(200);
          const body = await response.json();
          expect(body.result.isError).toBeFalsy();
          return JSON.parse(body.result.content[0].text).contractVersion as string;
        };

        const learnerInit = await initialize(regularToken);
        const ownerInit = await initialize(ownerToken);
        const learnerVersion = learnerInit.result.serverInfo.version as string;
        const ownerVersion = ownerInit.result.serverInfo.version as string;
        expect(learnerVersion).toMatch(/^1\.0\.0\+[a-f0-9]{12}$/);
        expect(ownerVersion).toMatch(/^1\.0\.0\+[a-f0-9]{12}$/);
        expect(learnerVersion).not.toBe("1.0.0");
        expect(ownerVersion).not.toBe(learnerVersion);
        expect(learnerVersion).toBe(`1.0.0+${await guideVersion(regularToken)}`);
        expect(ownerVersion).toBe(`1.0.0+${await guideVersion(ownerToken)}`);
        expect((await initialize(regularToken)).result.serverInfo.version).toBe(learnerVersion);
        expect((await initialize(ownerToken)).result.serverInfo.version).toBe(ownerVersion);
      } finally {
        await fresh.close();
      }
    }, 60_000);

    test("the overview counts distinct people, current content and recorded learning", async () => {
      const traffic = {
        visits7d: 5,
        visitors7d: 4,
        visits30d: 6,
        visitors30d: 5,
        collectedSince: date(-40) + "T00:00:00.000Z",
      };
      const filtered = await call("get_platform_overview");
      expect(filtered).toEqual({
        traffic,
        ownersExcluded: true,
        totalUsers: 5,
        activeUsers7d: 2,
        activeUsers30d: 3,
        connectedUsers: 2,
        tracksByVisibility: { private: 1, invite: 0, public: 0 },
        topics: 2,
        lessons: 0,
        blocks: 0,
        quizAnswers: 3,
        reviewsDone: 1,
        grills: 1,
        enrollments: 5,
      });
      expect(await call("get_platform_overview", { excludeOwners: false })).toEqual({
        ownersExcluded: false,
        totalUsers: 6,
        activeUsers7d: 3,
        activeUsers30d: 4,
        connectedUsers: 3,
        tracksByVisibility: { private: 2, invite: 1, public: 1 },
        topics: 5,
        lessons: 2,
        blocks: 5,
        quizAnswers: 8,
        reviewsDone: 2,
        grills: 2,
        enrollments: 6,
        traffic,
      });
    });

    test("an owner report excludes every configured Platform Owner", async () => {
      await db.$client.query(
        "insert into users(id,handle,login) values ($1,'operator-two','operator-two')",
        [otherOwner],
      );
      try {
        expect((await call("get_platform_overview")).totalUsers).toBe(5);
        expect((await call("get_platform_overview", { excludeOwners: false })).totalUsers).toBe(7);
      } finally {
        await db.$client.query("delete from users where id=$1", [otherOwner]);
      }
    });

    test("the signup funnel restricts the cohort and requires every preceding milestone", async () => {
      const steps = [
        "signedUp",
        "onboardingFinished",
        "agentConnected",
        "firstTrack",
        "activated",
        "firstReviewDone",
      ];
      const assertFunnel = async (
        args: { since?: string; days?: number; excludeOwners?: boolean },
        counts: number[],
      ) => {
        expect(await call("get_signup_funnel", args)).toEqual({
          ownersExcluded: args.excludeOwners ?? true,
          steps: steps.map((step, i) => ({
            step,
            users: counts[i],
            rateFromPrevious: i && counts[i - 1] ? counts[i]! / counts[i - 1]! : null,
          })),
          overallRate: counts[0] ? counts[5]! / counts[0] : null,
        });
      };
      await assertFunnel({}, [5, 4, 3, 2, 1, 0]);
      await assertFunnel({ excludeOwners: false }, [6, 5, 4, 3, 2, 1]);
      await assertFunnel({ days: 3 }, [4, 3, 2, 2, 1, 0]);
      await assertFunnel({ since: date(-1) }, [3, 2, 1, 1, 1, 0]);
      await assertFunnel({ since: date(1) }, [0, 0, 0, 0, 0, 0]);
    });

    test("growth fills empty UTC days and counts each active learner once per calendar week", async () => {
      const expected = [
        { start: date(-3), signups: 0, activations: 0, activeUsers: 0 },
        { start: date(-2), signups: 1, activations: 0, activeUsers: 1 },
        { start: date(-1), signups: 1, activations: 1, activeUsers: 3 },
        { start: date(0), signups: 2, activations: 0, activeUsers: 3 },
      ];
      expect(await call("get_growth", { days: 4, interval: "day", excludeOwners: false })).toEqual({
        ownersExcluded: false,
        days: 4,
        interval: "day",
        series: expected,
      });
      expect(await call("get_growth", { days: 4 })).toEqual({
        ownersExcluded: true,
        days: 4,
        interval: "day",
        series: [
          expected[0],
          { ...expected[1], activeUsers: 0 },
          { ...expected[2], activeUsers: 2 },
          { ...expected[3], activeUsers: 2 },
        ],
      });
      const weekday = (new Date(date(0)).getUTCDay() + 6) % 7;
      const start = date(-weekday);
      const { series } = await call("get_growth", {
        days: 28,
        interval: "week",
        excludeOwners: false,
      });
      // Two Exercise Attempts by one User on different days of the same complete week.
      expect(series).toContainEqual({
        start: date(-weekday - 21),
        signups: 0,
        activations: 0,
        activeUsers: 1,
      });
      expect((await call("get_growth", { days: 1, interval: "week" })).series).toEqual([
        { start, signups: 2, activations: 0, activeUsers: 2 },
      ]);
    });

    test("traffic counts daily-unique visitors and clips breakdowns and buckets to the period", async () => {
      const invalid = await rpc(ownerToken, "tools/call", {
        name: "get_traffic",
        arguments: { excludeOwners: true },
      });
      expect(invalid.result).toMatchObject({
        isError: true,
        content: [{ text: expect.stringContaining("excludeOwners") }],
      });
      const report = await call("get_traffic", { days: 3, limit: 1 });
      expect(report).toEqual({
        ownersExcluded: false,
        collectedSince: date(-40) + "T00:00:00.000Z",
        note: expect.stringContaining("before"),
        visits: 5,
        visitors: 4,
        byLanding: [{ path: "/start", visits: 3, visitors: 3 }],
        bySource: [
          { source: "referrer:news.example", visits: 2, visitors: 2 },
          { source: "utm:letter", visits: 2, visitors: 2 },
          { source: "direct", visits: 1, visitors: 1 },
        ],
        byDevice: [
          { device: "mobile", visits: 3, visitors: 2 },
          { device: "desktop", visits: 1, visitors: 1 },
          { device: "tablet", visits: 1, visitors: 1 },
        ],
        series: [
          { start: date(-2), visits: 2, visitors: 1 },
          { start: date(-1), visits: 2, visitors: 2 },
          { start: date(0), visits: 1, visitors: 1 },
        ],
      });
      const monday = date(-((new Date(date(0)).getUTCDay() + 6) % 7));
      expect((await call("get_traffic", { since: date(0), interval: "week" })).series).toEqual([
        { start: monday, visits: 1, visitors: 1 },
      ]);
      expect(await call("get_traffic", { since: date(1) })).toMatchObject({
        visits: 0,
        visitors: 0,
        series: [],
        collectedSince: report.collectedSince,
      });
    });

    test("acquisition counts first touches and retained signup milestones by source", async () => {
      const steps = (counts: number[]) =>
        ["visitors", "signedUp", "agentConnected", "firstTrack", "activated"].map((step, i) => ({
          step,
          count: counts[i],
          rateFromPrevious:
            i && counts[i - 1] && counts[i]! <= counts[i - 1]! ? counts[i]! / counts[i - 1]! : null,
        }));
      expect(await call("get_acquisition_funnel", { days: 3 })).toEqual({
        ownersExcluded: true,
        periodStart: date(-2) + "T00:00:00.000Z",
        overallRate: 1 / 4,
        collectedSince: date(-40) + "T00:00:00.000Z",
        steps: steps([4, 4, 2, 2, 1]),
        bySource: [
          { source: "direct", overallRate: 0, steps: steps([1, 1, 0, 0, 0]) },
          { source: "referrer:news.example", overallRate: 1, steps: steps([1, 1, 1, 1, 1]) },
          { source: "unattributed", overallRate: null, steps: steps([0, 1, 0, 0, 0]) },
          { source: "utm:letter", overallRate: 0, steps: steps([2, 1, 1, 1, 0]) },
        ],
      });
      expect((await call("get_acquisition_funnel", { since: date(0) })).steps).toEqual(
        steps([1, 2, 0, 0, 0]),
      );
      expect((await call("get_acquisition_funnel", { since: date(1) })).steps).toEqual(
        steps([0, 0, 0, 0, 0]),
      );
    });

    test("acquisition clips visitors and signups at the same instant, including a partial UTC day", async () => {
      await db.$client.query(
        "update traffic_state set collected_since=current_date-2 + interval '30 seconds'",
      );
      const start = date(-2) + "T00:00:30.000Z";
      const clipped = await call("get_acquisition_funnel");
      expect(clipped.bySource).toContainEqual(
        expect.objectContaining({
          source: "referrer:news.example",
          steps: expect.arrayContaining([{ step: "visitors", count: 2, rateFromPrevious: null }]),
        }),
      );
      expect(clipped).toMatchObject({
        ownersExcluded: true,
        collectedSince: start,
        periodStart: start,
        steps: [{ count: 4 }, { count: 3 }, { count: 1 }, { count: 1 }, { count: 1 }],
      });
      await db.$client.query("update traffic_state set collected_since=current_date-65");
      for (const [excludeOwners, signups] of [
        [true, 5],
        [false, 6],
      ] as const) {
        expect(await call("get_acquisition_funnel", { days: 70, excludeOwners })).toMatchObject({
          ownersExcluded: excludeOwners,
          steps: [
            { count: 6 },
            { count: signups },
            { count: excludeOwners ? 3 : 4 },
            { count: excludeOwners ? 2 : 3 },
            { count: excludeOwners ? 1 : 2 },
          ],
        });
      }
      await db.$client.query("truncate traffic_state");
      expect(await call("get_acquisition_funnel")).toEqual({
        ownersExcluded: true,
        periodStart: null,
        collectedSince: null,
        overallRate: null,
        bySource: [],
        steps: ["visitors", "signedUp", "agentConnected", "firstTrack", "activated"].map(
          (step) => ({ step, count: 0, rateFromPrevious: null }),
        ),
      });
    });

    test("content health counts each current Block and withholds private titles", async () => {
      const privateTopic = { title: null, learners: 1, lessonReads: 0, attempts: 1 };
      expect(await call("get_content_health")).toEqual({
        ownersExcluded: true,
        tracksByVisibility: { private: 1, invite: 0, public: 0 },
        audits: { green: 0, yellow: 0, red: 0, unchecked: 0 },
        auditRuns: 0,
        inviteCodes: { issued: 0, redeemed: 0 },
        topTopics: [
          { title: "public Topic title", learners: 2, lessonReads: 1, attempts: 2 },
          privateTopic,
        ],
      });
      expect(await call("get_content_health", { excludeOwners: false })).toEqual({
        ownersExcluded: false,
        tracksByVisibility: { private: 2, invite: 1, public: 1 },
        audits: { green: 1, yellow: 1, red: 1, unchecked: 2 },
        auditRuns: 2,
        inviteCodes: { issued: 3, redeemed: 1 },
        topTopics: [
          { title: "public Topic title", learners: 3, lessonReads: 2, attempts: 6 },
          privateTopic,
        ],
      });
    });

    test("outcomes count first responses, self-assessments, current queues and calendar-day returns", async () => {
      const monday = (offset: number) =>
        date(offset - ((new Date(date(offset)).getUTCDay() + 6) % 7));
      const scored = (
        attempts: number,
        answers: number,
        correct: number,
        total: number,
        reasks: number,
        reasksCorrect: number,
      ) => ({
        attempts,
        answers,
        correct,
        total,
        accuracyRate: total ? correct / total : null,
        reasks,
        reasksCorrect,
      });
      const returned = (eligible: number, returned: number) => ({
        eligible,
        returned,
        returnRate: eligible ? returned / eligible : null,
      });
      for (const excludeOwners of [true, false]) {
        const recent = excludeOwners ? scored(1, 3, 0, 2, 1, 0) : scored(2, 6, 1, 4, 2, 1);
        const old = scored(1, 2, 2, 2, 0, 0);
        const week = { start: monday(-1), ...recent };
        expect(await call("get_learning_outcomes", { days: 70, excludeOwners })).toEqual({
          ownersExcluded: excludeOwners,
          days: 70,
          quiz: {
            overall: excludeOwners ? recent : scored(3, 8, 3, 6, 2, 1),
            byWeek: excludeOwners ? [week] : [{ start: monday(-35), ...old }, week],
          },
          exercises: {
            attempts: excludeOwners ? 2 : 4,
            byAssessment: {
              "got-it": 1,
              partly: excludeOwners ? 0 : 1,
              "not-yet": 1,
              unassessed: excludeOwners ? 0 : 1,
            },
          },
          mastery: {
            learners: excludeOwners ? 2 : 3,
            byLevel: { 0: 1, 1: 0, 2: 1, 3: 0, 4: excludeOwners ? 0 : 1 },
          },
          reviews: {
            items: excludeOwners ? 2 : 3,
            due: 2,
            overdue: 1,
            done: { strong: excludeOwners ? 0 : 1, partial: 1, weak: 0 },
          },
          return: {
            day1: excludeOwners ? returned(3, 2) : returned(4, 2),
            within7Days: excludeOwners ? returned(1, 0) : returned(2, 1),
            within30Days: excludeOwners ? returned(1, 1) : returned(2, 2),
          },
        });
      }
      expect(await call("get_learning_outcomes", { days: 1 })).toMatchObject({
        ownersExcluded: true,
        quiz: { overall: scored(0, 0, 0, 0, 0, 0), byWeek: [] },
        mastery: { learners: 2 },
        reviews: { items: 2, done: { strong: 0, partial: 0, weak: 0 } },
        return: { day1: returned(0, 0), within7Days: returned(0, 0), within30Days: returned(0, 0) },
      });
    });

    test("study returns signup-ordered anonymous learners and redacts private titles at both levels", async () => {
      const midnight = (offset: number) => date(offset) + "T00:00:00.000Z";
      const result = await call("get_learner_study");
      const absent = {
        lessonsRead: 0,
        quizAttempts: 0,
        correct: 0,
        total: 0,
        exerciseAttempts: 0,
        lastActivityAt: null,
        topics: [],
      };
      const activeTopic = (
        title: string | null,
        lessonsRead: number,
        quizAttempts: number,
        offset: number,
      ) => ({ title, lessonsRead, quizAttempts, lastActivityAt: midnight(offset) });
      const publicTitle = "public Topic title";
      const common = {
        relation: "enrolled",
        left: false,
        revoked: false,
        topicCount: 1,
        lessonCount: 1,
      };
      const joined = { ...common, visibility: "public", title: "public Track title" };
      expect(result).toMatchObject({
        days: 30,
        ownersExcluded: true,
        learners: { withActivity: 2, enrolledWithoutActivity: 1 },
      });
      expect(result.tracks).toEqual([
        {
          ...joined,
          learner: 2,
          ...absent,
          lessonsRead: 1,
          lastActivityAt: midnight(0),
          topics: [activeTopic(publicTitle, 1, 0, 0)],
        },
        {
          ...common,
          learner: 1,
          visibility: "invite",
          title: "invite Track title",
          topicCount: 2,
          ...absent,
          exerciseAttempts: 2,
          lastActivityAt: midnight(-1),
          topics: [activeTopic(publicTitle, 0, 0, -1)],
        },
        {
          ...common,
          learner: 2,
          visibility: "private",
          title: null,
          ...absent,
          quizAttempts: 1,
          total: 2,
          lastActivityAt: midnight(-1),
          topics: [activeTopic(null, 0, 1, -1)],
        },
        { ...joined, learner: 1, ...absent },
        {
          ...common,
          learner: 1,
          relation: "authored",
          visibility: "private",
          title: null,
          lessonCount: 0,
          ...absent,
        },
        { ...joined, learner: 3, left: true, ...absent },
      ]);
      const all = await call("get_learner_study", { excludeOwners: false });
      expect(all).toMatchObject({
        ownersExcluded: false,
        learners: { withActivity: 3, enrolledWithoutActivity: 1 },
      });
      expect(all.tracks).toHaveLength(10);
      expect(all.tracks).toContainEqual({
        ...common,
        learner: 1,
        revoked: true,
        visibility: "private",
        title: null,
        lessonCount: 0,
        ...absent,
      });
      expect(all.tracks).toContainEqual(
        expect.objectContaining({
          learner: 1,
          relation: "authored",
          visibility: "public",
          quizAttempts: 1,
          correct: 1,
          total: 2,
          exerciseAttempts: 2,
        }),
      );
      const limited = await call("get_learner_study", { days: 1, limit: 1 });
      expect(limited.learners).toEqual({ withActivity: 1, enrolledWithoutActivity: 2 });
      expect(limited.tracks).toEqual([{ ...result.tracks[0], learner: 1 }]);
      const json = JSON.stringify(all);
      const { rows } = await db.$client.query("select id,handle,email,name from users");
      for (const row of rows)
        for (const identifier of Object.values(row)) expect(json).not.toContain(identifier);
      expect(json).not.toMatch(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i);
      expect(json).not.toMatch(/Hidden (Topic|Track)|private (Topic|Track) title/);
    });
    describe("Track Exercise attribution", () => {
      const pupil = crypto.randomUUID();
      const noRunner = async () => {
        throw new Error("An explanation does not run code");
      };

      async function fixture() {
        const author = forUser(db, otherOwner);
        const learner = forUser(db, pupil);
        const track = await author.createTrack({ title: "Main programme" });
        const shared = await author.createTrack({ title: "Private programme" });
        const topics = await Promise.all(
          ["First", "Second", "Optional"].map((title) =>
            author.upsertTopic({ slug: title.toLowerCase(), title }),
          ),
        );
        const [first, second, optional] = topics;
        await author.attachTopics(
          track.id,
          topics.map((topic) => topic.slug),
        );
        await author.attachTopics(shared.id, [first!.slug]);
        await db.$client.query("update tracks set visibility='public' where id=$1", [track.id]);
        await db.$client.query("insert into enrollments(user_id,track_id) values ($1,$2),($1,$3)", [
          pupil,
          track.id,
          shared.id,
        ]);
        async function lesson(topicId: string, title: string) {
          return (await author.createLesson({ topicId, title }))!.id;
        }
        const one = await lesson(first!.id, "Reading one");
        const two = await lesson(first!.id, "Reading two");
        const three = await lesson(second!.id, "Reading three");
        const extra = await lesson(optional!.id, "Extra reading");
        for (const id of [one, two, three]) await learner.markLessonRead(id);
        // Keep prerequisites unlocked without making the learner active in the reporting window.
        await db.$client.query(
          "update lesson_progress set read_at=current_date-40 where user_id=$1",
          [pupil],
        );
        return { author, learner, track, one, two, three, extra };
      }

      beforeEach(async () => {
        await db.$client.query(
          "insert into users(id,handle,login) values ($1,'study-author','study-author'),($2,'study-pupil','study-pupil')",
          [otherOwner, pupil],
        );
      });
      afterEach(async () => {
        // Remove the fixture as a unit so the other reports retain their exact platform totals.
        await db.$client.query("delete from users where id=$1", [pupil]);
        await db.$client.query("delete from track_exercises where user_id=$1", [otherOwner]);
        await db.$client.query("delete from users where id=$1", [otherOwner]);
      });

      async function reports(excludeOwners = true) {
        const study = await call("get_learner_study", { excludeOwners, days: 7, limit: 100 });
        const { topTopics } = await call("get_content_health", { excludeOwners });
        const main = (relation: string) =>
          study.tracks.find(
            (row: { title: string | null; relation: string }) =>
              row.title === "Main programme" && row.relation === relation,
          );
        const enrolled = main("enrolled");
        const shared = study.tracks.find(
          (row: { learner: number; title: string | null }) =>
            row.learner === enrolled.learner && row.title === null,
        );
        const top = (title: string) =>
          topTopics.find((topic: { title: string | null }) => topic.title === title);
        expect(JSON.stringify([study, topTopics])).not.toMatch(
          /Private programme|study-pupil|study-author|private submission|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i,
        );
        return { learners: study.learners, enrolled, shared, authored: main("authored"), top };
      }

      test("native submissions count once per Track, once per prerequisite Topic and only in the study window", async () => {
        const { author, learner, track, one, two, three, extra } = await fixture();
        const exercise = (await author.createTrackExercise(track.id, {
          body: {
            type: "exercise",
            introduction: explanation.introduction,
            statement: explanation.statement,
            difficulty: "easy",
            capstone: false,
            steps: ["begin", "end"].map((id) => ({
              id,
              kind: "explain",
              instructions: "Explain the " + id + ".",
              rubric: ["Names the event."],
              files: [],
              checks: [],
              hints: [],
              explanation: "Send then receive.",
            })),
          },
          unlockedBy: [one, two, three],
          relatedLessons: [extra],
        }))!;
        const before = await reports();
        expect(before.enrolled).toMatchObject({ exerciseAttempts: 0, topics: [] });
        const submit = (actor: typeof learner, stepId = "begin") =>
          actor.checkTrackExercise(exercise.id, { stepId, answer: "private submission" }, noRunner);
        const first = (await submit(learner))!;
        const after = await reports();
        expect(after.enrolled).toMatchObject({
          lessonsRead: 0,
          exerciseAttempts: 1,
          lastActivityAt: first.createdAt.toISOString(),
        });
        expect(after.enrolled.topics.map((topic: { title: string }) => topic.title).sort()).toEqual(
          ["First", "Second"],
        );
        expect(after.shared).toEqual(before.shared);
        expect(after.learners).toEqual({
          withActivity: before.learners.withActivity + 1,
          enrolledWithoutActivity: before.learners.enrolledWithoutActivity - 1,
        });
        for (const title of ["First", "Second"]) {
          expect(after.top(title)).toMatchObject({ learners: 1, attempts: 1 });
        }
        expect(after.top("Optional")).toBeUndefined();

        await submit(learner);
        await submit(learner, "end");
        expect((await reports()).enrolled.exerciseAttempts).toBe(3);
        // Age out the original submission; its retry and the next Step stay in the window.
        await db.$client.query(
          "update exercise_attempts set created_at=current_date-40 where id=$1",
          [first.id],
        );
        for (const id of [one, two, three]) await author.markLessonRead(id);
        await submit(author);
        const filtered = await reports();
        expect(filtered.authored).toBeUndefined();
        expect(filtered.enrolled.exerciseAttempts).toBe(2);
        const included = await reports(false);
        expect(included.authored.exerciseAttempts).toBe(1);
        for (const title of ["First", "Second"]) {
          expect(filtered.top(title)).toMatchObject({ learners: 1, attempts: 3 });
          expect(included.top(title)).toMatchObject({ learners: 2, attempts: 4 });
        }
      });

      test("a migrated Exercise follows edited prerequisites without moving its legacy history", async () => {
        const { author, learner, track, one, extra } = await fixture();
        const exercise = await sourceExercise(db, author, track.id, one, "old-block");
        await pastAttempt(db, learner, one, "old-block", "private submission");
        await pastAttempt(db, learner, one, "old-block", "private submission", track.id);
        await learner.checkTrackExercise(exercise.id, { answer: "private submission" }, noRunner);
        const before = await reports();
        expect(before.top("First")).toMatchObject({ learners: 1, attempts: 3 });
        expect(before.enrolled.exerciseAttempts).toBe(3);
        // Only the unscoped legacy attempt follows the shared Topic onto the private Track.
        expect(before.shared).toMatchObject({
          exerciseAttempts: 1,
          title: null,
          topics: [{ title: null }],
        });

        expect(before.top("Optional")).toBeUndefined();
        await author.updateTrackExercise(exercise.id, { unlockedBy: [extra] });
        const after = await reports();
        expect(after.top("First")).toMatchObject({ learners: 1, attempts: 2 });
        expect(after.top("Optional")).toEqual({
          title: "Optional",
          learners: 1,
          lessonReads: 0,
          attempts: 1,
        });
        expect(after.enrolled.exerciseAttempts).toBe(3);
        expect(after.enrolled.topics.map((topic: { title: string }) => topic.title).sort()).toEqual(
          ["First", "Optional"],
        );
        expect(after.shared).toEqual(before.shared);
      });
    });
    test("MCP diagnostics preserve both transports and isolate aggregate access", async () => {
      await checkMcpDiagnostics(
        db,
        {
          DATABASE_URL: databaseUrl,
          NUXT_APP_SECRET: secret,
          MAIL_TRANSPORT: "capture",
          NUXT_OAUTH_GITHUB_REDIRECT_URL: issuer + "/auth/github",
          NUXT_PLATFORM_OWNER_IDS: owner.toUpperCase(),
        },
        app.origin,
        { ownerToken, ownerOAuth, regularToken, readerOAuth, regular, reader },
      );
    }, 30_000);

    trafficCollectionTests(
      () => ({ db, origin: app.origin, issuer, secret }),
      () => call("get_traffic"),
    );
  });
}

async function seedContent(db: ReturnType<typeof createDatabase>, owner: string, reader: string) {
  const author = forUser(db, owner);
  const blocks: LessonBlocks = [
    { id: "green", type: "theory", markdown: "Green" },
    {
      id: "yellow",
      type: "quiz",
      questions: [
        { prompt: "One?", options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
        { prompt: "Two?", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 },
      ],
    },
    { id: "red", type: "theory", markdown: "Explain" },
    { id: "stale", type: "theory", markdown: "Edited" },
    { id: "new", type: "theory", markdown: "New" },
  ];
  await db.$client.query(
    `
    insert into tracks(user_id,slug,title,visibility,language,available_languages)
      select $1,v,v||' Track title',v,'en','{en}' from unnest('{public,invite,private}'::text[]) v`,
    [owner],
  );
  await db.$client.query(`
    insert into topics(user_id,slug,title,language) select user_id,slug,slug||' Topic title','en' from tracks;
    insert into track_topics(user_id,track_id,topic_id,position)
      select t.user_id,t.id,p.id,0 from tracks t join topics p on t.slug=p.slug or (t.slug='invite' and p.slug='public');
    insert into enrollments(user_id,track_id,left_at) select u.id,t.id,case when u.handle='waiting' then now() end
      from users u cross join tracks t where (u.handle='member' and t.slug in ('public','invite'))
      or (u.handle='reader' and t.slug in ('public','private')) or (u.handle='waiting' and t.slug='public');
    insert into lessons(user_id,topic_id,title,language,position)
      select user_id,id,title,'en',0 from topics where slug='private'`);
  const topic = (await author.getTopicBySlug("public"))!;
  const lesson = (await author.createLesson({
    topicId: topic.id,
    title: "Shared",
    blocks,
  }))!;
  await db.$client.query(
    `insert into lesson_progress(user_id,lesson_owner_id,lesson_id,created_at,read_at)
    values ($1,$1,$3,current_date-40,current_date-2), ($2,$1,$3,current_date-1,current_date)`,
    [owner, reader, lesson.id],
  );
  await db.$client.query(
    `insert into review_results(user_id,topic_id,verdict,created_at)
    values ($1,$2,'strong',current_date-2)`,
    [owner, topic.id],
  );
  await db.$client.query(
    `insert into quiz_attempts(user_id,lesson_owner_id,lesson_id,block_id,answers,total,correct,source,created_at)
    values ($1,$1,$2,'yellow','[null,1]',2,1,'ui',current_date-1)`,
    [owner, lesson.id],
  );
  await db.$client.query(`
    insert into exercise_attempts(user_id,lesson_owner_id,lesson_id,block_id,answer,created_at)
      select user_id,lesson_owner_id,lesson_id,'red','A',date_trunc('week', now()) - interval '3 weeks' + n * interval '1 day'
      from quiz_attempts cross join generate_series(1,2) n;
    insert into quiz_reasks(user_id,attempt_id,question_index,position,choice,correct,created_at)
      select user_id,id,0,0,0,true,created_at from quiz_attempts;
    insert into grill_sessions(user_id,title,created_at) select id,'Practice',current_date-10 from users where handle='dormant';
    insert into invite_codes(track_id,owner_id,batch_id,label,code_hash,code_tail,redeemed_at,redeemed_by,enrollment_id)
      select t.id,t.user_id,uuidv7(),'Batch',n::text,'tail',
        case when n=1 then now() end,case when n=1 then e.user_id end,case when n=1 then e.id end
      from tracks t join enrollments e on e.track_id=t.id cross join generate_series(1,3) n where t.slug='invite'`);
  const track = (await author.getTrackBySlug("public"))!;
  const previous = (await author.startAuditRun(track.id))!;
  for (const id of ["yellow", "stale"]) {
    await author.recordBlockAudits(previous.id, [
      {
        lessonId: lesson.id,
        blockId: id,
        hash: blockHash(blocks.find((b) => b.id === id)!),
        level: "green",
      },
    ]);
  }
  await author.finishAuditRun(previous.id);
  const run = (await author.startAuditRun(track.id))!;
  for (const level of ["green", "yellow", "red"] as const) {
    const block = blocks.find((b) => b.id === level)!;
    await author.recordBlockAudits(run.id, [
      BlockAudit.parse({
        lessonId: lesson.id,
        blockId: block.id,
        hash: blockHash(block),
        level,
        category: "facts",
        comment: "Check this",
      }),
    ]);
  }
  await db.$client.query(
    `insert into block_audits(owner_id,run_id,lesson_id,block_id,level,block_hash)
    values ($1,$2,$3,'stale','green',$4)`,
    [owner, run.id, lesson.id, blockHash({ id: "stale", type: "theory", markdown: "Before" })],
  );
}

async function seedStudy(db: ReturnType<typeof createDatabase>) {
  await db.$client.query(`
    update users set email=handle||'@example.test', name='Name of '||handle;
    insert into tracks(user_id,slug,title,language,available_languages)
      select id,'personal','Hidden Track','en','{en}' from users where handle='member';
    insert into topics(user_id,slug,title,language)
      select id,'personal','Hidden Topic','en' from users where handle in ('member','reader');
    insert into track_topics(user_id,track_id,topic_id,position)
      select t.user_id,t.id,p.id,0 from tracks t join topics p using(user_id,slug) where t.slug='personal';
    insert into enrollments(user_id,track_id,revoked_at)
      select u.id,t.id,now() from users u cross join tracks t where u.handle='operator' and t.slug='personal';
    insert into quiz_attempts(user_id,lesson_owner_id,lesson_id,block_id,answers,total,correct,source,created_at)
      select u.id,l.user_id,l.id,'quiz','[0,null]',2,0,'ui',current_date-1
      from users u cross join lessons l join topics p on p.id=l.topic_id where u.handle='reader' and p.slug='private';
    insert into quiz_reasks(user_id,attempt_id,question_index,position,choice,correct,created_at)
      select q.user_id,q.id,1,0,null,false,q.created_at from quiz_attempts q join users u on u.id=q.user_id where u.handle='reader';
    insert into quiz_attempts(user_id,lesson_owner_id,lesson_id,block_id,answers,total,correct,source,created_at)
      select user_id,lesson_owner_id,lesson_id,block_id,'[0,1]',2,2,'ui',current_date-35 from quiz_attempts where user_id=lesson_owner_id;
    insert into exercise_attempts(user_id,lesson_owner_id,lesson_id,track_owner_id,track_id,block_id,answer,assessment,created_at)
      select u.id,t.user_id,l.id,t.user_id,t.id,'red','A',a,current_date-1 from users u cross join tracks t
      join track_topics tt on tt.track_id=t.id join lessons l on l.topic_id=tt.topic_id
      cross join unnest('{got-it,not-yet}'::text[]) a where u.handle='member' and t.slug='invite';
    update exercise_attempts set assessment='partly' where id=(select id from exercise_attempts where user_id=lesson_owner_id order by created_at limit 1);
    insert into topic_mastery(user_id,topic_id,level,created_at)
      select p.user_id,p.id,case u.handle when 'reader' then 2 when 'member' then 0 else 4 end,u.created_at
      from topics p join users u on u.id=p.user_id where p.slug in ('personal','invite');
    insert into review_items(user_id,topic_id,box,due_at)
      select p.user_id,p.id,0,now() + case u.handle when 'reader' then interval '-25 hours'
        when 'member' then interval '-1 hour' else interval '3 days' end
      from topics p join users u on u.id=p.user_id where p.slug in ('personal','invite')
      on conflict (user_id,topic_id) do update set due_at=excluded.due_at;
    insert into review_results(user_id,topic_id,verdict,created_at)
      select p.user_id,p.id,'partial',current_date-1 from topics p join users u on u.id=p.user_id
      where u.handle='member' and p.slug='personal';
    insert into grill_sessions(user_id,title,created_at) select id,'Week-one return',current_date-53 from users where handle='operator';
  `);
}
