import { blockHash, type LessonBlocks } from "@startodel/core";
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
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vite-plus/test";
import { trafficCollectionTests } from "./traffic-http";
import { startBuiltServer } from "./built-server";

export function platformOwnerHttpTests() {
  describe("Platform Owner reporting through MCP", () => {
    const owner = crypto.randomUUID();
    const regular = crypto.randomUUID();
    const schema = "platform_" + owner.replaceAll("-", "");
    const reader = crypto.randomUUID();
    const issuer = "https://startodel.example";
    const secret = crypto.randomUUID();
    const date = (offset: number) =>
      new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
    let db: ReturnType<typeof createDatabase>;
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
      db = createDatabase(url.href);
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
          ($3,'reader','reader',current_date-1), (uuidv7(),'dormant','dormant',current_date-35),
          (uuidv7(),'waiting','waiting',now()), (uuidv7(),'offline','offline',now())`,
        [owner, regular, reader],
      );
      await db.$client.query(`
        insert into profiles(user_id,onboarded_at)
        select id,created_at from users where handle <> 'waiting'`);
      await db.$client.query(`
        insert into signup_sources(user_id,path,utm_source,referrer_host)
          select id,'/start',case when handle='member' then 'letter' end,
            case when handle='reader' then 'news.example' end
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
      app = await startBuiltServer({
        DATABASE_URL: url.href,
        NUXT_APP_SECRET: secret,
        MAIL_TRANSPORT: "capture",
        NUXT_OAUTH_GITHUB_REDIRECT_URL: issuer + "/auth/github",
        NUXT_PLATFORM_OWNER_IDS: crypto.randomUUID() + ", " + owner.toUpperCase(),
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
          (current_date-1,'a','/start','desktop',null,null),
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

    test("the overview counts distinct people, current content and recorded learning", async () => {
      expect(await call("get_platform_overview")).toEqual({
        totalUsers: 6,
        activeUsers7d: 3,
        activeUsers30d: 4,
        connectedUsers: 3,
        tracksByVisibility: { private: 1, invite: 1, public: 1 },
        topics: 3,
        lessons: 2,
        blocks: 5,
        quizAnswers: 3,
        reviewsDone: 1,
        grills: 1,
        enrollments: 5,
        traffic: {
          visits7d: 5,
          visitors7d: 4,
          visits30d: 6,
          visitors30d: 5,
          collectedSince: date(-40) + "T00:00:00.000Z",
        },
      });
    });

    test("the signup funnel restricts the cohort and requires every preceding milestone", async () => {
      const steps = [
        "signedUp",
        "onboardingFinished",
        "agentConnected",
        "firstTrack",
        "firstLessonRead",
        "firstReviewDone",
      ];
      const assertFunnel = async (args: object, counts: number[]) => {
        expect(await call("get_signup_funnel", args)).toEqual({
          steps: steps.map((step, i) => ({
            step,
            users: counts[i],
            conversionFromPrevious: i && counts[i - 1] ? counts[i]! / counts[i - 1]! : null,
          })),
          overallConversion: counts[0] ? counts[5]! / counts[0] : null,
        });
      };
      await assertFunnel({}, [6, 5, 4, 3, 2, 1]);
      await assertFunnel({ days: 3 }, [4, 3, 2, 2, 1, 0]);
      await assertFunnel({ since: date(-1) }, [3, 2, 1, 1, 1, 0]);
      await assertFunnel({ since: date(1) }, [0, 0, 0, 0, 0, 0]);
    });

    test("growth fills empty UTC days and counts each active learner once per calendar week", async () => {
      const expected = [
        { start: date(-3), signups: 0, activations: 0, activeUsers: 0 },
        { start: date(-2), signups: 1, activations: 0, activeUsers: 1 },
        { start: date(-1), signups: 1, activations: 1, activeUsers: 1 },
        { start: date(0), signups: 2, activations: 0, activeUsers: 3 },
      ];
      expect((await call("get_growth", { days: 4, interval: "day" })).series).toEqual(expected);
      const weekday = (new Date(date(0)).getUTCDay() + 6) % 7;
      const start = date(-weekday);
      const { series } = await call("get_growth", { days: 28, interval: "week" });
      // Two Exercise Attempts by one User on different days of the same complete week.
      expect(series).toContainEqual({
        start: date(-weekday - 21),
        signups: 0,
        activations: 0,
        activeUsers: 1,
      });
      expect((await call("get_growth", { days: 1, interval: "week" })).series).toEqual([
        { start, signups: 2, activations: 0, activeUsers: 3 },
      ]);
    });

    test("traffic counts daily-unique visitors and clips breakdowns and buckets to the period", async () => {
      const report = await call("get_traffic", { days: 3, limit: 1 });
      expect(report).toEqual({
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
        ["visitors", "signedUp", "agentConnected", "firstTrack", "firstLessonRead"].map(
          (step, i) => ({
            step,
            count: counts[i],
            conversionFromPrevious: i && counts[i - 1] ? counts[i]! / counts[i - 1]! : null,
          }),
        );
      expect(await call("get_acquisition_funnel", { days: 3 })).toEqual({
        collectedSince: date(-40) + "T00:00:00.000Z",
        steps: steps([4, 4, 2, 2, 1]),
        bySource: [
          { source: "direct", steps: steps([1, 1, 0, 0, 0]) },
          { source: "referrer:news.example", steps: steps([1, 1, 1, 1, 1]) },
          { source: "unattributed", steps: steps([0, 1, 0, 0, 0]) },
          { source: "utm:letter", steps: steps([2, 1, 1, 1, 0]) },
        ],
      });
      expect((await call("get_acquisition_funnel", { since: date(0) })).steps).toEqual(
        steps([1, 2, 0, 0, 0]),
      );
      expect((await call("get_acquisition_funnel", { since: date(1) })).steps).toEqual(
        steps([0, 0, 0, 0, 0]),
      );
    });

    test("content health counts each current Block and withholds private titles", async () => {
      expect(await call("get_content_health")).toEqual({
        tracksByVisibility: { private: 1, invite: 1, public: 1 },
        audits: { green: 1, yellow: 1, red: 1, unchecked: 2 },
        auditRuns: 2,
        inviteCodes: { issued: 3, redeemed: 1 },
        topTopics: [
          { title: "public Topic title", learners: 2 },
          { title: "invite Topic title", learners: 1 },
          { title: null, learners: 1 },
        ],
      });
    });
    trafficCollectionTests(
      () => ({ db, origin: app.origin, secret }),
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
        { prompt: "One?", options: ["A", "B"], correctIndex: 0 },
        { prompt: "Two?", options: ["A", "B"], correctIndex: 1 },
      ],
    },
    { id: "red", type: "exercise", prompt: "Explain", solution: "Because" },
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
  const lesson = (await author.createLesson({ topicId: topic.id, title: "Shared", blocks }))!;
  await db.$client.query(
    `insert into lesson_progress(user_id,lesson_owner_id,lesson_id,created_at,read_at)
    values ($1,$1,$3,current_date-40,current_date-2), ($2,$1,$3,current_date-1,now())`,
    [owner, reader, lesson.id],
  );
  await db.$client.query(
    `insert into review_results(user_id,topic_id,verdict,created_at)
    values ($1,$2,'strong',current_date-2)`,
    [owner, topic.id],
  );
  await db.$client.query(
    `insert into quiz_attempts(user_id,lesson_owner_id,lesson_id,block_id,answers,total,correct,source,created_at)
    values ($1,$1,$2,'yellow','[null,1]',2,1,'ui',current_date-2)`,
    [owner, lesson.id],
  );
  await db.$client.query(`
    insert into exercise_attempts(user_id,lesson_owner_id,lesson_id,block_id,answer,created_at)
      select user_id,lesson_owner_id,lesson_id,'red','A',date_trunc('week', now()) - interval '3 weeks' + n * interval '1 day'
      from quiz_attempts cross join generate_series(1,2) n;
    insert into quiz_reasks(user_id,attempt_id,question_index,position,choice,correct)
      select user_id,id,0,0,0,true from quiz_attempts;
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
      {
        lessonId: lesson.id,
        blockId: block.id,
        hash: blockHash(block),
        level,
        category: "facts",
        comment: "Check this",
      },
    ]);
  }
  await db.$client.query(
    `insert into block_audits(owner_id,run_id,lesson_id,block_id,level,block_hash)
    values ($1,$2,$3,'stale','green',$4)`,
    [owner, run.id, lesson.id, blockHash({ id: "stale", type: "theory", markdown: "Before" })],
  );
}
