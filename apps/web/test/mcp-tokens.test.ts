import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";
import { actionableTokens } from "../app/utils/mcp-tokens";

const component = readFileSync(
  new URL("../app/components/ui/McpTokens.vue", import.meta.url),
  "utf8",
);

test("settings lists connected and unused tokens and keeps revoked ones behind a count", () => {
  const rows = [
    { id: "used", revokedAt: null, lastUsedAt: "2026-11-28T00:00:00.000Z" },
    { id: "idle", revokedAt: null, lastUsedAt: null },
    { id: "old", revokedAt: "2026-06-01T00:00:00.000Z", lastUsedAt: "2026-05-01T00:00:00.000Z" },
  ];
  expect(actionableTokens(rows).map((row) => row.id)).toEqual(["used", "idle"]);
  expect(rows.filter((row) => row.revokedAt)).toHaveLength(1);
  expect(en.token.showRevoked).toBe("Show revoked ({n})");
  expect(ru.token.showRevoked).toBe("Показать отозванные ({n})");
  expect(component).toContain('v-for="row in active"');
  expect(component).toContain("t('token.showRevoked'");
  expect(component).toContain("revoked");
  expect(component).not.toContain('v-for="row in tokens"');
});
