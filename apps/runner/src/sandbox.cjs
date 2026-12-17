// Runs as PID 1 inside the disposable sandbox. No submitted modules load into this process.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

// Drop the data arguments and overwrite the Linux command line before spawning any child.
const payload = Buffer.from(process.argv.splice(1).join(""), "base64");
process.title = "sandbox";
const run = JSON.parse(payload);
payload.fill(0);

// Each test file gets a fresh copy. A previous test cannot accidentally replace
// the submission or leave its output in a file used by another test.
function workspace() {
  const cwd = run.command === "test" ? fs.mkdtempSync("work-") : "work";
  if (run.command === "run") fs.mkdirSync(cwd);
  for (const file of run.files) {
    if (file.role === "test" || file.role === "hidden") continue;
    const target = path.join(cwd, file.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, { encoding: file.encoding, flag: "wx" });
  }
  return cwd;
}

// Runs in a disposable child. Read the one-use capability and virtual test
// before importing any user code. Neither appears in argv, env or a work file.
function suite() {
  const { readFileSync, writeSync } = require("node:fs");
  const { file, nonce, limit } = JSON.parse(readFileSync(3, "utf8"));
  const { run } = require("node:test");
  const { registerHooks } = require("node:module");
  const { inspect } = require("node:util");
  const filename = require("node:path").resolve(file.path);
  const url = require("node:url").pathToFileURL(filename).href;
  const source = Buffer.from(file.content, file.encoding).toString();
  let format = file.path.endsWith(".mjs") ? "module" : "commonjs";
  if (file.path.endsWith(".js")) {
    try {
      require("node:vm").compileFunction(source);
    } catch {
      format = "module";
    }
  }
  const hook = registerHooks({
    resolve(name, context, next) {
      return name === url ? { url, shortCircuit: true } : next(name, context);
    },
    load(name, context, next) {
      if (name !== url) return next(name, context);
      hook.deregister();
      return { shortCircuit: true, format, source };
    },
  });
  // Consume the event stream directly. Node's default subprocess protocol
  // multiplexes test events with bytes written by the program to stdout.
  const stringify = JSON.stringify;
  const show = (value) => inspect(value, { customInspect: false, maxStringLength: limit });
  run({ files: [filename], isolation: "none" }).on("data", ({ type, data }) => {
    let details;
    if (type === "test:summary") {
      const { tests, passed, failed } = data.counts;
      details = { __proto__: null, tests, passed, failed, success: data.success };
      if (!data.success) process.exitCode = 1;
    } else if (type === "test:pass" || type === "test:fail") {
      if (data.file !== filename || data.skip || data.todo || data.details.type !== "test") return;
      const error = data.details.error;
      const cause = error?.cause;
      const assertion = cause?.code === "ERR_ASSERTION";
      const message = assertion
        ? `Expected ${show(cause.expected)}, actual ${show(cause.actual)}`
        : (error?.message ?? "");
      details = { __proto__: null, name: data.name, assertion, message };
    } else return;
    writeSync(4, nonce + stringify({ __proto__: null, type, data: details }) + "\n");
  });
}

// Establish the supervisor stream before starting the child. Direct writes to
// the container log must not be mistaken for output or a termination record.
const randomTag = () => require("node:crypto").randomBytes(16).toString("hex");
const tag = randomTag();
function emit(record) {
  console.log(JSON.stringify({ tag, ...record }));
}
const remaining = { stdout: run.limits.stdoutBytes + 1, stderr: run.limits.stderrBytes + 1 };
function send(key, chunk) {
  const data = chunk.subarray(0, remaining[key]);
  remaining[key] -= data.length;
  for (let i = 0; i < data.length; i += 8192) {
    emit({ [key]: data.subarray(i, i + 8192).toString("base64") });
  }
  if (!remaining[key]) {
    // Let the Runner observe the overflow byte before stopping the sandbox.
    child.kill("SIGKILL");
    process.stdout.write("", () => process.exit(0));
  }
}

