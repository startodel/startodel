import { expect, test } from "vite-plus/test";
import { activeConnections, readyAgent, accessLabels } from "../app/utils/connect-agents";

test("Settings orders apps and active tokens together, including unused tokens", () => {
  const identity = { clientName: null, clientVersion: null };
  const app = {
    ...identity,
    id: "app",
    scope: "mcp" as const,
    exchangedAt: "2026-06-02T00:00:00Z",
    name: "Study Desk",
    host: "desk.example",
    createdAt: "2026-06-02T00:00:00Z",
    lastActiveAt: null,
  };
  const token = {
    ...identity,
    id: "used",
    name: "Laptop",
    prefix: "sto_example",
    createdAt: "2026-06-01T00:00:00Z",
    lastUsedAt: "2026-06-04T00:00:00Z",
    revokedAt: null,
  };
  const spare = { ...token, id: "spare", createdAt: "2026-06-03T00:00:00Z", lastUsedAt: null };
  const revoked = { ...token, id: "old", revokedAt: "2026-06-05T00:00:00Z" };
  const rows = activeConnections([app], [token, spare, revoked]);
  expect(rows.map(({ via, id }) => [via, id])).toEqual([
    ["token", "spare"],
    ["oauth", "app"],
    ["token", "used"],
  ]);
  expect(rows.map((agent) => readyAgent(agent, true))).toEqual([false, true, true]);
  const scoped = { ...app, scope: "mcp:boards" as const };
  const ready = (value: Parameters<typeof activeConnections>[0][number], firstTrack = true) =>
    readyAgent(activeConnections([value], [])[0]!, firstTrack);
  expect(ready(scoped)).toBe(false);
  expect(ready(scoped, false)).toBe(true);
  expect(ready({ ...app, scope: "mcp:learner" })).toBe(false);
  expect(ready({ ...app, scope: "mcp:author mcp:boards" })).toBe(true);
  expect(ready({ ...app, exchangedAt: null })).toBe(false);
  expect(accessLabels(undefined)).toEqual([]);
  expect(accessLabels("mcp")).toEqual(["full"]);
  expect(accessLabels("mcp:learner mcp:boards")).toEqual(["learner", "boards"]);
  expect(rows[2]).toMatchObject({ label: "Laptop", lastActiveAt: token.lastUsedAt });
});

test("only an old Connection shape keeps its pre-upgrade readiness during rollout", () => {
  const legacy = {
    id: "old",
    name: "ChatGPT",
    host: "chatgpt.com",
    clientName: null,
    clientVersion: null,
    createdAt: "2026-06-01T00:00:00Z",
    lastActiveAt: null,
  };
  const visible = (
    fields: Partial<Parameters<typeof activeConnections>[0][number]>,
    firstTrack = true,
  ) => readyAgent(activeConnections([{ ...legacy, ...fields }], [])[0]!, firstTrack);
  expect(visible({})).toBe(true);
  expect(visible({}, false)).toBe(true);
  for (const partial of [
    { scope: "mcp" },
    { scope: "mcp:author" },
    { exchangedAt: legacy.createdAt },
    { scope: undefined, exchangedAt: undefined },
    { scope: "mcp:author", exchangedAt: "invalid" },
  ] as const) {
    expect(visible(partial)).toBe(false);
    expect(visible(partial, false)).toBe(false);
  }
  expect(visible({ scope: "mcp:boards", exchangedAt: legacy.createdAt })).toBe(false);
  expect(visible({ scope: "mcp:learner", exchangedAt: legacy.createdAt })).toBe(false);
  expect(visible({ scope: "mcp:author", exchangedAt: legacy.createdAt })).toBe(true);
});
