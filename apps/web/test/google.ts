import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export async function localGoogle(email: (login: string) => string, deterministic = false) {
  const prefix = deterministic ? "screenshot" : randomUUID();
  const profiles = {
    traffic: { email: email("google-traffic"), email_verified: true },
    locale: { email: email("google-locale"), email_verified: true },
    learner: { email: email("google-learner"), email_verified: true },
    existing: { email: email("google-email"), email_verified: true },
    conflict: { email: email("google-email"), email_verified: true },
    unverified: { email: email("google-email"), email_verified: false },
    settings: { email: email("settings"), email_verified: false },
    consent: { email: email("bob"), email_verified: true },
  };
  const users = Object.entries(profiles).map(([code, profile]) => ({
    code,
    user: {
      ...profile,
      sub: prefix + "-" + code,
      name: "Sam Rivera",
      picture: "https://example.test/sam.png",
    },
  }));
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "POST" && req.url === "/token") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const code = new URLSearchParams(body).get("code");
      res.end(
        JSON.stringify(
          users.some((u) => u.code === code) ? { access_token: code } : { error: "invalid_grant" },
        ),
      );
      return;
    }
    const match = users.find(({ code }) => req.headers.authorization === "Bearer " + code);
    if (req.url !== "/userinfo" || !match) res.writeHead(404);
    res.end(JSON.stringify(match?.user ?? {}));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    subjects: users.map(({ user }) => user.sub),
    env: {
      NUXT_OAUTH_GOOGLE_CLIENT_ID: "test-google",
      NUXT_OAUTH_GOOGLE_CLIENT_SECRET: "test-secret",
      NUXT_OAUTH_GOOGLE: JSON.stringify({
        authorizationURL: origin + "/authorize",
        tokenURL: origin + "/token",
        userURL: origin + "/userinfo",
      }),
    },
    close: () => server.close(),
  };
}