function launch(test) {
  const entry = run.files.find((file) => file.role === "entry") ?? run.files[0];
  const cwd = workspace();
  // Launch from a file beside the workspace so Workers inherit an empty execArgv.
  const script = test ? path.resolve(cwd + ".cjs") : "./" + entry.path;
  if (test) fs.writeFileSync(script, `(${suite.toString()})()`, { flag: "wx" });
  const child = spawn(process.execPath, ["--", script], {
    cwd,
    stdio: test ? ["pipe", "pipe", "pipe", "pipe", "pipe"] : "pipe",
  });
  child.stdin.on("error", () => {}).end(run.stdin);
  function event(type, data) {
    send("stdout", Buffer.from(JSON.stringify({ file: test.path, type, data }) + "\n"));
  }
  // Hidden-test stdout and stderr are drained and discarded. Wall time bounds
  // the child. The bytes never join the visible stream, so they cannot truncate it.
  for (const key of ["stdout", "stderr"]) {
    if (test?.role === "hidden") child[key].resume();
    else if (test)
      child[key].setEncoding("utf8").on("data", (message) => event("test:" + key, { message }));
    else child[key].on("data", (chunk) => send(key, chunk));
  }
  if (test) {
    const nonce = randomTag();
    child.stdio[3]
      .on("error", () => {})
      .end(JSON.stringify({ file: test, nonce, limit: run.limits.stdoutBytes }));
    let pending = "";
    child.stdio[4].setEncoding("utf8").on("data", (chunk) => {
      pending += chunk;
      let end;
      while ((end = pending.indexOf("\n")) !== -1) {
        if (!pending.startsWith(nonce)) process.exit(1);
        const { type, data } = JSON.parse(pending.slice(nonce.length, end));
        event(type, data);
        pending = pending.slice(end + 1);
      }
      // Do not forward partial records or their authentication tags.
      if (pending.length > run.limits.stdoutBytes + nonce.length)
        send("stdout", Buffer.alloc(remaining.stdout));
    });
    child.stdio[4].on("end", () => {
      if (pending) process.exit(1);
    });
  }
  return child;
}

function counter(file, pattern = /^\d+/) {
  try {
    const value = fs.readFileSync("/sys/fs/cgroup/" + file, "utf8").match(pattern);
    if (value) return Number(value.at(-1));
  } catch {
    // The available cgroup controllers vary by kernel and sandbox runtime.
  }
}

function usage() {
  const { userCPUTime, systemCPUTime, maxRSS } = process.resourceUsage();
  let usec = userCPUTime + systemCPUTime;
  let memory = maxRSS * 1024;
  if (process.pid === 1) {
    const cpu = counter("cpu.stat", /^usage_usec (\d+)/m);
    const nanos = cpu === undefined ? counter("cpuacct/cpuacct.usage") : undefined;
    usec = cpu ?? (nanos === undefined ? usec : nanos / 1000);
    memory =
      counter("memory.peak") ??
      counter("memory/memory.max_usage_in_bytes") ??
      counter("memory.current") ??
      counter("memory/memory.usage_in_bytes") ??
      memory;
  }
  peak = Math.max(peak, memory);
  return { cpu: usec / 1000, memory: peak };
}
let peak = 0;
emit(usage());
const timer = setInterval(() => emit(usage()), 50);
const tests = run.files.filter((file) => file.role === "test" || file.role === "hidden");
// One deadline, cgroup and output budget across all files.
let child = launch(tests.shift());
const deadline = setTimeout(() => {
  child.kill("SIGKILL");
  process.exit(137);
}, run.limits.wallMs + 2000).unref();
let failed = false;
function closed(exitCode, signal) {
  if (exitCode === 1) failed = true;
  if (tests.length && (exitCode === 0 || exitCode === 1)) {
    child = launch(tests.shift());
    child.on("close", closed);
    return;
  }
  clearInterval(timer);
  clearTimeout(deadline);
  const final = usage();
  if (process.pid === 1) {
    const key = /^oom_kill (\d+)$/m;
    const kills = counter("memory.events", key) ?? counter("memory.events.local", key);
    if (kills > 0) final.oomKilled = true;
  }
  emit({ ...final, exitCode: failed && exitCode === 0 ? 1 : exitCode, signal });
}
child.on("close", closed);
