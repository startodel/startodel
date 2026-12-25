import { boardListener, createDatabase, mcpDiagnostics } from "@startodel/db";
let pool: ReturnType<typeof createDatabase>;

export function database() {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required");
    pool = createDatabase(url);
    useNitroApp().hooks.hook("close", () => pool.$client.end());
  }
  return pool;
}

let diagnostics: ReturnType<typeof mcpDiagnostics> | undefined;

export function startDiagnostics(mode: string) {
  const url = process.env.DATABASE_URL;
  if (!url || (mode !== "enabled" && mode !== "drain")) return;
  const service = mcpDiagnostics(url);
  if (mode === "enabled") diagnostics = service;
  return () => service.close();
}

export function diagnosticRecorder(userId: string) {
  return diagnostics?.forUser(userId);
}

export function frictionReporter(userId: string) {
  return diagnostics?.frictionForUser(userId);
}

let alerts: ReturnType<typeof boardListener> | undefined;

export function boardAlerts() {
  if (!alerts) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is required");
    alerts = boardListener(url);
    useNitroApp().hooks.hook("close", alerts.close);
  }
  return alerts;
}
