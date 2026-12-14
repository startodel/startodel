import { createServer } from "node:http";
import { expect, test } from "vite-plus/test";
import { label } from "../src/policy.ts";
import { proxyServer } from "../src/proxy.ts";
import { close, listen } from "./http.ts";

const owned = "a".repeat(64),
  foreign = "b".repeat(64);

test("proxy authorizes full IDs by inspect, hides host info and refuses all other operations", async () => {
  const engine = createServer((req, res) => {
    if (req.url === "/v1.47/info")
      return res.end(JSON.stringify({ Name: "private", Runtimes: { runsc: { path: "private" } } }));
    if (req.url?.endsWith("/json")) {
      const id = req.url.split("/")[3];
      return res.end(
        JSON.stringify({
          Id: id,
          Config: { Labels: id === owned ? { [label]: "1" } : {} },
          State: { OOMKilled: true },
        }),
      );
    }
    res.end(JSON.stringify({ StatusCode: 137 }));
  });
  const proxy = proxyServer(await listen(engine), "runsc");
  try {
    const url = (await listen(proxy)) + "/v1.47";
    const call = (path: string, method = "GET") => fetch(url + path, { method });
    expect(await (await call("/info")).json()).toEqual({ Runtimes: { runsc: {} } });
    for (const [method, path] of [
      ["GET", "/containers/json"],
      ["POST", "/images/create"],
      ["GET", "/images/node/json"],
      ["POST", "/containers/create"],
      ["POST", "/containers/create?name=x"],
      ["GET", "/containers/" + owned + "/json"],
      ["POST", "/containers/" + owned + "/exec"],
      ["POST", "/containers/" + owned + "/start?detach=true"],
      ["POST", "/containers/" + owned.slice(0, 12) + "/start"],
      ["GET", "/containers/" + owned + "/wait"],
      ["DELETE", "/containers/" + owned + "?force=true&v=true"],
      ["POST", "/containers/" + foreign + "/start"],
      ["DELETE", "/containers/" + foreign + "?force=true"],
      ["PUT", "/containers/" + foreign + "/archive?path=/tmp/work"],
    ])
      expect((await call(path, method)).status, path).toBe(403);
    const wait = await call("/containers/" + owned + "/wait", "POST");
    expect(await wait.json()).toEqual({ StatusCode: 137 });
    expect(wait.headers.get("x-runner-oom-killed")).toBe("1");
  } finally {
    close(proxy);
    close(engine);
  }
});
