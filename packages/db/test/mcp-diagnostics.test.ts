import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  createDatabase,
  mcpDiagnostics,
  platformStats,
  frictionCategories,
  frictionEffects,
} from "@startodel/db";
import { sql } from "drizzle-orm";
import pg from "pg";
import { expect, onTestFinished, test, vi } from "vite-plus/test";

const url = process.env.DATABASE_URL_TEST;

// Exact aggregation tests still race two real two-connection pools. Remove
// only their best-effort deadlines so host load cannot discard a sample.
class ExactPool extends pg.Pool {
  constructor(config?: pg.PoolConfig) {
    super({
      ...config,
      connectionTimeoutMillis: 0,
      lock_timeout: 0,
      statement_timeout: 0,
      query_timeout: 0,
    });
  }
}

function exactDiagnostics(url: string) {
  // Construction is synchronous. Restore pg before any other pool can open.
  const pool = vi.spyOn(pg, "Pool").mockImplementation(ExactPool);
  try {
    return mcpDiagnostics(url);
  } finally {
    pool.mockRestore();
  }
}

const obstacle = {
  tool: "get_track",
  category: "missing_projection",
  effect: "retried_once",
} as const;

async function fixture() {
  const isolated = new URL(url!);
  const schema = "diagnostics_" + randomUUID().replaceAll("-", "");
  isolated.searchParams.set(
    "options",
    "-c search_path=" + schema + " -c timezone=Pacific/Kiritimati",
  );
  const db = createDatabase(isolated.href);
  const id = randomUUID();
  const other = randomUUID();
  const today = "(statement_timestamp() at time zone 'UTC')::date";
  const totals = async () =>
    (
      await db.$client.query(`
        select ${today}-day as age, calls, duration_ms from mcp_outcomes order by day
      `)
    ).rows;

  onTestFinished(async () => {
    try {
      await db.$client.query("drop schema if exists " + schema + " cascade");
    } finally {
      await db.$client.end();
    }
  });
  await db.$client.query("create schema " + schema);
  await db.$client.query("create table users(id uuid primary key)");
  await db.$client.query("insert into users values($1),($2)", [id, other]);
  for (const migration of ["0073_mcp_outcomes", "0074_mcp_friction"]) {
    const ddl = await readFile(new URL(`../migrations/${migration}.sql`, import.meta.url), "utf8");
    await db.$client.query(ddl.replaceAll('"public".', '"' + schema + '".'));
  }
  const feedback = async () =>
    (
      await db.$client.query(`
        select ${today}-day as age, reports from mcp_friction order by day
      `)
    ).rows;
  const quota = async () =>
    (await db.$client.query("select user_id,used from mcp_friction_limits")).rows;

  return { isolated, db, id, other, today, totals, feedback, quota };
}

