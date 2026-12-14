import { createServer } from "node:http";
import { expect, test } from "vite-plus/test";
import { label } from "../src/policy.ts";
import { proxyServer } from "../src/proxy.ts";
import { close, listen } from "./http.ts";

const owned = "a".repeat(64),
  foreign = "b".repeat(64);

test("proxy authorizes full IDs by inspect, hides host info and refuses all other operations", async () => {
  const engine = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1.47/info")
      return res.end(JSON.stringify({ Name: "private", Runtimes: { runsc: { path: "private" } } }));
    if (req.url?.endsWith("/json")) {
      const id = req.url === "/v1.47/containers/" + owned + "/json" ? owned : foreign;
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
      ["PUT", "/containers/" + owned + "/archive?path=/tmp/work"],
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

test("inspection still authorizes cleanup when the Engine repeats a large command in Args and Config", async () => {
  const data = ["a".repeat(600000)];
  const engine = createServer((req, res) => {
    if (req.url === "/v1.47/containers/" + owned + "/json")
      return res.end(
        JSON.stringify({
          Id: owned,
          Args: data,
          Config: { Cmd: data, Labels: { [label]: "1" } },
          State: { Running: true },
        }),
      );
    if (req.method === "DELETE") return res.writeHead(204).end();
    res.writeHead(404).end();
  });
  const proxy = proxyServer(await listen(engine), "runsc");
  try {
    const response = await fetch(
      (await listen(proxy)) + "/v1.47/containers/" + owned + "?force=true",
      { method: "DELETE" },
    );
    expect(response.status).toBe(204);
  } finally {
    close(proxy);
    close(engine);
  }
});
