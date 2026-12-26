import { createHash, randomBytes } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { OAuthClientInformationFullSchema, OAuthTokensSchema } from "@modelcontextprotocol/core";
import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";
import { signAccess, verifyAccess } from "../server/lib/oauth-jwt";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { cookie } from "./cookies";
import { startBuiltServer } from "./built-server";

type Fields = Record<string, string>;
const callback = "https://client.example/return";
const get = (server: string, path: string, session: string) =>
  fetch(server + path, { headers: { cookie: session }, redirect: "manual" });
const post = (server: string, path: string, body: Fields, headers: Fields = {}) =>
  fetch(server + path, {
    method: "POST",
    body: new URLSearchParams(body),
    redirect: "manual",
    headers,
  });
const location = (r: Response) => new URL(r.headers.get("location")!, r.url);
const invalid = async (r: Response) => {
  expect(r.status).toBe(400);
  expect(await r.json()).toMatchObject({ error: "invalid_scope" });
};
async function connect(
  server: string,
  access: string,
  revision: "2025-11-25" | "2026-07-28",
  check: (client: Client) => Promise<void>,
) {
  const client = new Client(
    { name: "ChatGPT", version: "1" },
    {
      supportedProtocolVersions: [revision],
      versionNegotiation: { mode: revision === "2025-11-25" ? "legacy" : { pin: revision } },
    },
  );
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/mcp", server), {
        requestInit: { headers: { authorization: "Bearer " + access } },
      }),
    );
    expect(client.getNegotiatedProtocolVersion()).toBe(revision);
    await check(client);
  } finally {
    await client.close();
  }
}

// Use the same Owner across three separate OAuth Connections. Only
// learning guidance may repair an eligible missing ReviewItem.
async function checkGuidance(
  db: Database,
  userId: string,
  server: string,
  author: string,
  learner: string,
  boards: string,
) {
  const reviews = async () =>
    (await db.$client.query("select id from review_items where user_id=$1", [userId])).rows;
  let trackId: string, lessonId: string;
  await connect(server, author, "2026-07-28", async (sdk) => {
    const create = async (name: string, args: Record<string, unknown>) => {
      const result = await sdk.callTool({ name, arguments: args });
      expect(result.isError).toBeFalsy();
      return result.structuredContent as { id: string };
    };
    trackId = (await create("create_track", { title: "Practice" })).id;
    await create("upsert_topics", { topics: [{ slug: "loops", title: "Loops" }] });
    await create("attach_topics_to_track", { trackId, slugs: ["loops"] });
    lessonId = (
      await create("create_lesson", {
        topic: "loops",
        title: "Turns",
        blocks: [
          {
            id: "q",
            type: "quiz",
            questions: [
              { prompt: "Next?", options: [{ text: "A" }, { text: "B" }], correctIndex: 1 },
            ],
          },
        ],
      })
    ).id;
  });
  await connect(server, learner, "2025-11-25", async (sdk) => {
    expect(
      (await sdk.callTool({ name: "mark_lesson_read", arguments: { lessonId } })).isError,
    ).toBeFalsy();
  });
  expect(await reviews()).toHaveLength(1);
  await db.$client.query("delete from review_items where user_id=$1", [userId]);
  for (const access of [author, boards]) {
    await connect(server, access, "2026-07-28", async (sdk) => {
      expect(
        (await sdk.callTool({ name: "get_guide", arguments: { mode: "learn", track: trackId } }))
          .isError,
      ).toBe(true);
      expect((await sdk.callTool({ name: "get_guide", arguments: {} })).isError).toBeFalsy();
      expect(await reviews()).toHaveLength(0);
    });
  }
  await connect(server, learner, "2026-07-28", async (sdk) => {
    expect(
      (await sdk.callTool({ name: "get_guide", arguments: { mode: "learn", track: trackId } }))
        .isError,
    ).toBeFalsy();
    expect(await reviews()).toHaveLength(1);
  });
}

