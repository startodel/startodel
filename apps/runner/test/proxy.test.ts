import { createServer } from "node:http";
import { expect, test, vi } from "vite-plus/test";
import { parseRun } from "../src/contract.ts";
import { sweep } from "../src/execute.ts";
import { createBody, label } from "../src/policy.ts";
import { proxyServer } from "../src/proxy.ts";
import { close, listen } from "./http.ts";

const listing =
  "/containers/json?all=true&filters=%7B%22label%22%3A%5B%22com.startodel.runner%22%5D%7D";
const owned = "a".repeat(64),
  foreign = "b".repeat(64);

test("proxy authorizes full IDs by inspect, hides host info and refuses all other operations", async () => {
  const engine = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1.47" + listing) return res.end(JSON.stringify([{ Id: owned }]));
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
    expect(await (await call(listing)).json()).toEqual([{ Id: owned }]);
    expect((await fetch(url.replace("/v1.47", "/v1.40") + "/info")).status).toBe(403);
    for (const [method, path] of [
      ["GET", listing + "&size=true"],
      ["GET", listing.replace("com.startodel.runner", "other")],
      ["POST", listing],
      ["GET", "/containers/" + owned + "/logs?stderr=true&stdout=true&follow=true"],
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

test("the proxy forwards only the validated JSON after duplicate fields are parsed", async () => {
  const forwarded: string[] = [];
  const engine = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    forwarded.push(body);
    res.writeHead(201).end();
  });
  const proxy = proxyServer(await listen(engine), "runsc");
  try {
    const url = (await listen(proxy)) + "/v1.47/containers/create";
    const run = parseRun({
      runtime: "node-26",
      version: "26.15.0",
      stdin: "",
      files: [{ path: "a.js", content: "" }],
      limits: {},
    });
    const valid = JSON.stringify(createBody(run, "runsc"));
    const create = (body: string) => fetch(url, { method: "POST", body });
    expect((await create('{"Image":"untrusted",' + valid.slice(1))).status).toBe(201);
    expect((await create(valid.slice(0, -1) + ',"HostConfig":{"Privileged":true}}')).status).toBe(
      403,
    );
    expect(forwarded).toEqual([valid]);
  } finally {
    close(proxy);
    close(engine);
  }
});

test("startup rechecks each label and continues after a failed removal", async () => {
  const failed = "c".repeat(64);
  const removed: string[] = [];
  const engine = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1.47" + listing)
      return res.end(JSON.stringify([{ Id: failed }, { Id: foreign }, { Id: owned }]));
    for (const id of [failed, foreign, owned]) {
      const base = "/v1.47/containers/" + id;
      if (req.url === base + "/json")
        return res.end(
          JSON.stringify({
            Id: id,
            Config: { Labels: id === foreign ? {} : { [label]: "1" } },
            State: {},
          }),
        );
      if (req.method === "DELETE" && req.url === base + "?force=true") {
        removed.push(id);
        return res.writeHead(id === failed ? 500 : 204).end();
      }
    }
    res.writeHead(404).end();
  });
  const proxy = proxyServer(await listen(engine), "runsc");
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(await sweep(await listen(proxy))).toBe(1);
    expect(removed).toEqual([failed, owned]);
    expect(errors.mock.calls).toEqual([["Error"], ["Error"]]);
  } finally {
    errors.mockRestore();
    close(proxy);
    close(engine);
  }
});
