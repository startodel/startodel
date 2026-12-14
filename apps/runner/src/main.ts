import { info } from "./engine.ts";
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
runnerServer(host, sandbox, {
  secret: process.env.RUNNER_SECRET ?? "",
  concurrency: count("RUNNER_CONCURRENCY", 2),
  perMinute: count("RUNNER_PER_MINUTE", 10),
}).listen(8080);