export function scopedOAuthHttpTests(
  env: () => { origin: string; publicOrigin: string; db: Database; sessionSecret: string },
  signIn: (login: string) => Promise<string>,
) {
  test("scoped OAuth enforces consent, rotation and live roles on every MCP transport even with issuance off", async () => {
    const { origin: off, publicOrigin, db, sessionSecret } = env();
    const session = await signIn("scoped-owner"),
      peer = await signIn("scoped-peer");
    const { user } = await (await get(off, "/api/me", session)).json();
    const resource = publicOrigin + "/mcp";
    const enabled = await startBuiltServer({
      DATABASE_URL: process.env.DATABASE_URL_TEST,
      NUXT_APP_SECRET: sessionSecret,
      NUXT_OAUTH_GITHUB_REDIRECT_URL: publicOrigin + "/auth/github",
      NUXT_MCP_SCOPED_GRANTS: "enabled",
      NUXT_PLATFORM_OWNER_IDS: user.id.toUpperCase(),
      NUXT_MCP_DIAGNOSTICS: "off",
    });
    const on = enabled.origin;
    const clients: string[] = [];
    const register = async (server: string, scope: string, method = "none") => {
      const result = await fetch(server + "/oauth/register", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "192.0.2.44" },
        body: JSON.stringify({
          client_name: "ChatGPT",
          redirect_uris: [callback],
          scope,
          token_endpoint_auth_method: method,
        }),
      });
      if (result.status === 201) clients.push((await result.clone().json()).client_id);
      return result;
    };
    const verifier = randomBytes(32).toString("base64url");
    const authorize = (server: string, client_id: string, options: Fields = {}, actor = session) =>
      get(
        server,
        "/oauth/authorize?" +
          new URLSearchParams({
            client_id,
            resource,
            redirect_uri: callback,
            response_type: "code",
            state: "state",
            code_challenge_method: "S256",
            code_challenge: createHash("sha256").update(verifier).digest("base64url"),
            ...options,
          }),
        actor,
      );
    async function begin(id: string, scope?: string, actor = session) {
      const r = await authorize(on, id, scope === undefined ? {} : { scope }, actor);
      expect(location(r).pathname).toBe("/consent");
      const request = location(r).searchParams.get("request")!;
      const browser = cookie(r, "nuxt-auth-session");
      return {
        request,
        browser,
        path: "/api/oauth-consent/" + request,
        decide: (server = on, body: Fields = { allow: request }, headers: Fields = {}) =>
          post(server, "/oauth/decision", body, {
            origin: publicOrigin,
            cookie: browser,
            ...headers,
          }),
      };
    }
    async function approve(client_id: string, pending: Awaited<ReturnType<typeof begin>>) {
      const r = await pending.decide();
      expect(r.status).toBe(303);
      expect(location(r).searchParams.get("state")).toBe("state");
      return {
        client_id,
        resource,
        grant_type: "authorization_code",
        code: location(r).searchParams.get("code")!,
        code_verifier: verifier,
        redirect_uri: callback,
      };
    }
    const token = (body: Fields, server = on) => post(server, "/oauth/token", body);
    const issue = async (body: Fields, server = on) => {
      const result = await token(body, server);
      expect(result.status).toBe(200);
      return OAuthTokensSchema.parse(await result.json());
    };
    const status = (server: string, access: string) =>
      fetch(server + "/mcp", {
        method: "POST",
        headers: {
          authorization: "Bearer " + access,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      });
    const ready = async (author: boolean, learner: boolean) => {
      expect(await (await get(off, "/api/dashboard", session)).json()).toMatchObject({
        hasConnectedAgent: author,
        hasLearnerAgent: learner,
      });
      expect(await (await get(off, "/api/dashboard/onboarding", session)).json()).toEqual({
        hasTrack: false,
        hasConnectedAgent: author,
      });
    };
    try {
      for (const server of [on, off]) {
        for (const path of [
          "/.well-known/oauth-protected-resource/mcp",
          "/.well-known/oauth-authorization-server",
        ])
          expect((await (await get(server, path, "")).json()).scopes_supported).toEqual(["mcp"]);
        expect((await get(server, "/mcp", "")).headers.get("www-authenticate")).toBe(
          'Bearer resource_metadata="' +
            publicOrigin +
            '/.well-known/oauth-protected-resource/mcp"',
        );
      }
      await invalid(await register(off, "mcp:boards"));
      for (const scope of ["mcp:boards mcp:boards", "mcp mcp:author", "mcp:unsupported"])
        await invalid(await register(on, scope));
      const create = async (scope: string, method = "none") =>
        OAuthClientInformationFullSchema.parse(await (await register(on, scope, method)).json());
      const { client_id: id, scope: assigned } = await create(
        "mcp:boards mcp:learner mcp:platform mcp:author",
      );
      expect(assigned).toBe("mcp:learner mcp:author mcp:boards mcp:platform");
      const legacy = await create(" ");
      expect(legacy.scope).toBe("mcp");
      for (const r of [
        await authorize(off, id),
        await authorize(on, legacy.client_id, { scope: "mcp:author" }),
        ...(await Promise.all(
          ["", "mcp", "mcp:boards mcp:boards", "mcp:other"].map((scope) =>
            authorize(on, id, { scope }),
          ),
        )),
      ]) {
        expect(location(r).searchParams.get("error")).toBe("invalid_scope");
      }
      const expired = await begin(id, "mcp:learner");
      await db.$client.query("update oauth_requests set expires_at=now() where client_id=$1", [id]);
      expect((await get(on, expired.path, expired.browser)).status).toBe(404);
      expect((await expired.decide()).status).toBe(400);
      const defaultScope = await begin(id);
      expect((await (await get(on, defaultScope.path, defaultScope.browser)).json()).scope).toBe(
        assigned,
      );
      expect(
        location(await defaultScope.decide(on, { deny: defaultScope.request })).searchParams.get(
          "error",
        ),
      ).toBe("access_denied");
      expect((await defaultScope.decide()).status).toBe(400);
      const foreign = await begin(id, "mcp:platform", peer);
      expect((await get(on, foreign.path, foreign.browser)).status).toBe(404);
      await invalid(await foreign.decide());
      const pending = await begin(id, "mcp:boards");
      expect((await get(off, pending.path, pending.browser)).status).toBe(404);
      expect((await get(on, pending.path, peer)).status).toBe(404);
      expect((await pending.decide(on, undefined, { cookie: peer })).status).toBe(403);
      expect(
        (await pending.decide(on, undefined, { origin: "https://elsewhere.example" })).status,
      ).toBe(403);
      expect((await pending.decide(on, { allow: pending.request, scope: "mcp" })).status).toBe(400);
      await invalid(await pending.decide(off));
      const preview = await get(on, pending.path, pending.browser);
      expect(preview.headers.get("cache-control")).toContain("no-store");
      expect(preview.headers.get("referrer-policy")).toBe("no-referrer");
      expect(await preview.json()).toMatchObject({ scope: "mcp:boards", host: "client.example" });
      for (const [prefix, copy] of [
        ["", en],
        ["/ru", ru],
      ] as const) {
        const consent = await get(
          on,
          prefix + "/consent?request=" + pending.request,
          pending.browser,
        );
        expect(consent.headers.get("x-frame-options")).toBe("DENY");
        expect(consent.headers.get("cache-control")).toContain("no-store");
        const html = await consent.text();
        expect(html).toContain(copy.oauth.operation.boards);
        expect(html).not.toContain(copy.oauth.operation.author);
        expect(html).not.toContain(copy.oauth.sharedReads);
      }
      for (const path of ["/api/_auth/session", "/privacy"]) {
        const r = await get(on, path, pending.browser);
        expect(r.status).toBe(200);
        expect(await r.text()).not.toContain("mcp:boards");
      }
      const code = await approve(id, pending);
      await ready(false, false);
      await invalid(await token(code, off));
      for (const scope of ["", "mcp", "mcp:author", "mcp:learner mcp:boards"])
        await invalid(await token({ ...code, scope }));
      expect(
        (await token({ ...code, code_verifier: randomBytes(32).toString("base64url") })).status,
      ).toBe(400);
      const boards = await issue({ ...code, scope: "mcp:boards" });
      expect(boards.scope).toBe("mcp:boards");
      await ready(false, false);
      expect(await (await get(off, "/api/connections", peer)).json()).toEqual([]);
      const names = await (await get(off, "/api/connections", session)).json();
      expect(names).toMatchObject([{ scope: "mcp:boards", exchangedAt: expect.any(String) }]);
      expect(await (await get(off, "/ru/settings", session)).text()).toContain(
        ru.oauth.access.boards,
      );
      const access = await verifyAccess(sessionSecret, publicOrigin, boards.access_token);
      expect(access?.scope).toBe("mcp:boards");
      const forged = await signAccess(sessionSecret, publicOrigin, { ...access!, scope: "mcp" });
      expect((await status(off, forged)).status).toBe(401);
      expect((await post(off, "/oauth/revoke", { client_id: id, token: forged })).status).toBe(200);
      expect((await status(off, boards.access_token)).status).toBe(200);
      const refresh = {
        client_id: id,
        resource,
        grant_type: "refresh_token",
        refresh_token: boards.refresh_token!,
      };
      for (const scope of ["mcp", "", "mcp:learner", "mcp:boards mcp:author"])
        await invalid(await token({ ...refresh, scope }, off));
      expect(
        (
          await db.$client.query(
            "select rotated_at from oauth_refresh_tokens where connection_id=$1",
            [access!.grantId],
          )
        ).rows,
      ).toEqual([{ rotated_at: null }]);
      const [rotated, retry] = await Promise.all([
        issue(refresh, off),
        issue({ ...refresh, scope: "mcp:boards" }, off),
      ]);
      expect(rotated.scope).toBe("mcp:boards");
      expect(retry.scope).toBe("mcp:boards");
      expect(rotated.refresh_token).not.toBe(retry.refresh_token);
      const other = await (await get(off, "/api/me", peer)).json();
      const foreignBoard = await forUser(db, other.user.id).boards.create({
        name: "Private",
        requestId: crypto.randomUUID(),
      });
      for (const revision of ["2025-11-25", "2026-07-28"] as const) {
        await connect(off, rotated.access_token, revision, async (sdk) => {
          expect((await sdk.listTools()).tools).toHaveLength(10);
          expect(
            (await sdk.callTool({ name: "get_guide", arguments: { mode: "learn", track: "mine" } }))
              .isError,
          ).toBe(true);
          expect(
            (await sdk.callTool({ name: "get_guide", arguments: { mode: "boards" } })).isError,
          ).toBeFalsy();
          await expect(
            sdk.readResource({ uri: "startodel://guide/references/teaching-plan" }),
          ).rejects.toBeDefined();
          await expect(
            sdk.callTool({ name: "create_track", arguments: { title: "Should be denied" } }),
          ).rejects.toMatchObject({ code: -32602 });
          await expect(sdk.callTool({ name: "get_profile", arguments: {} })).rejects.toMatchObject({
            code: -32602,
          });
          expect(
            (await sdk.callTool({ name: "get_board", arguments: { boardId: foreignBoard.id } }))
              .structuredContent,
          ).toEqual({ error: "Not found" });
          const created = await sdk.callTool({
            name: "create_board",
            arguments: { requestId: crypto.randomUUID(), title: "My board" },
          });
          expect(created.structuredContent).toMatchObject({ revision: 0 });
          const review = async (boardId: string) =>
            (
              await sdk.callTool({
                name: "get_board_review",
                arguments: { boardId, layout: { width: 1920, height: 1080 } },
              })
            ).structuredContent;
          expect(await review(foreignBoard.id)).toEqual({ error: "Not found" });
          expect(
            await review((created.structuredContent as { boardId: string }).boardId),
          ).toMatchObject({
            revision: 0,
            items: [],
            layout: { cardCount: 0, overview: null },
          });
        });
      }
      // Neither denied calls nor the Boards guide can create Learning data.
      expect(
        (
          await db.$client.query("select count(*)::int as count from tracks where user_id=$1", [
            user.id,
          ])
        ).rows,
      ).toEqual([{ count: 0 }]);
      await ready(false, false);
      const learner = await issue(await approve(id, await begin(id, "mcp:learner")));
      await ready(false, true);
      const requested = "mcp:boards mcp:author";
      const authorPending = await begin(id, requested);
      const page = await (
        await get(on, "/consent?request=" + authorPending.request, authorPending.browser)
      ).text();
      expect(page).toContain(en.oauth.sharedReads);
      const unionCode = await approve(id, authorPending);
      await invalid(await token({ ...unionCode, scope: "mcp:boards" }));
      await invalid(await token({ ...unionCode, scope: requested + " mcp:boards" }));
      const union = await issue({ ...unionCode, scope: requested });
      expect(union.scope).toBe("mcp:author mcp:boards");
      await ready(true, true);
      const refreshUnion = { ...refresh, refresh_token: union.refresh_token! };
      await invalid(await token({ ...refreshUnion, scope: "mcp:author" }));
      await invalid(await token({ ...refreshUnion, scope: "mcp:learner " + requested }, off));
      const sameSet = await issue({ ...refreshUnion, scope: requested }, off);
      expect(sameSet.scope).toBe(union.scope);
      expect((await verifyAccess(sessionSecret, publicOrigin, sameSet.access_token))?.scope).toBe(
        union.scope,
      );
      expect(
        (
          await issue(
            { ...refreshUnion, refresh_token: sameSet.refresh_token!, scope: union.scope! },
            off,
          )
        ).scope,
      ).toBe(union.scope);
      const tools = async (server: string, access: string) =>
        (await (await status(server, access)).json()).result.tools.map(
          (t: { name: string }) => t.name,
        );
      expect(await tools(off, learner.access_token)).toHaveLength(34);
      expect(await tools(off, union.access_token)).toHaveLength(74);
      const mixed = await issue(await approve(id, await begin(id, "mcp:boards mcp:platform")));
      const platform = await issue(await approve(id, await begin(id, "mcp:platform")));
      expect(await tools(on, platform.access_token)).toContain("get_platform_overview");
      expect(await tools(on, mixed.access_token)).toHaveLength(18);
      expect(await tools(off, mixed.access_token)).toHaveLength(10);
      expect((await status(off, platform.access_token)).status).toBe(401);
      expect(await tools(on, mixed.access_token)).toHaveLength(18);
      const confidential = await create("mcp:author", "client_secret_post");
      expect(
        location(
          await authorize(on, confidential.client_id, { scope: "mcp:learner" }),
        ).searchParams.get("error"),
      ).toBe("invalid_scope");
      const privateCode = await approve(
        confidential.client_id,
        await begin(confidential.client_id),
      );
      expect((await token(privateCode)).status).toBe(401);
      const auth = {
        client_id: confidential.client_id,
        client_secret: confidential.client_secret!,
      };
      const author = await issue({ ...privateCode, ...auth });
      expect(author.scope).toBe("mcp:author");
      expect(await tools(off, author.access_token)).toHaveLength(66);
      await checkGuidance(
        db,
        user.id,
        off,
        author.access_token,
        learner.access_token,
        rotated.access_token,
      );
      await post(off, "/oauth/revoke", { ...auth, token: author.refresh_token! });
      expect((await status(on, author.access_token)).status).toBe(401);
      await post(off, "/oauth/revoke", { client_id: id, token: rotated.access_token });
      expect((await status(on, retry.access_token)).status).toBe(401);
      expect((await token({ ...refresh, refresh_token: retry.refresh_token! })).status).toBe(400);
    } finally {
      await enabled.close();
      for (const table of ["oauth_connections", "oauth_requests", "oauth_clients"]) {
        const key = table === "oauth_clients" ? "id" : "client_id";
        await db.$client.query("delete from " + table + " where " + key + "=any($1)", [clients]);
      }
    }
  }, 60000);
}
