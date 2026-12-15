import { info } from "./engine.ts";
import { sweep } from "./execute.ts";
import { selectRuntime } from "./policy.ts";
import { runnerServer } from "./server.ts";

function count(key: string, fallback: number) {
  const value = Number(process.env[key] ?? fallback);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error("Invalid " + key);
  return value;
}

const host = process.env.RUNNER_PROXY_URL;
if (!host || !/^(?:tcp|http):\/\//.test(host))
  throw new Error("RUNNER_PROXY_URL must point to the TCP socket proxy");
const sandbox = selectRuntime(await info(host));
const server = runnerServer(host, sandbox, {
  secret: process.env.RUNNER_SECRET ?? "",
  concurrency: count("RUNNER_CONCURRENCY", 2),
  perMinute: count("RUNNER_PER_MINUTE", 60),
});
console.info("Removed orphaned Runner containers", await sweep(host));
server.listen(8080);
