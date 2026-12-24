import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { LessonBlocks, projectReviewLesson } from "../packages/core/src/index";
import { teachingPlan, tracePlan } from "../apps/web/server/mcp/teaching-plan";

const pilot = await readFile("docs/teaching-plan-pilot.md", "utf8");
function programWith(fragment: string) {
  const programs = [...pilot.matchAll(/^```js\n([\s\S]*?)\n```$/gm)].map(([, s]) => s!);
  return programs.find((code) => code.includes(fragment))!;
}
const trackId = "11111111-1111-4111-8111-111111111111";
const audience = "Basic JavaScript functions and arrays. New to Node.";
const base = { trackId, priors: [{ key: "call", audienceQuote: "functions" }] };

function run(input: string, cwd?: string) {
  return execFileSync(
    process.execPath,
    ["--permission", ...(cwd ? ["--allow-fs-read=report.txt"] : []), "--input-type=module"],
    { input, cwd, timeout: 5000, env: { UV_THREADPOOL_SIZE: "1" }, encoding: "utf8" },
  );
}

function contrast(expected: string, shortcut: string) {
  const plan = teachingPlan.parse({
    ...base,
    steps: [{ key: "distinguish", needs: [], contrast: { expected, shortcut } }],
  });
  return tracePlan(plan, { audience }).findings;
}

test("a successful change in code can still leave the observed values identical", () => {
  const example = programWith("new Uint8Array");
  const lengths = example.replace(
    "console.log(first[0])",
    "console.log(first.length, second.length)",
  );
  const copy = (code: string) =>
    code.replace("second = new Uint8Array(bytes)", "second = new Uint8Array(bytes.slice(0))");
  const shared = run(lengths);
  expect(shared).toBe("1 1\n");
  expect(contrast(run(copy(lengths)), shared)).toEqual([
    { code: "same_prediction", key: "distinguish" },
  ]);
  const values = [run(copy(example)), run(example)] as const;
  expect(values).toEqual(["8\n", "9\n"]);
  expect(contrast(...values)).toEqual([]);
});

test("the password contrast reads the same file in both runs without a timing threshold", async () => {
  const cwd = await mkdtemp(join(process.cwd(), ".plan-test-"));
  try {
    await writeFile(join(cwd, "report.txt"), "8");
    const program = programWith("pbkdf2");
    expect(program).toContain('readFile("report.txt"');
    expect(program).toContain("if (busy)");
    const idle = program.replace("busy = true", "busy = false");
    expect(idle).not.toBe(program);
    for (const input of [idle, program]) expect(run(input, cwd)).toMatch(/^8 \d+\n$/);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

// An author identified the necessary moves. Location checks cannot discover
// these premises or infer from a quoted sentence whether it really teaches one.
function project(blocks: unknown[], position = 0) {
  return projectReviewLesson(
    {
      id: "lesson-" + position,
      topicId: "topic",
      language: "ru",
      position,
      revision: 1,
      title: "Когда придёт ответ?",
      terms: [],
      blocks: LessonBlocks.parse(blocks),
    },
    "ru",
  ).reading;
}
const prose = (markdown: string) => ({ id: "explain", type: "theory", markdown });

test("synthetic controls can locate prerequisites even when the same Block gives the answer", () => {
  function inspect(heading: string) {
    const section = pilot.split("### " + heading + " timer control\n")[1]!.split(/^##+ /m)[0]!;
    const markdown = section.replace(/^> ?/gm, "").trim();
    const lesson = project([prose(markdown)]);
    const { ref, fields } = lesson.blocks[0]!;
    function cite(text: string) {
      const start = fields.markdown!.indexOf(text);
      return start < 0 ? undefined : { ref, field: "markdown", start, text };
    }
    // Apply the same declared dependencies to both accounts. A quote cannot establish meaning.
    const steps = [
      { key: "pass", needs: ["call"], at: cite("передать саму функцию другому коду") },
      { key: "schedule", needs: ["pass"], at: cite("просим Node вызвать нашу функцию позже") },
      {
        key: "finish",
        needs: ["schedule"],
        at: cite("Сначала закончится текущая работа") ?? cite("после освобождения стека"),
      },
    ];
    const question = {
      key: "change",
      needs: ["pass", "finish", "call"],
      at: cite("Какая строка появится первой"),
    };
    const plan = teachingPlan.parse({ ...base, steps: [...steps, question] });
    expect(question.at).toBeDefined();
    const { findings } = tracePlan(plan, { audience, lessons: [lesson] });
    return { findings, reading: fields.markdown! };
  }
  expect(inspect("Compressed").findings).toEqual([
    { code: "unlocated", key: "pass" },
    { code: "unlocated", key: "schedule" },
    { code: "missing_premise", key: "schedule", needs: "pass" },
    { code: "missing_premise", key: "finish", needs: "schedule" },
    { code: "missing_premise", key: "change", needs: "pass" },
  ]);
  const worked = inspect("Worked");
  expect(worked.findings).toEqual([]);
  expect(worked.reading).toContain("setTimeout(status, 0)");
  expect(worked.reading).toMatch(
    /Какая строка появится первой[\s\S]*Теперь сначала появится status/,
  );
  expect(worked.reading).toContain("осталась ли в программе просьба отложить вызов");
});

test("the timer and the added direct call can print identical labels on opposite sides of 8", () => {
  const timer = programWith("setTimeout(status, 0)");
  expect(run(timer)).toBe("8\nstatus\n");
  expect(run(timer.replace("setTimeout(status, 0);", "status();"))).toBe("status\n8\n");
  const both = run(timer.replace("setTimeout(status, 0);", "$&\nstatus();"));
  expect(both).toBe("status\n8\nstatus\n");
  expect(contrast(both, "8\nstatus\nstatus\n")).toEqual([]);
});

test("copying the right Quiz option provides no premise for a later inference", () => {
  const prompt = "Переданная функция называется колбэком. Как её называют?";
  const options = [{ text: "Колбэком" }, { text: "Массивом" }];
  const right = options[0]!.text;
  const copied = options.find((o) => prompt.includes(o.text.toLowerCase()))!.text;
  expect(contrast(right, copied)).toEqual([{ code: "same_prediction", key: "distinguish" }]);
  const earlier = project([
    { id: "label", type: "quiz", questions: [{ prompt, options, correctIndex: 0 }] },
  ]);
  const later = project([prose("Какой вызов напечатает первую строку?")], 1);
  const plan = teachingPlan.parse({
    ...base,
    steps: [
      {
        key: "name",
        needs: ["call"],
        at: { ref: earlier.blocks[0]!.ref, field: "questions[0].prompt", start: 0, text: prompt },
      },
      {
        key: "infer",
        needs: ["name"],
        at: { ref: later.blocks[0]!.ref, field: "markdown", start: 0, text: "Какой вызов" },
      },
    ],
  });
  expect(tracePlan(plan, { audience, lessons: [earlier, later] }).findings).toEqual([
    { code: "prompt_as_teaching", key: "infer", needs: "name" },
  ]);
  const limited = tracePlan(plan, { audience, lessons: [later], issues: ["history_limit"] });
  expect(limited.exposureIssues).toEqual(["history_limit"]);
  expect(limited.findings[0]).toEqual({ code: "unlocated", key: "name" });
  expect(limited).not.toHaveProperty("score");
});
