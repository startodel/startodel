import pg from "pg";

export type McpOutcome =
  | "success"
  | "invalid_input"
  | "invalid_output"
  | "not_found"
  | "tool_error";
export type RecordMcpOutcome = (tool: string, outcome: McpOutcome, durationMs: number) => void;

export const frictionCategories = [
  "guide_too_broad",
  "unclear_guidance",
  "literal_term_match",
  "missing_projection",
  "schema_mismatch",
  "missing_capability",
] as const;
export const frictionEffects = [
  "blocked",
  "worked_around",
  "retried_once",
  "retried_2_to_3",
  "retried_4_plus",
] as const;
type Friction = {
  tool: string;
  section?: string;
  category: (typeof frictionCategories)[number];
  effect: (typeof frictionEffects)[number];
};

// No dependency on the application pool. Drop samples under pressure and never
// retry a write with an ambiguous outcome (it may have committed already).
export function mcpDiagnostics(url: string) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 2,
    connectionTimeoutMillis: 250,
    lock_timeout: 50,
    statement_timeout: 500,
    query_timeout: 800,
    idleTimeoutMillis: 10_000,
  });
  pool.on("error", () => {});
  let pending = 0;
  let pendingReports = 0;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function forUser(userId: string): RecordMcpOutcome {
    return (tool, outcome, durationMs) => {
      if (closed || pending >= 16) return;
      pending++;
      void pool
        .query(
          `insert into mcp_outcomes (user_id, day, tool, outcome, calls, duration_ms)
           values ($1, (statement_timestamp() at time zone 'UTC')::date, $2, $3, 1, $4)
         on conflict (user_id, day, tool, outcome) do update
           set calls = mcp_outcomes.calls + 1,
               duration_ms = mcp_outcomes.duration_ms + excluded.duration_ms
           where mcp_outcomes.calls < 1000000`,
          [userId, tool, outcome, durationMs],
        )
        .catch(() => {})
        .finally(() => {
          pending--;
        });
    };
  }

  function frictionForUser(userId: string) {
    return async ({ tool, section, category, effect }: Friction) => {
      // Leave half the shared queue available for ordinary outcome samples.
      if (closed || pending >= 16 || pendingReports >= 8) return "unavailable";
      pending++;
      pendingReports++;
      try {
        // Claim and count in one statement. Concurrent writers serialize on the
        // Owner's quota row, and a failed rollup also rolls back the claim.
        const result = await pool.query(
          `with slot as (
             insert into mcp_friction_limits(user_id,hour_utc,used)
             values ($1, date_trunc('hour', statement_timestamp() at time zone 'UTC'), 1)
             on conflict (user_id) do update
               set hour_utc = excluded.hour_utc,
                   used = case when mcp_friction_limits.hour_utc < excluded.hour_utc
                               then 1 else mcp_friction_limits.used + 1 end
               where mcp_friction_limits.hour_utc < excluded.hour_utc
                 or (mcp_friction_limits.hour_utc = excluded.hour_utc and mcp_friction_limits.used < 10)
             returning user_id, hour_utc
           )
           insert into mcp_friction(user_id,day,tool,section,category,effect,reports)
           select user_id, hour_utc::date, $2, $3, $4, $5, 1 from slot
           on conflict (user_id,day,tool,section,category,effect) do update
             set reports = mcp_friction.reports + 1`,
          [userId, tool, section ?? "", category, effect],
        );
        return result.rowCount === 1 ? "saved" : "limited";
      } catch {
        return "unavailable";
      } finally {
        pendingReports--;
        pending--;
      }
    };
  }

  async function prune() {
    let more = false;
    for (const table of ["mcp_outcomes", "mcp_friction", "mcp_friction_limits"]) {
      if (closed) return;
      const hourly = table === "mcp_friction_limits";
      const column = hourly ? "hour_utc" : "day";
      const cutoff = hourly
        ? "date_trunc('hour', statement_timestamp() at time zone 'UTC')"
        : "(statement_timestamp() at time zone 'UTC')::date - 29";
      const result = await pool
        .query(`
          with expired as (
            select ctid from ${table} where ${column} < ${cutoff}
            order by ${column} limit 500 for update skip locked
          )
          delete from ${table} using expired where ${table}.ctid = expired.ctid
        `)
        .catch(() => undefined);
      if (result?.rowCount === 500) more = true;
    }
    if (!closed) {
      timer = setTimeout(prune, more ? 1000 : 300_000);
      timer.unref();
    }
  }
  void prune();
  return {
    forUser,
    frictionForUser,
    async close() {
      closed = true;
      clearTimeout(timer);
      await pool.end();
    },
  };
}
