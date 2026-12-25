import { randomInt } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

type FixtureUser = { id: number; login: string; name: string; avatar_url: string | null };

// Only the provider's token and identity endpoints are replaced. The app handles
// OAuth state and issues its own sealed Session cookie through /auth/github.
export async function localGitHub(stableIds = false, accounts?: FixtureUser[]) {
  const id = stableIds ? -(2 ** 52) : -randomInt(1, 2 ** 44) * 32;
  const users = accounts ?? [
    { id, login: "alice", name: "Alice", avatar_url: "https://example.org/alice.png" },
    { id: id - 1, login: "bob", name: "Bob", avatar_url: null },
    ...[
      "practice",
      "reader",
      "guide",
      "schedule",
      "publisher",
      "reader-member",
      "learning-pages",
      "sidebar",
      "sidebar-browser",
      "slug-owner",
      "slug-reader",
      "dashboard",
      "first-prompt",
      "hero",
      "hero-schedule",
      "email-link",
      "soft-lock",
      "soft-lock-other",
      "topic-query",
      "reading-lang",
      "reading-lang-other",
      "sdk-owner",
      "continue-track",
      "flag-reader",
      "flag-author",
      "review-level-one",
      "lesson-viewer",
      "afternoon",
      "analytics-author",
      "analytics-reader",
      "enroll-author",
      "enroll-learner",
      "mira",
      "lev",
      "vera",
      "tim",
      "practice-reask",
      "practice-delivery",
      "reader-next-step",
      "saved-quiz",
      "choice-feedback",
      "lesson-order-options",
      "lesson-order-questions",
      "practice-order",
      "shared-review",
      "flag-source-a",
      "flag-source-b",
      "flag-learner",
      "standalone-reader",
      "review-midnight",
      "overdue-strip",
      "quiz-lang",
      "invite-author",
      "invite-reader",
      "invite-ui-author",
      "invite-ui-reader",
      "settings",
      "traffic",
      "locale",
      "practice-reader",
      "agenda",
      "reset-owner",
      "reset-enrolled",
      "reset-other-owner",
      "reset-other-enrolled",
      "reset-web",
      "reset-busy",
      "reset-busy-web",
      "steps",
      "other-steps",
      "step-calendar",
      "exercise-reader",
      "exercise-answer",
      "exercise-retry",
      "exercise-sequence",
      "exercise-stranger",
      "exercise-browser",
      "exercise-migrated",
      "finished-dashboard",
      "finished-overview",
      "delete-track-owner",
      "delete-track-learner",
      "ex-audit-author-order",
      "ex-audit-reader-order",
      "ex-audit-author-answer",
      "ex-audit-reader-answer",
      "translation-owner",
      "translation-reader",
      "review-methods",
      "visibility-audit-owner",
      "board-owner",
      "board-visitor",
      "hub-owner",
      "hub-other",
      "lesson-board-author",
      "lesson-board-reader",
      "board-research",
      "probe-owner",
      "probe-reader",
      "review-owner",
      "review-tabs",
      "review-history",
      "review-diagrams",
      "review-negative",
      "review-bilingual",
      "review-other",
      "review-language",
      "review-rendering",
      "review-inline",
      "review-enrolled",
      "board-mcp-peer",
      "board-new-viewer",
      "plan-owner",
      "plan-reader",
      "board-finder",
      "board-finder-other",
      "board-sdk-2025-11-25",
      "board-sdk-2026-07-28",
      "scoped-owner",
      "scoped-peer",
    ].map((login, i) => ({
      id: id - 2 - i,
      login,
      name: login,
      avatar_url: null,
    })),
  ];
  const email = (login: string) =>
    login + "." + (stableIds ? "screenshot" : Math.abs(id)) + "@example.test";
  const server = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/token" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) body += chunk;
      const code = new URLSearchParams(body).get("code");
      res.end(JSON.stringify({ access_token: code, token_type: "bearer" }));
      return;
    }
    const user = users.find(({ login }) => req.headers.authorization === `token ${login}`);
    if (req.url?.startsWith("/user/emails?") && user) {
      if (
        user.login === "email-link" &&
        new URL(req.url, "http://localhost").searchParams.get("page") === "1"
      ) {
        res.end(
          JSON.stringify(
            Array.from({ length: 100 }, (_, i) => ({
              email: "unused" + i + "@example.test",
              primary: false,
              verified: true,
            })),
          ),
        );
        return;
      }
      res.end(
        JSON.stringify([
          { email: email(user.login), primary: true, verified: user.login !== "alice" },
        ]),
      );
      return;
    }
    if (req.url !== "/user" || !user) res.writeHead(404);
    res.end(JSON.stringify(user ?? {}));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { users, origin, email, close: () => server.close() };
}
