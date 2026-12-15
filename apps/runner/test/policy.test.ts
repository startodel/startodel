import { expect, test } from "vite-plus/test";
import { parseRun } from "../src/contract.ts";
import { createBody, permittedCreate, selectRuntime } from "../src/policy.ts";

const run = parseRun({
  runtime: "node-26",
  version: "26.15.0",
  files: [{ path: "-e", content: "hello" }],
  stdin: "",
  limits: { wallMs: 4000, cpuMs: 1000, pids: 32, memoryBytes: 134217728 },
});

test("only the pinned sandbox policy can reach create", () => {
  const body = createBody(run, "runsc");
  expect(body.Image).toMatch(/^node:26\.15\.0-bookworm-slim@sha256:[a-f0-9]{64}$/);
  expect(body.User).toBe("1000:1000");
  expect(body.HostConfig).toEqual({
    Runtime: "runsc",
    CgroupnsMode: "private",
    Init: false,
    NetworkMode: "none",
    ReadonlyRootfs: true,
    Privileged: false,
    Tmpfs: { "/tmp": "rw,nosuid,nodev,noexec,size=16m,mode=1777" },
    CapDrop: ["ALL"],
    SecurityOpt: ["no-new-privileges"],
    PidsLimit: 88,
    Memory: 134217728,
    MemorySwap: 134217728,
    NanoCpus: 250000000,
    Ulimits: [
      { Name: "fsize", Soft: 1048576, Hard: 1048576 },
      { Name: "cpu", Soft: 1, Hard: 2 },
    ],
    LogConfig: { Type: "json-file", Config: { "max-size": "1m", "max-file": "2" } },
  });
  expect(permittedCreate(body, "runsc")).toBe(true);
  for (const override of [
    { Image: body.Image.split("@")[0] },
    { User: "0" },
    { Cmd: ["sh"] },
    { Entrypoint: ["sh"] },
    { Labels: {} },
    { Env: ["X=1"] },
  ])
    expect(permittedCreate({ ...body, ...override }, "runsc")).toBe(false);
  for (const extra of [
    { Binds: [] },
    { Mounts: [] },
    { Privileged: true },
    { CapAdd: ["ALL"] },
    { Devices: [] },
    { PidMode: "host" },
    { IpcMode: "host" },
    { Runtime: "runc" },
    { NetworkMode: "host" },
    { ReadonlyRootfs: false },
    { PidsLimit: -1 },
    { MemorySwap: -1 },
    { SecurityOpt: [] },
    { SomeNewOption: true },
  ])
    expect(
      permittedCreate({ ...body, HostConfig: { ...body.HostConfig, ...extra } }, "runsc"),
    ).toBe(false);
});

test.each([
  [1, 38],
  [7, 38],
  [8, 40],
  [20, 64],
  [64, 152],
])("the proxy enforces the runtime's PID limit for pids=%i", (pids, runscLimit) => {
  const request = { ...run, limits: { ...run.limits, pids } };
  const runc = createBody(request, "runc");
  const runsc = createBody(request, "runsc");
  expect(runc.HostConfig.PidsLimit).toBe(pids);
  expect(runsc.HostConfig.PidsLimit).toBe(runscLimit);
  expect(permittedCreate(runc, "runc")).toBe(true);
  expect(permittedCreate(runsc, "runsc")).toBe(true);
  runsc.HostConfig.PidsLimit = runc.HostConfig.PidsLimit;
  expect(permittedCreate(runsc, "runsc")).toBe(false);
});

test("runc requires an explicit test environment and never rescues production", () => {
  const info = { Runtimes: { runc: {} } };
  expect(() => selectRuntime(info, {})).toThrow(/runsc/);
  expect(() =>
    selectRuntime(info, { NODE_ENV: "production", RUNNER_TEST_ALLOW_RUNC: "1" }),
  ).toThrow();
  expect(selectRuntime(info, { NODE_ENV: "test", RUNNER_TEST_ALLOW_RUNC: "1" })).toBe("runc");
  expect(selectRuntime({ Runtimes: { runsc: {} } }, {})).toBe("runsc");
});

test("the proxy binds each request to its own pinned image and bootstrap with identical limits", () => {
  const node = createBody(run, "runsc");
  const python = createBody(
    parseRun({
      ...run,
      runtime: "python-3.15",
      version: "3.15.3",
      files: [{ path: "main.py", content: "" }],
    }),
    "runsc",
  );
  expect(python.Image).toMatch(/^python:3\.15\.3-slim-bookworm@sha256:[a-f0-9]{64}$/);
  expect(python.Entrypoint).toEqual(["/usr/local/bin/python3"]);
  expect(python.HostConfig).toEqual(node.HostConfig);
  for (const [body, other] of [
    [node, python],
    [python, node],
  ]) {
    expect(permittedCreate(body, "runsc")).toBe(true);
    for (const override of [
      { Image: other.Image },
      { Entrypoint: other.Entrypoint },
      { Cmd: other.Cmd },
      { Image: body.Image.split("@")[0] },
      { HostConfig: { ...body.HostConfig, NetworkMode: "host" } },
    ])
      expect(permittedCreate({ ...body, ...override }, "runsc")).toBe(false);
  }
});
