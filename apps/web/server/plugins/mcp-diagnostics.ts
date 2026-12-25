import { startDiagnostics } from "../lib/pool";

export default defineNitroPlugin((app) => {
  const close = startDiagnostics(useRuntimeConfig().mcpDiagnostics);
  if (close) app.hooks.hook("close", close);
});
