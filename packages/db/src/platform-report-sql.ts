import { sql, type SQL } from "drizzle-orm";

// Read receipts keep their first and latest timestamps. Credentials keep the latest MCP use.
export const activity = sql`select user_id, created_at as stamp from lesson_progress where read_at is not null
  union all select user_id, read_at from lesson_progress
  union all select user_id, created_at from quiz_attempts
  union all select user_id, created_at from exercise_attempts
  union all select user_id, created_at from review_results
  union all select user_id, created_at from grill_sessions
  union all select user_id, last_used_at from mcp_tokens
  union all select user_id, last_active_at from oauth_connections`;

export type ReportPeriod = { since?: string; days?: number };
export function periodStart({ since, days = 30 }: ReportPeriod) {
  const date = since
    ? sql`${since}::date`
    : sql`(now() at time zone 'UTC')::date - (${days}::int-1)`;
  return sql`((${date})::timestamp at time zone 'UTC')`;
}

export function includedUsers(ownerIds: string[], excludeOwners: boolean) {
  return (column = sql`user_id`) =>
    excludeOwners && ownerIds.length
      ? sql`${column} <> all(${sql.param(ownerIds)}::uuid[])`
      : sql`true`;
}

export function rate(count: number, denominator: number) {
  return denominator && count <= denominator ? count / denominator : null;
}

export const utcString = (stamp: SQL) =>
  sql`to_char(${stamp} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
