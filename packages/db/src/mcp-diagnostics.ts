import pg from "pg";

export type McpOutcome =
  | "success"
  | "invalid_input"
  | "invalid_output"
  | "not_found"
  | "tool_error";
export type RecordMcpOutcome = (tool: string, outcome: McpOutcome, durationMs: number) => void;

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

  async function prune() {
    const result = await pool
      .query(`
      with expired as (
        select ctid from mcp_outcomes
        where day < (statement_timestamp() at time zone 'UTC')::date - 29
        order by day limit 500 for update skip locked
      )
      delete from mcp_outcomes using expired where mcp_outcomes.ctid = expired.ctid
    `)
      .catch(() => undefined);
    if (!closed) {
      timer = setTimeout(prune, result?.rowCount === 500 ? 1000 : 300_000);
      timer.unref();
    }
  }
  void prune();
  return {
    forUser,
    async close() {
      closed = true;
      clearTimeout(timer);
      await pool.end();
    },
  };
}
