import { randomUUID } from "node:crypto";
import { expect, onTestFinished } from "vite-plus/test";
import { startBuiltServer } from "./built-server";
import type { fakeRunner } from "./fake-runner";

type Call = (name: string, args: Record<string, unknown>, error?: boolean) => Promise<any>;
type Fake = Awaited<ReturnType<typeof fakeRunner>>;

const program = {
  id: "demo",
  type: "code",
  language: "mjs",
  runnable: true,
  runtime: "node-26",
  mode: "edit-code",
};
const instructions = (markdown: string) => ({ id: "steps", type: "theory", markdown });

async function target(
  call: Call,
  trackId: string,
  id: string,
  language = "en",
  instructionBlockId = "steps",
) {
  const { topics } = await call("get_track_content", { trackId });
  const lesson = topics[0].lessons[0];
  const { admin } = await call("get_lesson_review_view", {
    trackId,
    lessonId: id,
    blockId: instructionBlockId,
    side: "after",
    language,
  });
  return {
    lessonId: id,
    blockId: "demo",
    revision: lesson.revision,
    hash: lesson.blocks[0].hash,
    language,
    instructionBlockId,
    snapshot: admin.snapshot,
  };
}

export async function experimentControls(call: Call, trackId: string, id: string, fake?: Fake) {
  async function check(
    block: object,
    baseline: unknown,
    steps: {
      replace?: { quote: string; find: string; with: string; path?: string };
      reset?: string;
      expect: unknown;
    }[],
    stdout: string[],
    status: string,
  ) {
    await call("update_lesson", {
      id,
      blocks: [
        { ...program, ...block },
        instructions(
          steps
            .flatMap((s) => [s.reset, s.replace?.quote])
            .filter(Boolean)
            .join(" "),
        ),
      ],
    });
    const experiment = { ...(await target(call, trackId, id)), baseline, steps };
    fake?.replies.push(...stdout.map((stdout) => ({ stdout })));
    const report = await call("check_track", { trackId, experiment });
    expect(report.experimentCheck, JSON.stringify(report.experimentCheck)).toMatchObject({
      status,
      scope: "declared_observations",
      causalityChecked: false,
    });
    expect(fake?.replies ?? []).toHaveLength(0);
    expect(
      report.issues.some((issue: { code: string }) => issue.code === "experiment_not_verified"),
    ).toBe(status !== "verified");
    expect(report).not.toHaveProperty("outputChecks");
    const runs = report.experimentCheck.runs;
    expect(runs.map((r: { step: number }) => r.step)).toEqual(stdout.map((_, i) => i));
    if (typeof baseline === "string")
      expect(runs.map((r: { stdout: string }) => r.stdout)).toEqual(stdout);
    return runs;
  }
  const timer = {
    code: 'setTimeout(()=>console.log("timer"), 5); console.log("sync")',
    expectedOutput: "sync\ntimer\n",
  };
  const change = {
    replace: { quote: "Raise the delay to 15 ms.", find: "5", with: "15" },
    expect: "timer\nsync\n",
  };
  await check(
    timer,
    timer.expectedOutput,
    [change],
    [timer.expectedOutput, timer.expectedOutput],
    "unchanged",
  );
  // Vary the synchronous work and measure lateness separately from sandbox wall time.
  const measured = {
    code: `const work = 0, delay = 20;
const start = performance.now();
setTimeout(() => console.log("late=" + Math.round(performance.now()-start-delay)), delay);
while (performance.now()-start < work) {}`,
  };
  const later = {
    replace: { quote: "Change work from 0 to 200 ms.", find: "work = 0", with: "work = 200" },
    expect: { direction: "increase", byAtLeast: 80 },
  };
  const timing = { prefix: "late=", min: -5, max: 75, variable: true };
  const times = await check(measured, timing, [later], ["late=3.5\n", "late=187\n"], "verified");
  expect(times[1].value - times[0].value).toBeGreaterThanOrEqual(80);
  if (fake) {
    await check(measured, timing, [later], ["late=30\n", "late=70\n"], "inconclusive");
    await check(
      timer,
      timing,
      [{ ...change, expect: later.expect }],
      ["sync\ntimer\n"],
      "contradicted",
    );
    await check(measured, timing, [later], ["late=1\nlate=2\n"], "contradicted");
  }

  const peak = {
    code: `let active=0, peak=0;
async function work(){peak=Math.max(peak,++active); --active; await Promise.resolve()}
for(let i=0;i<3;i++) await work();
console.log("peak="+peak)`,
  };
  const sequential = { prefix: "peak=", min: 1, max: 1 };
  const overlap = [
    {
      replace: { quote: "Remove await before work().", find: "await work()", with: "work()" },
      expect: { direction: "increase", byAtLeast: 2 },
    },
  ];
  await check({ ...peak, mode: "run-only" }, sequential, overlap, [], "uneditable");
  await check(peak, sequential, overlap, ["peak=1\n", "peak=1\n"], "unchanged");
  const fixed = {
    code: peak.code.replace(
      "--active; await Promise.resolve()",
      "await Promise.resolve(); --active",
    ),
  };
  await check(fixed, sequential, overlap, ["peak=1\n", "peak=3\n"], "verified");
  if (fake) {
    // Older programs without mode follow the reader's prediction and editor defaults.
    await check(
      { ...fixed, mode: undefined, prediction: "What peak do you expect?" },
      sequential,
      overlap,
      [],
      "uneditable",
    );
    await check(
      { ...fixed, mode: undefined },
      sequential,
      [
        ...overlap,
        { reset: "Reset to the sequential loop.", expect: { direction: "decrease", byAtLeast: 2 } },
      ],
      ["peak=1\n", "peak=3\n", "peak=1\n"],
      "verified",
    );
  }

  const tabs = {
    language: "py",
    runtime: "python-3.15",
    entry: "main.py",
    files: [
      { path: "main.py", code: "from config import n\nprint(n)" },
      { path: "config.py", code: "n = 2" },
    ],
  };
  const edit = [
    {
      replace: { quote: "In config.py change 2 to 1.", path: "config.py", find: "2", with: "1" },
      expect: "1\n",
    },
  ];
  await check({ ...tabs, mode: "run-only" }, "2\n", edit, [], "uneditable");
  await check(tabs, "2\n", edit, ["2\n", "1\n"], "verified");
  if (fake)
    expect(fake.requests.at(-1)).toMatchObject({
      command: "run",
      runtime: "python-3.15",
      stdin: "",
      files: [
        { path: "main.py", content: tabs.files[0]!.code, role: "entry" },
        { path: "config.py", content: "n = 1" },
      ],
    });

  // Compare the decimal the learner sees, including at a large offset.
  const increase = (byAtLeast: number) => ({ direction: "increase", byAtLeast });
  const offset = (start: number, n: number) => ({
    code: `const n = ${n}; console.log("x=" + (${start} + n/10))`,
  });
  const triple = { quote: "Set n to 3.", find: "n = 1", with: "n = 3" };
  const zero = { prefix: "x=", min: 0, max: 0 };
  await check(
    offset(0, 1),
    { ...zero, min: 0.1, max: 0.1 },
    [{ replace: triple, expect: increase(0.2) }],
    ["x=0.1\n", "x=0.3\n"],
    "verified",
  );
  const large = 1_000_000_000_000_000;
  const rounded = await check(
    offset(large, 0),
    { ...zero, min: large, max: large },
    [{ replace: { quote: "Set n to 1.", find: "n = 0", with: "n = 1" }, expect: increase(0.12) }],
    ["x=1000000000000000\n", "x=1000000000000000.1\n"],
    "contradicted",
  );
  expect(rounded[1].decimal).toBe("1000000000000000.1");

  // Inspect the files sent across successive Runs through the loopback fixture.
  if (!fake) return;
  const count = { code: 'const n = 1; console.log("x=" + (n - 1))' };
  const reset = "Reset to the original.";
  const up = { replace: triple, expect: increase(1) };
  const down = { reset, expect: { direction: "decrease", byAtLeast: 1 } };
  const noisy = { ...zero, max: 1, variable: true };
  const changed = ["x=0\n", "x=2\n", "x=1\n"];
  const stored = await check(
    { ...count, expectedOutput: changed[0] },
    noisy,
    [up, down],
    changed,
    "contradicted",
  );
  expect(stored[2].sourceHash).toBe(stored[0].sourceHash);
  await check(count, { ...zero, max: 1 }, [up, down], changed, "contradicted");
  await check(count, noisy, [up, down], changed, "verified");
  await check(count, noisy, [up, down], ["x=0\n", "x=3\n", "x=2\n"], "inconclusive");
  await check(count, zero, [up, down, up], ["x=0\n", "x=2\n", "x=0.0\n", "x=3\n"], "contradicted");
  await check(
    count,
    changed[0],
    [
      { replace: triple, expect: changed[1] },
      { reset, expect: changed[2] },
    ],
    changed,
    "contradicted",
  );
  await check(
    count,
    { ...zero, min: -0.3, max: -0.3 },
    [{ ...up, expect: increase(0.2) }],
    ["x=-0.3\n", "x=-0.1\n"],
    "verified",
  );
  await check(
    count,
    zero,
    [{ ...up, expect: increase(1e-7) }],
    ["x=0\n", "x=0.0000001\n"],
    "verified",
  );
  await check(
    count,
    zero,
    [{ ...up, expect: increase(Number.MIN_VALUE) }],
    ["x=0\n", "x=0." + "0".repeat(323) + "5\n"],
    "verified",
  );
  await check(count, zero, [up], ["x=0." + "0".repeat(324) + "5\n"], "contradicted");
  await check(count, { ...zero, max: 1e21 }, [up], ["x=9007199254740991.1\n"], "contradicted");
  await check(
    count,
    { ...zero, min: large, max: large },
    [up],
    ["x=1000000000000000.01\n"],
    "contradicted",
  );
  await check(count, zero, [up], ["x=1e99999999\n"], "contradicted");
  await check(count, zero, [up], ["x=" + "0".repeat(4000) + "\n"], "contradicted");
  const cleanup = {
    code: 'await Promise.resolve("kept").finally(() => Promise.reject("lost")).then(console.log,console.log)',
  };
  const succeed = {
    replace: { quote: "Make cleanup resolve instead of reject.", find: "reject", with: "resolve" },
    expect: "kept\n",
  };
  const rename = {
    replace: { quote: "Change lost to other.", find: "lost", with: "other" },
    expect: "other\n",
  };
  await check(cleanup, "lost\n", [succeed, rename], ["lost\n", "kept\n", "kept\n"], "unchanged");
  await check(
    cleanup,
    "lost\n",
    [succeed, { ...rename, reset: "Reset to the rejecting cleanup." }],
    ["lost\n", "kept\n", "other\n"],
    "verified",
  );

  const cleanups = fake.requests.slice(-6).map((request) => request.files[0]!.content);
  expect(cleanups[2]).toContain('Promise.resolve("other")');
  expect(cleanups[5]).toContain('Promise.reject("other")');

  const bytes = {
    code: `const text="Я", limit=1;
const size=Buffer.byteLength(text);
console.log(size>limit ? "reject "+size : "accept")`,
  };
  const longer = {
    replace: { quote: "Append A to Я.", find: '"Я"', with: '"ЯA"' },
    expect: "reject 3\n",
  };
  const raise = {
    replace: { quote: "Raise the limit to two bytes.", find: "limit=1", with: "limit=2" },
    expect: "accept\n",
  };
  await check(
    bytes,
    "reject 2\n",
    [longer, raise],
    ["reject 2\n", "reject 3\n", "reject 3\n"],
    "unchanged",
  );
  await check(
    bytes,
    "reject 2\n",
    [longer, { ...raise, reset: "Reset to Я." }],
    ["reject 2\n", "reject 3\n", "accept\n"],
    "verified",
  );

  const limits = fake.requests.slice(-6).map((request) => request.files[0]!.content);
  expect(limits[2]).toContain('text="ЯA", limit=2');
  expect(limits[5]).toContain('text="Я", limit=2');
}

