import { type createDatabase, issueEmailChallenge } from "@startodel/db";
import { beforeEach, describe, expect, test } from "vite-plus/test";

export function trafficCollectionTests(
  fixture: () => {
    db: ReturnType<typeof createDatabase>;
    origin: string;
    issuer: string;
    secret: string;
  },
  report: () => Promise<{ collectedSince: string | null; visits: number }>,
) {
  describe("Page Visits and Signup Sources", () => {
    beforeEach(async () => {
      await fixture().db.$client.query("truncate page_visits, traffic_state");
    });
    test("a rendered document stores only the landing fields and sets no cookie", async () => {
      const { db, origin } = fixture();
      const response = await fetch(
        origin +
          "/privacy?private=drop&utm_source=%20letter%20&utm_medium=email&utm_campaign=" +
          "a".repeat(150),
        {
          headers: {
            accept: "text/html",
            "user-agent": "Mozilla/5.0 (iPhone; Mobile)",
            "x-forwarded-for": "192.0.2.17",
            referer: "https://news.example/read?private=drop",
          },
        },
      );
      expect(response.status).toBe(200);
      expect(response.headers.getSetCookie()).toEqual([]);
      expect((await db.$client.query("select * from page_visits")).rows).toEqual([
        {
          id: expect.any(String),
          created_at: expect.any(Date),
          path: "/privacy",
          referrer_host: "news.example",
          utm_source: "letter",
          utm_medium: "email",
          utm_campaign: "a".repeat(128),
          device: "mobile",
          visitor_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
        },
      ]);
    });

    test("the public origin’s www referrer retains its host and reports as direct", async () => {
      const { db, origin, issuer } = fixture();
      const referrer = new URL(issuer);
      referrer.hostname = "www." + referrer.hostname;
      const headers = { accept: "text/html", "user-agent": "Mozilla/5.0", referer: referrer.href };
      await fetch(origin + "/rules", { headers });
      await fetch(origin + "/terms?utm_source=letter", { headers });
      expect(
        (await db.$client.query("select distinct referrer_host from page_visits")).rows,
      ).toEqual([{ referrer_host: referrer.host }]);
      expect(await report()).toMatchObject({
        visits: 2,
        bySource: [
          { source: "direct", visits: 1, visitors: 1 },
          { source: "utm:letter", visits: 1, visitors: 1 },
        ],
      });
    });

    test("email signup copies the earliest same-day landing only at account creation", async () => {
      const { db, origin, secret } = fixture();
      const ua = "Mozilla/5.0 (Signup test)";
      const headers = { accept: "text/html", "user-agent": ua, "x-forwarded-for": "192.0.2.19" };
      async function signup(email: string, address: string) {
        const challenge = (await issueEmailChallenge(db, secret, email, null))!;
        const res = await fetch(origin + "/api/auth/email/verify", {
          method: "POST",
          headers: { ...headers, "x-forwarded-for": address, "content-type": "application/json" },
          body: JSON.stringify({ id: challenge.id, code: challenge.code }),
        });
        expect(res.status).toBe(200);
      }
      const email = "traffic@example.test";
      const other = "unattributed@example.test";
      try {
        await fetch(origin + "/rules?utm_source=first&utm_medium=post&utm_campaign=winter", {
          headers: { ...headers, referer: "https://news.example/secret" },
        });
        await fetch(origin + "/terms?utm_source=second", { headers });
        // A prior-day row must stay out even if a fixture reuses the same hash.
        await db.$client
          .query(`insert into page_visits(created_at,visitor_hash,path,device,utm_source)
          select current_date-1,visitor_hash,'/prior',device,'prior' from page_visits where path='/rules'`);
        await signup(email, "192.0.2.19");
        await signup(other, "192.0.2.20");
        // An existing User signing in from the first browser cannot acquire its source.
        await signup(other, "192.0.2.19");
        expect(
          (
            await db.$client.query(
              `select u.email, s.path,s.referrer_host,s.utm_source,s.utm_medium,s.utm_campaign
          from users u left join signup_sources s on s.user_id=u.id where email=any($1) order by email`,
              [[email, other]],
            )
          ).rows,
        ).toEqual([
          {
            email,
            path: "/rules",
            referrer_host: "news.example",
            utm_source: "first",
            utm_medium: "post",
            utm_campaign: "winter",
          },
          {
            email: other,
            path: null,
            referrer_host: null,
            utm_source: null,
            utm_medium: null,
            utm_campaign: null,
          },
        ]);
      } finally {
        await db.$client.query("delete from users where email=any($1)", [[email, other]]);
      }
    });

    test("API, assets, bots, previews, prefetches, HEAD and unsuccessful responses contribute zero visits", async () => {
      const { origin } = fixture();
      const request = (path: string, headers: Record<string, string> = {}, method = "GET") =>
        fetch(origin + path, {
          method,
          redirect: "manual",
          headers: { accept: "text/html", "user-agent": "Mozilla/5.0", ...headers },
        });
      const responses = await Promise.all([
        request("/api/health"),
        request("/brand/favicon.svg"),
        request("/.well-known/oauth-authorization-server"),
        request("/mcp"),
        request("/oauth/register"),
        request("/auth/google"),
        request("/privacy", {}, "HEAD"),
        request("/privacy", { accept: "application/json" }),
        request("/privacy", { accept: "text/html;q=0, application/json" }),
        request("/privacy", { "user-agent": "" }),
        request("/privacy", { "user-agent": "Googlebot/2.1" }),
        request("/privacy", { "user-agent": "facebookexternalhit/1.1" }),
        request("/privacy", { "user-agent": "HeadlessChrome" }),
        request("/privacy", { "sec-purpose": "prefetch;prerender" }),
        request("/privacy", { purpose: "prefetch" }),
        request("/en/privacy"),
        request("/t/absent"),
      ]);
      expect(responses[0]!.status).toBe(200);
      expect(responses.at(-2)!.status).toBe(301);
      expect(responses.at(-1)!.status).toBe(404);
      expect(await report()).toMatchObject({ visits: 0, collectedSince: null });
    });

    test("concurrent visits share a daily salt and rotation expires old visits and preserves collection start", async () => {
      const { db, origin } = fixture();
      const visit = () =>
        fetch(origin + "/rules", {
          headers: {
            accept: "text/html",
            "user-agent": "Mozilla/5.0 (Android; Tablet)",
            referer: origin + "/other?private=drop",
          },
        });
      await Promise.all([visit(), visit()]);
      const hashes = async () =>
        (
          await db.$client.query(
            "select visitor_hash,device,referrer_host from page_visits order by created_at,id",
          )
        ).rows;
      const first = await hashes();
      expect(first).toHaveLength(2);
      expect(first[0]).toEqual({
        visitor_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
        device: "tablet",
        referrer_host: null,
      });
      expect(first[1]).toEqual(first[0]);
      const firstVisit = (
        await db.$client.query("select min(created_at) as first from page_visits")
      ).rows[0].first;
      expect((await report()).collectedSince).toBe(firstVisit.toISOString());
      const [{ salt, collected_since: start }] = (
        await db.$client.query("select * from traffic_state")
      ).rows;
      // Advance the persisted fixture across UTC midnight without changing any process clock.
      await db.$client.query(`update traffic_state set salt_day=current_date-1;
        update page_visits set created_at=current_date-1;
        insert into page_visits(created_at,path,device,visitor_hash) values (current_date-interval '14 months','/expired','desktop','expired')`);
      await Promise.all([visit(), visit()]);
      const rows = await hashes();
      expect(rows).toHaveLength(4);
      expect(rows[2].visitor_hash).not.toEqual(first[0].visitor_hash);
      expect(rows[2]).toEqual(rows[3]);
      const state = await db.$client.query("select salt,collected_since from traffic_state");
      expect(state.rows).toHaveLength(1);
      expect(state.rows[0].salt).not.toBe(salt);
      expect(state.rows[0].collected_since).toEqual(start);
      expect(await report()).toMatchObject({
        visits: 4,
        visitors: 2,
        collectedSince: start.toISOString(),
      });
    });
  });
}
