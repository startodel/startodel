// Runs as PID 1 inside the disposable sandbox. No submitted modules load into this process.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

// Drop the data arguments and overwrite the Linux command line before spawning any child.
const payload = Buffer.from(process.argv.splice(1).join(""), "base64");
process.title = "sandbox";
const run = JSON.parse(payload);
payload.fill(0);
fs.mkdirSync("work");
process.chdir("work");
for (const file of run.files) {
  if (file.role === "test") continue;
  fs.mkdirSync(path.dirname(file.path), { recursive: true });
  fs.writeFileSync(file.path, file.content, { encoding: file.encoding, flag: "wx" });
}
const entry = run.files.find((file) => file.role === "entry") ?? run.files[0];

// node --test runs this reporter in its parent process. Child output is data.
async function* reporter(events) {
  for await (const event of events) {
    yield (
      JSON.stringify(event, (_, value) => (value instanceof Error ? value.message : value)) + "\n"
    );
  }
}

// Load test inputs once from memory at their authored paths, so relative imports
// work. Remove the launcher before evaluating any submission.
async function suite(files) {
  require("node:fs").unlinkSync(__filename);
  const { pathToFileURL } = require("node:url");
  const { registerHooks } = require("node:module");
  for (const file of files) {
    const url = pathToFileURL(file.path).href;
    const hook = registerHooks({
      resolve(name, context, next) {
        return name === url ? { url, shortCircuit: true } : next(name, context);
      },
      load(name, context, next) {
        if (name !== url) return next(name, context);
        hook.deregister();
        const source = Buffer.from(file.content, file.encoding).toString();
        let format = file.path.endsWith(".mjs") ? "module" : "commonjs";
        if (file.path.endsWith(".js")) {
          // A virtual .js file has no on-disk format hint. Parse without executing it.
          try {
            require("node:vm").compileFunction(source);
          } catch {
            format = "module";
          }
        }
        return { shortCircuit: true, format, source };
      },
    });
    await import(url);
  }
}

function command() {
  if (run.command === "run") return ["--", "./" + entry.path];
  const tests = run.files.filter((file) => file.role === "test");
  fs.writeFileSync("../suite.cjs", `(${suite.toString()})(${JSON.stringify(tests)})`, {
    flag: "wx",
  });
  const source = encodeURIComponent("export default " + reporter);
  return ["--test", "--test-reporter=data:text/javascript," + source, "../suite.cjs"];
}

// Establish the supervisor stream before starting the child. Direct writes to
// the container log must not be mistaken for output or a termination record.
const tag = require("node:crypto").randomBytes(16).toString("hex");
function emit(record) {
  console.log(JSON.stringify({ tag, ...record }));
}
let peak = 0;
emit(usage());
const child = spawn(process.execPath, command());
const deadline = setTimeout(() => {
  child.kill("SIGKILL");
  process.exit(137);
}, run.limits.wallMs + 2000).unref();
child.stdin.on("error", () => {}).end(run.stdin);
for (const key of ["stdout", "stderr"]) {
  let remaining = run.limits[key + "Bytes"] + 1;
  child[key].on("data", (chunk) => {
    const data = chunk.subarray(0, remaining);
    remaining -= data.length;
    for (let i = 0; i < data.length; i += 8192) {
      emit({ [key]: data.subarray(i, i + 8192).toString("base64") });
    }
    if (!remaining) child[key].pause();
  });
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
const timer = setInterval(() => emit(usage()), 50);
child.on("close", (exitCode, signal) => {
  clearInterval(timer);
  clearTimeout(deadline);
  emit({ ...usage(), exitCode, signal });
});
