// Runs as PID 1 inside the disposable sandbox. No submitted modules load into this process.
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const run = JSON.parse(Buffer.from(process.argv.slice(1).join(""), "base64"));
process.title = "sandbox";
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

const child = spawn(process.execPath, command());
child.stdin.on("error", () => {}).end(run.stdin);
for (const key of ["stdout", "stderr"]) {
  let remaining = run.limits[key + "Bytes"] + 1;
  child[key].on("data", (chunk) => {
    const data = chunk.subarray(0, remaining);
    remaining -= data.length;
    for (let i = 0; i < data.length; i += 8192) {
      console.log(JSON.stringify({ [key]: data.subarray(i, i + 8192).toString("base64") }));
    }
    if (!remaining) child[key].pause();
  });
}

function usage() {
  const { userCPUTime, systemCPUTime, maxRSS } = process.resourceUsage();
  let cpu = (userCPUTime + systemCPUTime) / 1000;
  let memory = maxRSS * 1024;
  if (process.pid === 1) {
    try {
      const stats = fs.readFileSync("/sys/fs/cgroup/cpu.stat", "utf8");
      cpu = Number(stats.match(/^usage_usec (\d+)/m)[1]) / 1000;
      memory = Number(fs.readFileSync("/sys/fs/cgroup/memory.peak", "utf8"));
    } catch {
      // Some runtimes do not expose cgroup v2 counters.
    }
  }
  return { cpu, memory };
}
const timer = setInterval(() => console.log(JSON.stringify(usage())), 100);
child.on("close", (exitCode, signal) => {
  clearInterval(timer);
  console.log(JSON.stringify({ ...usage(), exitCode, signal }));
});