export async function checkPanelActions(call: Call, trackId: string, id: string, fake: Fake) {
  async function verify(
    language: string,
    action: { quote: string; find: string; with: string; path?: string },
    baseline: string,
    expected: string,
    unavailable: string[],
  ) {
    const ref = await target(call, trackId, id, language, "demo");
    const check = async (quote: string) =>
      (
        await call("check_track", {
          trackId,
          experiment: {
            ...ref,
            baseline,
            steps: [{ replace: { ...action, quote }, expect: expected }],
          },
        })
      ).experimentCheck;
    const count = fake.requests.length;
    for (const quote of unavailable)
      expect(await check(quote)).toMatchObject({ status: "invalid_action", runs: [] });
    expect(fake.requests).toHaveLength(count);
    fake.replies.push({ stdout: baseline }, { stdout: expected });
    expect(await check(action.quote)).toMatchObject({
      status: "verified",
      causalityChecked: false,
    });
    expect(fake.requests[count + 1]!.files[0]!.content).toBe(
      fake.requests[count]!.files[0]!.content.replace(action.find, action.with),
    );
    return () => check(action.quote);
  }
  const timer = await verify(
    "ru",
    { quote: "Замените 60 на 0.", find: "60", with: "0" },
    "60\n",
    "0\n",
    [
      "Проследите за задержкой.",
      "Таймер всё равно срабатывает асинхронно.",
      "Change pause from 60 to 0.",
    ],
  );
  const read = 'fs.readFile("value.txt", "utf8", (_, text) => console.log(text))';
  const sync = 'fs.readFileSync("value.txt", "utf8")';
  const block = {
    ...program,
    entry: "main.mjs",
    files: [
      {
        path: "main.mjs",
        code: `import * as fs from "node:fs";\nconst value = ${read};\nconsole.log(value ?? "later");`,
      },
      { path: "value.txt", code: "done" },
    ],
    explanation: "Observe the two messages.",
    experiment: {
      instructions: `In main.mjs replace the **readFile** call and its callback with \`${sync}\`.`,
      interpretation: "The synchronous call returns the text directly.",
    },
  };
  await call("update_lesson_block", { id, blockId: "demo", block });
  expect(await timer()).toMatchObject({ status: "stale", runs: [] });
  await verify(
    "en",
    {
      quote: `In main.mjs replace the readFile call and its callback with ${sync}.`,
      find: read,
      with: sync,
      path: "main.mjs",
    },
    "later\ndone\n",
    "done\n",
    [block.explanation, block.experiment.interpretation],
  );
}