test.skipIf(!url)(
  "MCP diagnostics bound concurrent updates, prune by UTC day and cascade on account deletion",
  async () => {
    const { isolated, db, id, other, today, totals, feedback, quota } = await fixture();
    const services: ReturnType<typeof mcpDiagnostics>[] = [];
    try {
      await db.$client.query(
        `insert into mcp_outcomes(user_id,day,tool,outcome,calls,duration_ms)
      select $1,${today}-n,'get_profile','success',1,123 from generate_series(29,530) n`,
        [id],
      );
      await db.$client.query(
        `insert into mcp_friction(user_id,day,tool,category,effect,reports)
         select $1,${today}-n,'read_guide','guide_too_broad','blocked',1 from generate_series(29,530) n`,
        [id],
      );
      await db.$client.query(
        `insert into mcp_friction_limits(user_id,hour_utc,used) values ($1,${today}-1,10)`,
        [id],
      );
      const kept = { age: 29, calls: 1, duration_ms: "123" };
      services.push(exactDiagnostics(isolated.href));
      await expect.poll(totals, { timeout: 5000 }).toEqual([kept]);
      await expect.poll(feedback).toEqual([{ age: 29, reports: 1 }]);
      expect(await quota()).toEqual([]);
      services.push(exactDiagnostics(isolated.href));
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
      const send = services[0]!.frictionForUser(id);
      // Two independent pools race on one Owner. Exactly ten claims can commit.
      const concurrent = await Promise.all(
        services.flatMap((s) => Array.from({ length: 6 }, () => s.frictionForUser(id)(obstacle))),
      );
      expect(concurrent.filter((r) => r === "saved")).toHaveLength(10);
      expect(concurrent.filter((r) => r === "limited")).toHaveLength(2);
      expect(await quota()).toEqual([{ user_id: id, used: 10 }]);
      expect(await feedback()).toEqual([
        { age: 29, reports: 1 },
        { age: 0, reports: 10 },
      ]);
      expect(await send({ ...obstacle, tool: "get_profile" })).toBe("limited");

      // Even when the rollup fails *after* claiming, quota stays intact.
      await db.$client.query("update mcp_friction_limits set hour_utc=hour_utc-interval '1 hour'");
      await db.$client.query(`update mcp_friction set reports=240 where day=${today}`);
      expect(await send(obstacle)).toBe("unavailable");
      expect(await quota()).toEqual([{ user_id: id, used: 10 }]);
      await db.$client.query(`update mcp_friction set reports=10 where day=${today}`);
      expect(await send(obstacle)).toBe("saved");
      expect(await quota()).toEqual([{ user_id: id, used: 1 }]);

      const submit = services[0]!.frictionForUser(other);
      const burst = await Promise.all(
        Array.from({ length: 16 }, (_, i) => (i % 2 ? send(obstacle) : submit(obstacle))),
      );
      expect(burst.slice(0, 8)).toEqual(Array(8).fill("saved"));
      expect(burst.slice(8)).toEqual(Array(8).fill("unavailable"));
      expect(await submit(obstacle)).toBe("saved");

      // The capped upserts can still occupy slots after their shared total is visible.
      // Measure the full queue on a fresh service, with no outstanding writes.
      const fresh = exactDiagnostics(isolated.href);
      services.push(fresh);
      const record = fresh.forUser(id);
      for (let i = 0; i < 50; i++) record("get_profile", "invalid_input", 1);
      expect(await fresh.frictionForUser(id)(obstacle)).toBe("unavailable");
      await expect
        .poll(
          async () =>
            (await db.$client.query("select calls from mcp_outcomes where outcome='invalid_input'"))
              .rows,
        )
        .toEqual([{ calls: 16 }]);

      const stats = platformStats(db, { ownerIds: [], siteHosts: [] });
      expect(await stats.mcpDiagnostics(29, "friction")).toEqual([
        {
          tool: "read_guide",
          section: null,
          category: "guide_too_broad",
          effect: "blocked",
          reports: 1,
        },
      ]);
      await db.$client.query(
        `insert into mcp_friction(user_id,day,tool,section,category,effect,reports)
         select $1,${today}-1,'read_guide',section,category,effect,1
         from unnest($2::text[]) as category cross join unnest($3::text[]) as effect
         cross join unnest($4::text[]) as section`,
        [
          other,
          frictionCategories,
          frictionEffects,
          ["boards", "grill-session", "rules", "teaching-plan"],
        ],
      );
      const top = await stats.mcpDiagnostics(1, "friction");
      expect(top).toHaveLength(100);
      expect(await stats.mcpDiagnostics(1, "friction")).toEqual(top);
      await db.$client.query("delete from users where id=$1 or id=$2", [id, other]);
      expect(await feedback()).toEqual([]);
      expect(await quota()).toEqual([]);
      b!("get_profile", "tool_error", 1);
      await Promise.all(services.map((s) => s.close()));
      expect(await send(obstacle)).toBe("unavailable");
      services.length = 0;
      expect(await totals()).toEqual([]);
    } finally {
      await Promise.all(services.map((s) => s.close()));
    }
  },
  10000,
);

test.skipIf(!url)(
  "default MCP diagnostics drop locked samples and report unavailable without using quota",
  async () => {
    const { isolated, db, id, today, totals, feedback, quota } = await fixture();
    await db.$client.query(
      `insert into mcp_outcomes(user_id,day,tool,outcome,calls,duration_ms)
      values ($1,${today},'get_profile','success',7,100)`,
      [id],
    );
    await db.$client.query(
      `insert into mcp_friction(user_id,day,tool,category,effect,reports)
      values ($1,${today},'get_track','missing_projection','retried_once',1)`,
      [id],
    );
    await db.transaction(async (lock) => {
      await lock.execute(sql`select 1 from mcp_outcomes for update`);
      await lock.execute(sql`select 1 from mcp_friction for update`);

      // Keep both locks until the real pool has drained. The rollup blocks
      // after claiming a quota slot, so the whole statement must roll back.
      const blocked = mcpDiagnostics(isolated.href);
      try {
        blocked.forUser(id)("get_profile", "success", 20);
        expect(await blocked.frictionForUser(id)(obstacle)).toBe("unavailable");
      } finally {
        await blocked.close();
      }
      expect(await totals()).toEqual([{ age: 0, calls: 7, duration_ms: "100" }]);
      expect(await feedback()).toEqual([{ age: 0, reports: 1 }]);
      expect(await quota()).toEqual([]);
    });

    const fresh = mcpDiagnostics(isolated.href);
    try {
      fresh.forUser(id)("get_profile", "success", 20);
      expect(await fresh.frictionForUser(id)(obstacle)).toBe("saved");
      await expect.poll(totals).toEqual([{ age: 0, calls: 8, duration_ms: "120" }]);
      expect(await feedback()).toEqual([{ age: 0, reports: 2 }]);
      expect(await quota()).toEqual([{ user_id: id, used: 1 }]);
    } finally {
      await fresh.close();
    }
  },
);
