import { expect, test } from "vite-plus/test";
import { activeConnections } from "../app/utils/connect-agents";

test("Settings orders apps and active tokens together, including unused tokens", () => {
  const identity = { clientName: null, clientVersion: null };
  const app = {
    ...identity,
    id: "app",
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
  expect(rows[2]).toMatchObject({ label: "Laptop", lastActiveAt: token.lastUsedAt });
});
