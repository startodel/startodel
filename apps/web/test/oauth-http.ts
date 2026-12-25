import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { cookie as readCookie, cookieHeader } from "./cookies";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { createHash, randomBytes } from "node:crypto";
import { test, expect } from "vite-plus/test";
import { forUser, type Database } from "@startodel/db";
import {
  OAuthMetadataSchema,
  OAuthTokensSchema,
  OAuthProtectedResourceMetadataSchema,
  OAuthClientInformationFullSchema,
} from "@modelcontextprotocol/core";

export function oauthHttpTests(
  env: () => {
    origin: string;
    publicOrigin: string;
    db: Database;
    mail: Map<string, { subject: string }>;
  },
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
  restart: () => Promise<void>,
) {
  test("registration limits each IP independently", async () => {
    // Invalid metadata exercises the same rate bucket without leaving registered clients.
    const attempt = (ip: string) =>
      fetch(env().origin + "/oauth/register", {
        method: "POST",
        headers: { "x-forwarded-for": ip, "content-type": "application/json" },
        body: "{}",
      });
    for (let i = 0; i < 20; i++) expect((await attempt("192.0.2.21")).status).toBe(400);
    expect((await attempt("192.0.2.21")).status).toBe(429);
    expect((await attempt("192.0.2.22")).status).toBe(400);
  });
  test("discovery, consent, rotation across restart and immediate disconnection over HTTP", async () => {
    const { db, publicOrigin } = env();
    const get = (path: string, options: RequestInit = {}) =>
      fetch(env().origin + path, { redirect: "manual", ...options });
    const post = (
      path: string,
      fields: Record<string, string>,
      headers: Record<string, string> = {},
    ) => get(path, { method: "POST", body: new URLSearchParams(fields), headers });
    const resource = publicOrigin + "/mcp";
    const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";
    const a = await signIn("alice");
    const b = await signIn("bob");
    const clients: string[] = [];
    const credential = (r: Response) => readCookie(r, "nuxt-auth-session");
    async function register(method: string) {
      const r = await get("/oauth/register", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          client_name: "ChatGPT",
          redirect_uris: [redirect],
          token_endpoint_auth_method: method,
        }),
      });
      expect(r.status).toBe(201);
      const client = OAuthClientInformationFullSchema.parse(await r.json());
      clients.push(client.client_id);
      return client;
    }
    try {
      const metadata = OAuthMetadataSchema.parse(
        await (await get("/.well-known/oauth-authorization-server")).json(),
      );
      expect(metadata).toMatchObject({
        issuer: publicOrigin,
        registration_endpoint: publicOrigin + "/oauth/register",
        code_challenge_methods_supported: ["S256"],
        logo_uri: publicOrigin + "/brand/icon-512.png",
      });
      for (const path of [
        "/.well-known/oauth-protected-resource",
        "/.well-known/oauth-protected-resource/mcp",
      ]) {
        const response = await get(path);
        expect(response.headers.get("access-control-allow-origin")).toBe("*");
        expect(OAuthProtectedResourceMetadataSchema.parse(await response.json())).toMatchObject({
          resource,
          authorization_servers: [publicOrigin],
        });
      }
      expect((await get("/.well-known/openid-configuration")).status).toBe(404);
      for (const path of [
        "/oauth/register",
        "/oauth/token",
        "/.well-known/oauth-authorization-server",
      ]) {
        const preflight = await get(path, { method: "OPTIONS" });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
      }
      const unauthorized = await get("/mcp");
      expect(unauthorized.status).toBe(401);
      expect(unauthorized.headers.get("www-authenticate")).toBe(
        `Bearer resource_metadata="${publicOrigin}/.well-known/oauth-protected-resource/mcp"`,
      );
      const client = await register("none");
      const fields = { client_id: client.client_id, resource };
      const verifier = randomBytes(32).toString("base64url");
      const auth = {
        ...fields,
        redirect_uri: redirect,
        response_type: "code",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
        state: "opaque-state",
      };
      const start = (cookie: string, changes: Record<string, string> = {}) =>
        get("/oauth/authorize?" + new URLSearchParams({ ...auth, ...changes }), {
          headers: { cookie },
        });
      const errorRedirect = async (changes: Record<string, string>, error: string) => {
        const r = await start(b, changes);
        const callback = new URL(r.headers.get("location")!);
        expect(callback.searchParams.get("error")).toBe(error);
        expect(callback.searchParams.get("iss")).toBe(publicOrigin);
      };
      expect((await start("", { redirect_uri: redirect + "/other" })).status).toBe(400);
      await errorRedirect({ scope: "unknown" }, "invalid_scope");
      await errorRedirect({ code_challenge_method: "plain" }, "invalid_request");
      await errorRedirect({ resource: publicOrigin }, "invalid_target");
      const anon = await start("");
      expect(anon.headers.get("location")).toBe("/signin");
      const pendingGoogle = await start("");
      const google = await get("/auth/google", { headers: { cookie: credential(pendingGoogle) } });
      const googleState = new URL(google.headers.get("location")!).searchParams.get("state")!;
      const googleConsent = await get(
        "/auth/google?" + new URLSearchParams({ code: "consent", state: googleState }),
        {
          headers: {
            cookie: cookieHeader(google, credential(pendingGoogle)),
          },
        },
      );
      expect(googleConsent.headers.get("location")).toMatch(/^\/consent\?request=/);
      // Continue the original request through the real GitHub state and Session replacement.
      const github = await get("/auth/github", { headers: { cookie: credential(anon) } });
      const state = new URL(github.headers.get("location")!).searchParams.get("state")!;
      const cookies = cookieHeader(github, credential(anon));
      const callback = await get("/auth/github?" + new URLSearchParams({ code: "bob", state }), {
        headers: { cookie: cookies },
      });
      const path = callback.headers.get("location")!;
      expect(path).toMatch(/^\/consent\?request=/);
      const request = new URL(path, publicOrigin).searchParams.get("request")!;
      const cookie = credential(callback);
      const consent = await (await get(path, { headers: { cookie } })).text();
      expect(consent).toContain(en.oauth.wantsAccess.replace("{name}", client.client_name!));
      expect(consent).toContain(en.oauth.declared.replace("{name}", client.client_name!));
      expect(consent).toContain("chatgpt.com");
      expect(consent).toContain(en.oauth.canDo);
      const decide = (choice: string, id: string, session: string, origin = publicOrigin) =>
        post("/oauth/decision", { [choice]: id }, { cookie: session, origin });
      expect((await decide("allow", request, a)).status).toBe(403);
      expect((await decide("allow", request, cookie, "https://other.example")).status).toBe(403);
      const approved = await decide("allow", request, cookie);
      expect(approved.status).toBe(303);
      const result = new URL(approved.headers.get("location")!);
      expect(result.origin + result.pathname).toBe(redirect);
      expect(result.searchParams.get("state")).toBe(auth.state);
      expect(result.searchParams.get("iss")).toBe(publicOrigin);
      const exchange = {
        ...fields,
        grant_type: "authorization_code",
        code: result.searchParams.get("code")!,
        code_verifier: verifier,
        redirect_uri: redirect,
      };
      const tokens = async (body: Record<string, string>) => {
        const response = await post("/oauth/token", body);
        expect(response.status).toBe(200);
        return OAuthTokensSchema.parse(await response.json());
      };
      expect(
        (await post("/oauth/token", { ...exchange, client_id: (await register("none")).client_id }))
          .status,
      ).toBe(400);
      expect((await post("/oauth/token", { ...exchange, resource: publicOrigin })).status).toBe(
        400,
      );
      const agentConnected = async () =>
        (await (await get("/api/dashboard/onboarding", { headers: { cookie: b } })).json())
          .hasConnectedAgent;
      expect(await agentConnected()).toBe(false); // Consent without a successful code exchange.
      const first = await tokens(exchange);
      expect(await agentConnected()).toBe(true);
      expect(first).toMatchObject({ scope: "mcp", expires_in: 3600, token_type: "Bearer" });
      const headers = (access: string) => ({ cookie: a, authorization: "Bearer " + access });
      const call = (access: string) =>
        rpc("tools/call", { name: "get_profile", arguments: {} }, headers(access));
      const list = async (cookie: string) =>
        (await get("/api/connections", { headers: { cookie } })).json();
      const [unused] = await list(b);
      expect(unused).toMatchObject({ clientName: null, clientVersion: null, lastActiveAt: null });
      const initialized = await rpc(
        "initialize",
        {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "  Study Desk ", version: " 4.1 " },
        },
        headers(first.access_token),
      );
      expect((await initialized.json()).result).toBeDefined();
      const [connected] = await list(b);
      expect(connected).toMatchObject({
        id: unused.id,
        name: "ChatGPT",
        clientName: "Study Desk",
        clientVersion: "4.1",
        lastActiveAt: expect.any(String),
      });
      expect(await list(a)).not.toContainEqual(expect.objectContaining({ id: unused.id }));
      const catalog = async (access: string) =>
        (await (await rpc("tools/list", {}, headers(access))).json()).result.tools;
      const initialTools = await catalog(first.access_token);
      expect(initialTools).toHaveLength(97);
      const profile = await (await call(first.access_token)).json();
      const me = await (await get("/api/me", { headers: { cookie: b } })).json();
      expect(JSON.parse(profile.result.content[0].text)).toMatchObject({
        userId: me.user.id,
        login: "bob",
      });
      const owner = forUser(db, me.user.id);
      const track = await owner.createTrack("Audit connection");
      try {
        const response = await rpc(
          "tools/call",
          {
            name: "start_audit_run",
            arguments: { trackId: track.id },
          },
          headers(first.access_token),
        );
        expect((await response.json()).result.structuredContent.connectionId).toBe(connected.id);
      } finally {
        await owner.deleteTrack(track.id);
      }
      const refresh = {
        ...fields,
        grant_type: "refresh_token",
        refresh_token: first.refresh_token!,
      };
      // The existing learner Connection alone can create a Board or use a Session-created one.
      const boardTool = async (access: string, name: string, args: object) =>
        (await (await rpc("tools/call", { name, arguments: args }, headers(access))).json()).result
          .structuredContent;
      const creation = { title: "Private", requestId: crypto.randomUUID() };
      const created = await boardTool(first.access_token, "create_board", creation);
      const { boardId } = created;
      expect(created).toEqual({
        boardId: expect.any(String),
        title: "Private",
        revision: 0,
        url: publicOrigin + "/boards/" + boardId,
      });
      const manual = await owner.boards.create({
        name: "Intro to C++",
        requestId: crypto.randomUUID(),
      });
      expect(
        await boardTool(first.access_token, "get_board", { boardId: manual.id }),
      ).toMatchObject({ boardId: manual.id, revision: 0 });
      const foreign = await (
        await get("/api/boards", {
          method: "POST",
          headers: { cookie: a, origin: publicOrigin, "content-type": "application/json" },
          body: JSON.stringify({ name: "C++ private", requestId: crypto.randomUUID() }),
        })
      ).json();
      expect(foreign.id).toEqual(expect.any(String));
      expect(await boardTool(first.access_token, "get_board", { boardId: foreign.id })).toEqual({
        error: "Not found",
      });
      const append = {
        requestId: crypto.randomUUID(),
        baseRevision: 0,
        ops: [
          {
            op: "addNode",
            id: "one",
            kind: "step",
            content: { label: "One", explanation: "Start", evidence: { kind: "editorial" } },
          },
        ],
      };
      expect(
        await boardTool(first.access_token, "apply_board_ops", { boardId: foreign.id, ...append }),
      ).toEqual({ error: "Not found" });
      const rename = {
        boardId: manual.id,
        title: "Why C++?",
        baseRevision: 1,
        requestId: crypto.randomUUID(),
      };
      expect(
        await boardTool(first.access_token, "rename_board", { ...rename, boardId: foreign.id }),
      ).toEqual({ error: "Not found" });
      const sdk = new Client({ name: "Study Desk", version: "4.1" });
      try {
        await sdk.connect(
          new StreamableHTTPClientTransport(new URL("/mcp", env().origin), {
            requestInit: { headers: headers(first.access_token) },
          }),
        );
        const invoke = async (name: string, args: Record<string, unknown>) =>
          (await sdk.callTool({ name, arguments: args })).structuredContent;
        expect(await invoke("list_boards", { query: "C++" })).toEqual({
          items: [{ boardId: manual.id, title: manual.name, revision: 0 }],
          nextCursor: null,
        });
        expect(await invoke("apply_board_ops", { boardId: manual.id, ...append })).toEqual({
          boardId: manual.id,
          revision: 1,
          replayed: false,
        });
        expect(await invoke("rename_board", rename)).toEqual({
          boardId: manual.id,
          title: rename.title,
          revision: 2,
          replayed: false,
        });
      } finally {
        await sdk.close();
      }
      expect(
        await boardTool(first.access_token, "apply_board_ops", { boardId, ...append }),
      ).toMatchObject({
        revision: 1,
        replayed: false,
      });
      const review = await boardTool(first.access_token, "get_board_review", { boardId });
      const report = {
        boardId,
        requestId: crypto.randomUUID(),
        findings: [
          { id: "one", token: review.items[0].token, assessment: "acceptable", reason: "Opening" },
        ],
      };
      for (const [name, args] of [
        ["get_board_review", { boardId: foreign.id }],
        ["record_board_review", { ...report, boardId: foreign.id }],
      ] as const)
        expect(await boardTool(first.access_token, name, args)).toEqual({ error: "Not found" });
      expect(await boardTool(first.access_token, "record_board_review", report)).toEqual({
        requestId: report.requestId,
        revision: 1,
        replayed: false,
      });
      const compact = {
        boardId: manual.id,
        baseRevision: 2,
        targetAspect: "4:3",
        requestId: crypto.randomUUID(),
      };
      expect(
        await boardTool(first.access_token, "compact_board", { ...compact, boardId: foreign.id }),
      ).toEqual({ error: "Not found" });
      const unchanged = await boardTool(first.access_token, "compact_board", compact);
      expect(unchanged).toMatchObject({
        status: "unchanged",
        revision: 2,
        moved: 0,
        replayed: false,
      });
      const rotated = await tokens(refresh);
      await restart();
      expect((await call(first.access_token)).status).toBe(200);
      const retried = await tokens(refresh);
      expect(retried.refresh_token).not.toBe(rotated.refresh_token);
      const final = await tokens({ ...refresh, refresh_token: retried.refresh_token! });
      expect((await call(final.access_token)).status).toBe(200);
      expect(await catalog(final.access_token)).toEqual(initialTools);
      expect(await boardTool(final.access_token, "create_board", creation)).toEqual(created);
      expect(await boardTool(final.access_token, "rename_board", rename)).toEqual({
        boardId: manual.id,
        title: rename.title,
        revision: 2,
        replayed: true,
      });
      expect(
        await boardTool(final.access_token, "get_board", { boardId: manual.id }),
      ).toMatchObject({
        name: rename.title,
        revision: 2,
        document: { nodes: [{ id: "one" }] },
      });
      expect(await boardTool(final.access_token, "compact_board", compact)).toEqual({
        ...unchanged,
        replayed: true,
      });
      expect(await boardTool(final.access_token, "get_board", { boardId })).toMatchObject({
        boardId,
        revision: 1,
      });
      expect(
        await boardTool(final.access_token, "apply_board_ops", { boardId, ...append }),
      ).toMatchObject({
        revision: 1,
        replayed: true,
      });
      expect(await boardTool(final.access_token, "get_board_review", { boardId })).toMatchObject({
        items: [{ token: review.items[0].token, latest: { stale: false } }],
      });
      expect(await boardTool(final.access_token, "record_board_review", report)).toEqual({
        requestId: report.requestId,
        revision: 1,
        replayed: true,
      });
      const connections = await (await get("/api/connections", { headers: { cookie: b } })).json();
      const grant = connections.find((c: { name: string }) => c.name === "ChatGPT");
      expect(grant).toMatchObject({
        host: "chatgpt.com",
        clientName: "Study Desk",
        clientVersion: "4.1",
        lastActiveAt: connected.lastActiveAt,
      });
      await db.$client.query(
        "update oauth_connections set last_active_at=now()-interval '2 minutes' where id=$1",
        [grant.id],
      );
      expect((await call(final.access_token)).status).toBe(200);
      const [activeAgain] = await list(b);
      expect(Date.parse(activeAgain.lastActiveAt)).toBeGreaterThan(
        Date.parse(connected.lastActiveAt),
      );
      expect(activeAgain.clientName).toBe("Study Desk");
      const disconnect = (session: string) =>
        get("/api/connections/" + grant.id, { method: "DELETE", headers: { cookie: session } });
      expect((await disconnect(a)).status).toBe(404);
      expect((await disconnect(b)).status).toBe(204);
      expect((await call(first.access_token)).status).toBe(401);
      for (const [name, args] of [
        ["create_board", creation],
        ["list_boards", { query: "C++" }],
        ["rename_board", rename],
        ["compact_board", compact],
        ["get_board", { boardId }],
        ["apply_board_ops", { boardId, ...append }],
        ["get_board_review", { boardId }],
        ["record_board_review", report],
      ] as const)
        expect(
          (await rpc("tools/call", { name, arguments: args }, headers(final.access_token))).status,
        ).toBe(401);
      expect((await post("/oauth/token", refresh)).status).toBe(400);

      const another = await start(a);
      const denyId = new URL(another.headers.get("location")!, publicOrigin).searchParams.get(
        "request",
      )!;
      const denied = await decide("deny", denyId, credential(another));
      expect(new URL(denied.headers.get("location")!).searchParams.get("error")).toBe(
        "access_denied",
      );
      const email = crypto.randomUUID() + "@example.test";
      try {
        const guest = await start("");
        const browser = credential(guest);
        const emailPost = (path: string, body: unknown) =>
          get("/api/auth/email/" + path, {
            method: "POST",
            headers: { cookie: browser, "content-type": "application/json" },
            body: JSON.stringify(body),
          });
        const challenge = await (await emailPost("request", { email, locale: "ru" })).json();
        await expect.poll(() => env().mail.has(email)).toBe(true);
        const verification = await emailPost("verify", {
          id: challenge.id,
          code: env()
            .mail.get(email)!
            .subject.match(/\b\d{6}\b/)![0],
        });
        const destination = (await verification.json()).consent;
        expect(destination).toMatch(/^\/consent\?request=/);
        const consent = new URL(destination, publicOrigin);
        const emailCookie = credential(verification);
        const grant = await decide("allow", consent.searchParams.get("request")!, emailCookie);
        const pair = await tokens({
          ...exchange,
          code: new URL(grant.headers.get("location")!).searchParams.get("code")!,
        });
        const user = await (await get("/api/me", { headers: { cookie: emailCookie } })).json();
        const settings = await get("/ru/settings", { headers: { cookie: emailCookie } });
        expect(settings.status).toBe(200);
        expect(await settings.text()).toContain('href="/ru/settings/connect"');
        const connect = await get("/ru/settings/connect", { headers: { cookie: emailCookie } });
        expect(connect.status).toBe(200);
        expect(await connect.text()).toContain(ru.agent.claudeAdd);
        const account = await (await get("/api/me", { headers: { cookie: emailCookie } })).json();
        expect(account).not.toHaveProperty("onboarded");
        expect(
          JSON.parse((await (await call(pair.access_token)).json()).result.content[0].text).userId,
        ).toBe(user.user.id);
      } finally {
        await db.$client.query("delete from users where email=$1", [email]);
        await db.$client.query("delete from email_challenges where email=$1", [email]);
      }
      for (const method of ["client_secret_basic", "client_secret_post"]) {
        const confidential = await register(method);
        const basic = method === "client_secret_basic";
        const authFields = {
          client_id: confidential.client_id,
          ...(!basic && { client_secret: confidential.client_secret! }),
        };
        const headers: Record<string, string> = basic
          ? {
              authorization:
                "Basic " +
                Buffer.from(confidential.client_id + ":" + confidential.client_secret).toString(
                  "base64",
                ),
            }
          : {};
        const startPrivate = await start(b, { client_id: confidential.client_id });
        const id = new URL(startPrivate.headers.get("location")!, publicOrigin).searchParams.get(
          "request",
        )!;
        const decision = await decide("allow", id, credential(startPrivate));
        const code = new URL(decision.headers.get("location")!).searchParams.get("code")!;
        const tokenResponse = await post(
          "/oauth/token",
          { ...exchange, ...authFields, code },
          headers,
        );
        expect(tokenResponse.status).toBe(200);
        const pair = OAuthTokensSchema.parse(await tokenResponse.json());
        const token = basic ? pair.refresh_token! : pair.access_token;
        expect(
          (await post("/oauth/revoke", { client_id: confidential.client_id, token })).status,
        ).toBe(401);
        expect((await post("/oauth/revoke", { client_id: client.client_id, token })).status).toBe(
          200,
        );
        expect((await call(pair.access_token)).status).toBe(200);
        expect((await post("/oauth/revoke", { ...authFields, token }, headers)).status).toBe(200);
        expect((await call(pair.access_token)).status).toBe(401);
      }
    } finally {
      for (const table of ["oauth_connections", "oauth_requests", "oauth_clients"]) {
        const key = table === "oauth_clients" ? "id" : "client_id";
        await db.$client.query(`delete from ${table} where ${key}=any($1::uuid[])`, [clients]);
      }
    }
  }, 30000);
}
