import { info } from "./engine.ts";
import { selectRuntime } from "./policy.ts";
import { proxyServer } from "./proxy.ts";

const host = "unix:///var/run/docker.sock";
const runtime = selectRuntime(await info(host));
proxyServer(host, runtime).listen(2375, runtime === "runc" ? "127.0.0.1" : undefined);
