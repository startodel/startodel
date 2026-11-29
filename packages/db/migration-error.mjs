const CONNECTION_URL = /postgres(?:ql)?:\/\/[^\s'")]+/gi;

export function redactConnectionString(text, connectionString) {
  let value = String(text ?? "");
  if (connectionString) value = value.split(connectionString).join("[redacted]");
  return value.replace(CONNECTION_URL, "[redacted]");
}

function errorChain(error) {
  const chain = [];
  const seen = new Set();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    chain.push(current);
    current = current.cause;
  }
  return chain;
}

function databaseError(error) {
  const chain = errorChain(error);
  return (
    chain.find((item) => typeof item.code === "string" && /^[0-9A-Z]{5}$/.test(item.code)) ??
    chain.find((item) => item.code || item.detail) ??
    error ??
    {}
  );
}

/**
 * Text for a failed migration. Includes the database message, SQLSTATE or driver code, and
 * detail. The connection string is removed from every field.
 */
export function migrationFailure(error, connectionString) {
  const source = databaseError(error);
  const message = redactConnectionString(source.message || "unknown error", connectionString);
  const code = source.code == null ? "" : redactConnectionString(source.code, connectionString);
  const detail =
    source.detail == null ? "" : redactConnectionString(source.detail, connectionString).trim();
  const lines = [`Startup migrations failed: ${message}`];
  if (code) lines.push(`code: ${code}`);
  if (detail) lines.push(`detail: ${detail}`);
  return new Error(lines.join("\n"));
}
