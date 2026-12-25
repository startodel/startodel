import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createDatabase, mcpDiagnostics } from "@startodel/db";
import { expect, test } from "vite-plus/test";

const url = process.env.DATABASE_URL_TEST;
test.skipIf(!url)(
  "MCP diagnostics bound concurrent updates, prune by UTC day and cascade on account deletion",
  async () => {
    const isolated = new URL(url!);
    const schema = "diagnostics_" + randomUUID().replaceAll("-", "");
    isolated.searchParams.set(
      "options",
      "-c search_path=" + schema + " -c timezone=Pacific/Kiritimati",
    );
    const db = createDatabase(isolated.href);
    const id = randomUUID();
    const today = "(statement_timestamp() at time zone 'UTC')::date";
    const totals = async () =>
      (
        await db.$client.query(`
    select ${today}-day as age, calls, duration_ms from mcp_outcomes order by day
  `)
      ).rows;
    const services: ReturnType<typeof mcpDiagnostics>[] = [];
    try {
      await db.$client.query("create schema " + schema);
      await db.$client.query("create table users(id uuid primary key)");
      await db.$client.query("insert into users values($1)", [id]);
      const sql = await readFile(
        new URL("../migrations/0073_mcp_outcomes.sql", import.meta.url),
        "utf8",
      );
      await db.$client.query(sql.replaceAll('"public".', '"' + schema + '".'));
      await db.$client.query(
        `insert into mcp_outcomes(user_id,day,tool,outcome,calls,duration_ms)
      select $1,${today}-n,'get_profile','success',1,123 from generate_series(29,530) n`,
        [id],
      );
      const kept = { age: 29, calls: 1, duration_ms: "123" };
      services.push(mcpDiagnostics(isolated.href));
      await expect.poll(totals, { timeout: 5000 }).toEqual([kept]);
      services.push(mcpDiagnostics(isolated.href));
      const [a, b] = services.map((s) => s.forUser(id));
      for (let i = 0; i < 4; i++) {
        a!("get_profile", "success", 10);
        b!("get_profile", "success", 20);
      }
      await expect.poll(totals).toEqual([kept, { age: 0, calls: 8, duration_ms: "120" }]);
      await db.$client.query(`update mcp_outcomes set calls=999999 where day=${today}`);
      a!("get_profile", "success", 10);
      b!("get_profile", "success", 10);
      await expect.poll(totals).toEqual([kept, { age: 0, calls: 1000000, duration_ms: "130" }]);
      for (let i = 0; i < 50; i++) a!("get_profile", "invalid_input", 1);
      await expect
        .poll(
          async () =>
            (await db.$client.query("select calls from mcp_outcomes where outcome='invalid_input'"))
              .rows,
        )
        .toEqual([{ calls: 16 }]);
      await db.$client.query("delete from users where id=$1", [id]);
      b!("get_profile", "tool_error", 1);
      await Promise.all(services.map((s) => s.close()));
      services.length = 0;
      expect(await totals()).toEqual([]);
    } finally {
      await Promise.all(services.map((s) => s.close()));
      await db.$client.query("drop schema if exists " + schema + " cascade");
      await db.$client.end();
    }
  },
  10000,
);