export async function experimentGuards(
  call: Call,
  other: Call,
  trackId: string,
  id: string,
  fake: Fake,
) {
  const block = { ...program, code: "console.log(1,1)", expectedOutput: "1 1\n" };
  const quote = "Change the pair to 2,1.";
  const step = { replace: { quote, find: "1,1", with: "2,1" }, expect: "2 1\n" };
  const blocks = [block, instructions(quote)];
  await call("update_lesson", { id, blocks });
  const experiment = {
    ...(await target(call, trackId, id)),
    baseline: block.expectedOutput,
    steps: [step],
  };
  const check = async (patch: object = {}) =>
    (await call("check_track", { trackId, experiment: { ...experiment, ...patch } }))
      .experimentCheck;
  expect(await other("check_track", { trackId, experiment }, true)).toEqual({ error: "Not found" });
  for (const patch of [{ hash: "0".repeat(64) }, { revision: 1 }, { snapshot: "0".repeat(64) }]) {
    expect(await check(patch)).toMatchObject({ status: "stale", runs: [] });
  }
  for (const replace of [
    { find: "1", with: "2" },
    { find: "1,1", with: "1,1" },
    { find: "1,1", with: "x".repeat(12000) },
    { find: "absent", with: "2" },
    { find: "1,1", with: "2,1", path: "extra.js" },
  ])
    expect(await check({ steps: [{ ...step, replace: { quote, ...replace } }] })).toMatchObject({
      status: "invalid_action",
      step: 1,
      runs: [],
    });
  for (const steps of [
    [{ ...step, reset: "Reset before editing." }],
    [step, { reset: "Reset to the original pair.", expect: block.expectedOutput }],
    [step, step],
    [{ ...step, replace: { ...step.replace, quote: "not in the lesson" } }],
  ])
    expect(await check({ steps })).toMatchObject({ status: "invalid_action", runs: [] });
  expect(await check(await target(call, trackId, id, "ru"))).toMatchObject({
    status: "inconclusive",
    runs: [],
  });
  expect(fake.requests).toHaveLength(0);

  expect(
    await call("check_track", { trackId, experiment, outputCursor: "no" }, true),
  ).toMatchObject({ error: expect.stringMatching(/outputCursor/) });
  fake.result.stdout = block.expectedOutput;
  const sweep = await call("check_track", { trackId });
  expect(sweep).not.toHaveProperty("experimentCheck");
  expect(sweep.outputChecks).toMatchObject({ matched: 1, cached: 0 });
  fake.replies.push({ stdout: "different\n" });
  expect(await check()).toMatchObject({ status: "contradicted", step: 0 });
  fake.replies.push({}, { stdout: "3 1\n" });
  expect(await check()).toMatchObject({ status: "contradicted", step: 1 });
  fake.replies.push({}, { stdout: step.expect, exitCode: 1 });
  expect(await check()).toMatchObject({ status: "contradicted", step: 1 });
  fake.replies.push({}, { stdout: step.expect, stdoutTruncated: true });
  expect(await check()).toMatchObject({
    status: "inconclusive",
    reason: "stdout_truncated",
    step: 1,
  });
  fake.statusAt.set(fake.requests.length + 2, 429);
  expect(await check()).toMatchObject({
    status: "inconclusive",
    reason: "runner_rate_limited",
    retryAfterSeconds: 7,
    step: 1,
  });
  fake.status = 502;
  expect(await check()).toMatchObject({
    status: "inconclusive",
    reason: "runner_unavailable",
    runs: [],
  });
  fake.status = 200;
  fake.replies.push({}, { stdout: step.expect });
  expect(await check()).toMatchObject({ status: "verified", runs: [{ step: 0 }, { step: 1 }] });
  expect((await call("check_track", { trackId })).outputChecks).toMatchObject({
    cached: 1,
    matched: 1,
  });
  expect((await call("get_lesson", { id })).blocks).toEqual(blocks);

  await call("update_track", {
    id: trackId,
    availableLanguages: ["en", "ru"],
    translation: { language: "ru", title: "Вывод", description: "Узнайте, что выведет программа." },
  });
  await call("update_topic", { slug: "output", language: "ru", title: "Вывод" });
  const translate = (text: string) =>
    call("update_lesson", {
      id,
      title: "Наблюдение",
      language: "ru",
      blocks: [instructions(text)],
    });
  const ruQuote = "Замените пару на 2,1.";
  await translate(ruQuote);
  const ru = {
    ...(await target(call, trackId, id, "ru")),
    steps: [{ ...step, replace: { ...step.replace, quote: ruQuote } }],
  };
  expect(await check({ ...ru, steps: [step] })).toMatchObject({
    status: "invalid_action",
    runs: [],
  });
  fake.replies.push({}, { stdout: step.expect });
  expect(await check(ru)).toMatchObject({ status: "verified", language: "ru" });
  fake.beforeReply = async () => {
    fake.beforeReply = undefined;
    await translate("Замените пару на 3,1.");
  };
  fake.replies.push({}, { stdout: step.expect });
  expect(await check(ru)).toMatchObject({ status: "stale" });
  expect(await check(ru)).toMatchObject({ status: "stale", runs: [] });

  const original = await target(call, trackId, id);
  fake.beforeReply = async () => {
    fake.beforeReply = undefined;
    await call("update_lesson", {
      id,
      blocks: [{ ...block, code: "console.log(0)" }, instructions(quote)],
    });
  };
  fake.replies.push({}, { stdout: step.expect });
  expect(await check(original)).toMatchObject({ status: "stale" });
  expect(await check(original)).toMatchObject({ status: "stale", runs: [] });

  // Only the Code explanation is cited. A missing title cannot invalidate that quote.
  await call("update_lesson", { id, blocks: [{ ...block, title: "Pair", explanation: quote }] });
  const lead = (fields: object) =>
    call("update_lesson", {
      id,
      language: "ru",
      title: "Пара",
      blocks: [{ id: "demo", type: "code", ...fields }],
    });
  const reading = () => target(call, trackId, id, "ru", "demo");
  await lead({ title: "Пара" });
  expect(await check(await reading())).toMatchObject({ status: "inconclusive", runs: [] });
  await lead({ explanation: ruQuote });
  fake.replies.push({}, { stdout: step.expect });
  expect(await check({ ...(await reading()), steps: ru.steps })).toMatchObject({
    status: "verified",
  });
}

// Same MCP controls on a dedicated test Engine. Never run submitted source on the host.
export async function experimentServer(host: string) {
  const { info } = await import("../../runner/src/engine.ts");
  const { selectRuntime } = await import("../../runner/src/policy.ts");
  const { proxyServer } = await import("../../runner/src/proxy.ts");
  const { runnerServer } = await import("../../runner/src/server.ts");
  const { listen, close } = await import("../../runner/test/http.ts");
  const runtime = selectRuntime(await info(host));
  const proxy = proxyServer(host, runtime);
  onTestFinished(() => close(proxy));
  const secret = randomUUID();
  const runner = runnerServer(await listen(proxy), runtime, {
    secret,
    perMinute: 60,
    concurrency: 1,
  });
  onTestFinished(() => close(runner));
  const app = await startBuiltServer({
    DATABASE_URL: process.env.DATABASE_URL_TEST,
    NUXT_APP_SECRET: randomUUID(),
    NUXT_RUNNER_SECRET: secret,
    NUXT_RUNNER_URL: await listen(runner),
  });
  onTestFinished(() => app.close());
  return app.origin;
}
