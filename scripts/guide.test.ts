import {
  AuditRubric,
  LessonRubricEntry,
  BlockInput,
  LessonBlockInputs,
  LessonTermInputs,
  NonemptyText,
  TopicObjectives,
  TopicSlug,
  TrackExerciseInput,
  acceptsAnswer,
  checkTrack,
  exerciseV2Issues,
  lessonSizeWarnings,
  trackCheckIssueCodes,
  type TrackCheckIssueCode,
} from "../packages/core/src/index";
import { expect, test } from "vite-plus/test";
import { execFileSync } from "node:child_process";
import { mkdtemp, cp, appendFile, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { checkGuide, buildGuide } from "./guide.mjs";
import guide from "../apps/web/server/mcp/guide.generated.json";
import { registerCatalog } from "../apps/web/server/mcp/catalog";
import type { UserData } from "../apps/web/server/mcp/register";

test("the first 512 characters of MCP instructions carry the complete authoring workflow", async () => {
  const { instructions } = await import("../apps/web/server/mcp/guide");
  const prefix = instructions.slice(0, 512);
  expect(prefix).toMatch(
    /get_guide.*create_track.*upsert_topics.*add_edges.*attach_topics_to_track.*create_lesson.*every Topic.*check_track/i,
  );
  expect(prefix).toMatch(/how many Topics.*ready-to-paste/i);
});

test("committed MCP resources match the guide source", async () => {
  await checkGuide("docs/agent-guide", "apps/web/server/mcp/guide.generated.json");
});

test("the guide or Tool description documents every current check_track issue code", () => {
  const docs = guide.map(({ body }) => body);
  registerCatalog(
    (name, description) => {
      if (name === "check_track") docs.push(description);
    },
    {} as UserData,
    "",
  );
  const documented = new Set(docs.join("\n").split(/\W+/));
  const retired = new Set([
    "theory_too_short",
    "code_explanation_too_short",
    "lesson_too_short",
    "lesson_without_quiz",
    "topic_without_diagram",
  ]);
  expect(
    trackCheckIssueCodes.filter((code) => !retired.has(code) && !documented.has(code)),
  ).toEqual([]);
});

test("the guide and the Track report do not send authors to retired Lesson APIs", () => {
  const descriptions = new Map<string, string>();
  registerCatalog((name, description) => descriptions.set(name, description), {} as UserData, "");
  for (const text of [descriptions.get("check_track"), workflow("lessons-and-blocks")]) {
    expect(text).not.toMatch(
      /exercise_block_not_migrated|exercise_legacy_format|draft_exercise_migration|migrate_lesson_exercises/,
    );
  }
  expect(workflow("lessons-and-blocks")).toContain("create_track_exercise");
});

test("the Lesson workflow links to every worked reference as an MCP resource", () => {
  const lesson = guide.find((section) => section.id === "lessons-and-blocks")!;
  const references = guide.filter((document) => document.id.startsWith("references/"));
  expect(references.map((document) => document.id)).toContain("references/stream-roles-beginner");
  for (const reference of references) expect(lesson.body).toContain(`](${reference.uri})`);
  expect(lesson.body).toContain("resources/read");
  for (const field of [
    "markdown",
    "language",
    "variant",
    "url",
    "questions",
    "correctIndex",
    "solution",
  ])
    expect(lesson.body).toContain("`" + field + "`");
  expect(lesson.body).not.toContain("```json");
});

test("Track planning, Lesson writing and Content Audit use the same editorial standard", () => {
  const uri = "startodel://guide/references/editorial-standard";
  for (const id of [
    "index",
    "build-track-technology",
    "build-track-from-repo",
    "lessons-and-blocks",
    "content-audit",
  ]) {
    expect(workflow(id), id).toContain(`](${uri})`);
  }
});

test("the guide checks teaching steps during a Content Audit without prescribing word targets", () => {
  for (const id of [
    "build-track-technology",
    "build-track-from-repo",
    "lessons-and-blocks",
    "content-audit",
    "references/editorial-standard",
  ]) {
    expect(workflow(id), id).not.toMatch(
      /theory_too_short|code_explanation_too_short|40 words|six words per line/,
    );
  }
  for (const id of ["build-track-technology", "build-track-from-repo"]) {
    expect(workflow(id), id).toMatch(/code_without_trace.*every unfamiliar operation/);
  }
  expect(workflow("content-audit")).toMatch(
    /`gaps`.*essential step.*`clarity`.*`fluff`.*specific problem/,
  );
});

test("the published queue example prints the two lines shown in the editorial standard", () => {
  const standard = workflow("references/editorial-standard");
  const program = /^```js\n([\s\S]*?)\n```$/m.exec(standard)?.[1];
  const output = /^```text\n([\s\S]*?)\n```$/m.exec(standard)?.[1];
  if (!program || !output) throw new Error("Missing queue program or expected output");
  const actual = execFileSync(process.execPath, ["--permission", "--input-type=module"], {
    input: program,
    env: {},
    encoding: "utf8",
    timeout: 2000,
  });
  expect(actual.trimEnd()).toBe(output);
  expect(output.split("\n")).toEqual(["true 6", "false 12"]);
});

test("the editorial Quiz explains each answer and gives feedback on every misconception", () => {
  const standard = workflow("references/editorial-standard");
  const example = /^```json\n([\s\S]*?)\n```$/m.exec(standard)?.[1];
  if (!example) throw new Error("Missing editorial Quiz");
  const quiz = BlockInput.parse(JSON.parse(example));
  if (quiz.type !== "quiz") throw new Error("Expected an editorial Quiz");
  expect(quiz.questions).toHaveLength(2);
  for (const { options, correctIndex, explanation } of quiz.questions) {
    expect(explanation).toBeTruthy();
    const wrong = options.filter((_, index) => index !== correctIndex);
    for (const option of wrong) expect(option.feedback, option.text).toBeTruthy();
    expect(new Set(wrong.map((option) => option.feedback)).size).toBe(wrong.length);
  }
});

test("every Exercise quality example is a warning-free Track Exercise body", () => {
  const examples = [
    ...workflow("references/exercise-quality").matchAll(/^```json\n([\s\S]*?)\n```$/gm),
  ].map(([, json]) => JSON.parse(json) as Record<string, unknown>);
  expect(examples.map((example) => example.kind)).toEqual(["write", "order", "answer", "explain"]);
  const bodies = examples.map((example) => TrackExerciseInput.shape.body.parse(example));
  for (const body of bodies) expect(exerciseV2Issues(body)).toEqual([]);
  const [order, answer, explain] = [examples[1]!, examples[2]!, examples[3]!];
  for (const example of [order, answer, explain]) {
    expect(example).not.toHaveProperty("runtime");
    expect(example).not.toHaveProperty("command");
    expect(example).not.toHaveProperty("files");
    expect(example).not.toHaveProperty("checks");
    expect(example.statement).toMatchObject({ examples: [] });
  }
  const items = order.items as { id: string }[];
  const ids = items.map((item) => item.id);
  expect(ids).toEqual(["marathon", "salamis", "delian", "peloponnesian"]);
  expect(ids.slice().sort()).not.toEqual(ids);
  expect(items.every((item) => !/^\d+$/.test(item.id))).toBe(true);
  expect(order).not.toHaveProperty("correctOrder");
  expect(answer).toMatchObject({ mode: "number", value: 2.5, tolerance: 0.05 });
  expect(JSON.stringify(answer.statement)).toMatch(/milliseconds/);
  expect(answer).not.toHaveProperty("acceptedAnswers");
  const number = bodies[2];
  if (!number || !("kind" in number) || number.kind !== "answer")
    throw new Error("Expected a numeric answer");
  for (const input of ["2.45", "2.5", "2.55", "2,5"])
    expect(acceptsAnswer(number, input)).toBe(true);
  for (const input of ["2.44", "2.56", "2.5 ms"]) expect(acceptsAnswer(number, input)).toBe(false);
  expect(explain.rubric).toHaveLength(3);
  const lessonId = "lesson";
  const report = checkTrack({
    topics: ["practice"],
    edges: [],
    topicsContent: [
      {
        topicId: "topic",
        slug: "practice",
        lessons: [
          {
            id: lessonId,
            title: "Practice",
            blocks: [{ type: "theory", id: "idea", markdown: "Use the idea on a new case." }],
          },
        ],
      },
    ],
    exercises: bodies.map((body, index) => ({
      id: "exercise-" + index,
      body,
      unlockedBy: [lessonId],
      relatedLessons: [lessonId],
    })),
  });
  expect(report.issues.filter((issue) => issue.code.startsWith("exercise_"))).toEqual([]);
});

test("every worked reference payload passes its content write schema", () => {
  for (const { id, body } of guide.filter((document) => document.id.startsWith("references/"))) {
    const fences = [...body.matchAll(/^```json\n([\s\S]*?)\n```$/gm)];
    if (id !== "references/roadmap-skeleton") expect(fences.length, id).toBeGreaterThan(0);
    for (const [, json] of fences) {
      const payload = JSON.parse(json);
      if (id === "references/flagship-standard") {
        const schema = "lessonId" in payload ? LessonRubricEntry : AuditRubric;
        expect(() => schema.parse(payload)).not.toThrow();
        continue;
      }
      if (payload.objectives) {
        TopicSlug.parse(payload.slug);
        NonemptyText.parse(payload.title);
        NonemptyText.parse(payload.summary);
        TopicObjectives.min(3).max(6).parse(payload.objectives);
        continue;
      }
      if (payload.type === "exercise") {
        expect(() => TrackExerciseInput.shape.body.parse(payload), id).not.toThrow();
        continue;
      }
      if (payload.type) {
        expect(() => BlockInput.parse(payload), id).not.toThrow();
        continue;
      }
      if (!Array.isArray(payload)) {
        NonemptyText.parse(payload.title);
        LessonTermInputs.parse(payload.terms);
      }
      const blocks = LessonBlockInputs.parse(payload.blocks ?? payload);
      expect(lessonSizeWarnings(blocks), id).toEqual([]);
      for (const block of blocks) {
        if (block.type !== "code" || !block.runnable) continue;
        for (const file of block.files ?? [block])
          expect(file.notes?.length, id).toBeGreaterThan(0);
      }
      const last = blocks.at(-1);
      const tip = last?.type === "theory" ? blocks.at(-2) : last;
      expect(tip, id).toMatchObject({ type: "callout", variant: "tip" });
    }
  }
});

const lessonQualityCodes = new Set<TrackCheckIssueCode>([
  "block_too_many_new_terms",
  "teaching_forward_reference",
  "code_without_trace",
  "code_retold_in_following_theory",
  "run_instruction_in_prose",
  "prediction_in_prose",
  "predict_output_without_prediction",
  "prediction_mode_conflict",
  "code_not_runnable_when_runtime_available",
]);

test.each([
  ["stream-roles-beginner", 2],
  ["array-reduce-beginner", 1],
  ["browser-tasks", 1],
] as const)(
  "%s teaches each complete reference Lesson without quality warnings",
  async (slug, count) => {
    const source = await readFile(`docs/agent-guide/references/${slug}.md`, "utf8");
    const lessons = [...source.matchAll(/^```json\n([\s\S]*?)\n```$/gm)].map(([, json]) => {
      const payload = JSON.parse(json);
      const blocks = LessonBlockInputs.parse(payload.blocks ?? payload);
      const terms = LessonTermInputs.parse(payload.terms ?? []);
      const title = payload.title ?? slug;
      return {
        id: title,
        title,
        blocks: blocks.map((block, i) => ({ id: `block-${i + 1}`, ...block })),
        terms: terms.map((term) => ({ id: term.term, ...term })),
      };
    });
    expect(lessons).toHaveLength(count);
    const { issues } = checkTrack({
      topics: [slug],
      edges: [],
      topicsContent: [{ slug, topicId: slug, lessons }],
    });
    expect(issues.filter((issue) => lessonQualityCodes.has(issue.code))).toEqual([]);
  },
);

test("the MCP guide index explains how to read resources", () => {
  const index = workflow("index");
  expect(index).toContain("resources/read");
  expect(index).not.toMatch(/installable skills|copy.*folder|recursively/i);
});

test("changing a guide section makes the generated resource stale until rebuilt", async () => {
  const root = await mkdtemp(join(process.cwd(), ".guide-test-"));
  try {
    const source = join(root, "guide");
    const output = join(root, "guide.json");
    await cp("docs/agent-guide", source, { recursive: true });
    await buildGuide(source, output);
    await checkGuide(source, output);
    await appendFile(join(source, "references/browser-tasks.md"), "\nA second example.\n");
    await expect(checkGuide(source, output)).rejects.toThrow("stale");
    await buildGuide(source, output);
    await checkGuide(source, output);
    await appendFile(join(source, "09-review-loop.md"), "\nRead the learner’s evidence.\n");
    await expect(checkGuide(source, output)).rejects.toThrow("stale");
    await buildGuide(source, output);
    await checkGuide(source, output);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("a guide can omit references until a workflow links to one", async () => {
  const source = await mkdtemp(join(process.cwd(), ".guide-test-"));
  try {
    const section = join(source, "01-platform.md");
    const output = join(source, "guide.json");
    await cp("docs/agent-guide/01-platform.md", section);
    await buildGuide(source, output);
    await appendFile(section, "\n[Example](references/example.md)\n");
    await expect(buildGuide(source, output)).rejects.toThrow(
      "Unknown guide link references/example.md",
    );
  } finally {
    await rm(source, { recursive: true, force: true });
  }
});

function workflow(id: string) {
  const section = guide.find((entry) => entry.id === id);
  if (!section) throw new Error("Missing workflow " + id);
  return section.body;
}

test("first steps do not gate the learner on a questionnaire", () => {
  const onboarding = workflow("first-steps");
  expect(onboarding).toContain("does not gate the learner on a questionnaire");
  expect(onboarding).toContain("ready-made Public Track");
  expect(onboarding).toContain("accepted when a Track is published");
});

test("personalization sets depth and pace while preserving the requested technology and foundations", () => {
  const rules = workflow("rules");
  expect(rules).toMatch(/`get_profile`.*stored Profile fields.*already know/i);
  for (const detail of [
    "stack",
    "experience",
    "current project",
    "preferred language",
    "starting Topic",
    "depth",
    "pace",
    "prerequisites",
    "examples",
  ])
    expect(rules).toContain(detail);
  expect(rules).toMatch(/uncertain.*confirm/i);
  expect(rules).toMatch(/analogy.*project|project.*analogy/i);
  for (const body of [rules, workflow("build-track-technology")]) {
    expect(body).toMatch(/from scratch.*foundations/i);
    expect(body).toMatch(
      /leave out another framework’s code, (?:terms|terminology).*side-by-side comparisons.*unless the learner explicitly asks.*compar/i,
    );
  }
  for (const id of ["build-track-technology", "build-track-from-repo"]) {
    expect(workflow(id)).toMatch(/comparison mode.{0,50}only when the learner explicitly asks/i);
  }
});

test("several Block edits prefer edit_lesson_blocks and stay atomic", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(/prefer `edit_lesson_blocks`/);
  expect(lesson).toMatch(/apply together or not at all/);
  expect(lesson).toMatch(/at most 50/);
  expect(lesson).toMatch(/zero-based index/);
  expect(lesson).toMatch(/`Op 1`/);
  expect(lesson).toMatch(/same warnings as `update_lesson`/);
  expect(lesson).toMatch(/`patch`/);
  expect(lesson).toMatch(/questions\[1\]\.options\[2\]/);
  expect(lesson).toMatch(/textChars/);
  expect(lesson).toMatch(/codeChars/);
});

test("splitting a Lesson uses afterLessonId or move_lesson and keeps ids", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(/`afterLessonId`/);
  expect(lesson).toMatch(/`null` does not mean the first position/);
  expect(lesson).toMatch(/`move_lesson`/);
  expect(lesson).toMatch(/omit it to move the Lesson to the start/);
  expect(lesson).toMatch(/zero-based `position`/);
  expect(lesson).toMatch(/keeps its id and progress|id and progress stay/i);
});

test("get_track_content reads a Track and check_track warns on quiz quality", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(/`get_track_content`/);
  expect(lesson).toMatch(/topicSlugs/);
  expect(lesson).toMatch(/blockTypes/);
  expect(lesson).toMatch(/nextCursor/);
  expect(workflow("build-track-technology")).toMatch(/1\.3 times the average distractor/);
  expect(workflow("build-track-technology")).toMatch(/`get_track_content`/);
  expect(workflow("build-track-from-repo")).toMatch(/duplicate or near-duplicate Quiz question/);
  expect(workflow("build-track-from-repo")).toMatch(/`get_track_content`/);
});

test("Topic authors and auditors distinguish the summary from the outcomes", () => {
  for (const id of ["build-track-technology", "build-track-from-repo", "rules", "content-audit"]) {
    const body = workflow(id);
    expect(body).toMatch(/summary.{0,70}one short plain-text sentence/i);
    expect(body).toMatch(/problem.{0,60}mental model/i);
    expect(body).toMatch(/3–6.{0,45}(verifiable|observable) outcomes/i);
    expect(body).toMatch(/without repeating the summary/i);
  }
});

test("the guide explains the 2–6 Lesson recommendation and the empty Topic error", () => {
  for (const id of ["build-track-technology", "build-track-from-repo", "rules"]) {
    const body = workflow(id);
    expect(body).toContain("2–6 Lessons");
    expect(body).toMatch(/no Lessons/);
    expect(body).not.toMatch(/topic_lesson_count/);
  }
  expect(workflow("build-track-technology")).toMatch(/does not also warn about that count/);
  expect(workflow("rules")).toMatch(/that warning does not block publishing/);
});

test("building or editing a Track calls check_track before publishing", () => {
  for (const id of ["build-track-technology", "build-track-from-repo"]) {
    const body = workflow(id);
    expect(body).toMatch(/`check_track`/);
    expect(body).toMatch(/cannot judge meaning, only structure/);
    expect(body).toMatch(/fix every warning or justify/i);
    expect(body).toMatch(/before publishing/i);
    expect(body).toMatch(/blocked while any issue is an error/i);
    expect(body).toMatch(/Topic with no Lessons/);
  }
  expect(workflow("build-track-technology")).toMatch(
    /after you build or edit the Track, call `check_track`/i,
  );
  expect(workflow("rules")).toMatch(/before making a Track public, call `check_track`/i);
});

test("Track design and Lesson writing require checked primary sources before authoring", () => {
  for (const id of ["build-track-technology", "lessons-and-blocks"]) {
    const body = workflow(id);
    expect(body).toMatch(/before (designing|writing).*own web and repository tools/i);
    expect(body).toMatch(/current.*primary source/i);
    expect(body).toMatch(/version or date/i);
  }
  expect(workflow("build-track-technology")).toContain("Track Sources");
  expect(workflow("lessons-and-blocks")).toMatch(
    /Link Block to a primary documentation section.*note gives the learner a task/s,
  );
  expect(workflow("build-track-from-repo")).toMatch(/revision.*permalink/is);
});

test("Track modes lead to different demonstrations of understanding", () => {
  const plan = workflow("build-track-technology");
  expect(plan).toMatch(
    /Comparison mode.*mental model.*architecture.*tradeoffs.*decision criteria.*scenario.*Quiz/is,
  );
  expect(plan).toMatch(
    /Deep-dive mode.*observable behavior.*mechanism.*beginner.*production failure only for an intermediate or senior audience.*Exercise/is,
  );
  expect(workflow("build-track-from-repo")).toMatch(/comparison mode.*deep-dive mode/i);
});

test("a complete Lesson explains, demonstrates, cautions, cites and tests transfer", () => {
  const lesson = workflow("lessons-and-blocks");
  for (const criterion of [
    /mechanism/i,
    /minimal runnable or traceable example/i,
    /practical `tip` Callout/,
    /`production`/,
    /`gotcha`/,
    /`tip`/,
    /primary source/i,
    /Quiz questions about what this Lesson taught/i,
    /transfer Exercise/i,
    /stable IDs/i,
    /read the Lesson back/i,
  ])
    expect(lesson).toMatch(criterion);
});

test("Track workflows continue through every Topic and explain how to resume", () => {
  for (const id of ["build-track-technology", "build-track-from-repo", "lessons-and-blocks"]) {
    const body = workflow(id);
    expect(body).toMatch(/every Topic in Track order/i);
    expect(body).toContain("`authoring.emptyTopics` is 0");
  }
  const plan = workflow("build-track-technology");
  expect(plan).toMatch(/pause here only if the learner explicitly asks to review the outline/i);
  expect(plan).toMatch(/finish.*run `check_track` and `get_track_graph`.*fix every error/i);
  expect(plan).toContain("N of M Topics still have no Lessons");
  expect(plan).toContain(
    "Continue building the Track <slug> with get_guide. Write Lessons for the remaining Topics: <slugs>, then run check_track.",
  );
});

test("the Lesson contract teaches the idea and example before assessing it", () => {
  const lesson = workflow("lessons-and-blocks");
  const contract = lesson.split("## Lesson contract")[1].split("## Lesson Terms")[0];
  expect([...contract.matchAll(/^\d+\. \*\*(.*?)\.\*\*/gm)].map((match) => match[1])).toEqual([
    "Problem",
    "Predict",
    "Smallest example",
    "Trace",
    "Name the idea",
    "Practice",
  ]);
  expect(contract).toMatch(/previous Lesson.*Track’s goal/);
  expect(contract).toMatch(/at most three things.*Trace each one/);
  expect(contract).toMatch(/inside the Code Block.*`explanation`.*`notes`/);
  expect(contract).toMatch(/2 to 4 Quiz questions.*scenario.*practical `tip`/);
  expect(contract).toMatch(/If the tip already.*different case, stop there/);
  expect(contract).toMatch(/next Lesson only if/i);
  expect(workflow("content-audit")).toMatch(/Hide the worked example.*nearby case/);
  expect(workflow("content-audit")).toMatch(
    /list of filenames, outputs or labels.*`yellow`.*not `green`/,
  );
  expect(lesson).toMatch(/Explain every unfamiliar operation and connect it to its effect/);
  expect(lesson).toMatch(/all citations and background reading in Track Sources/);
});

test("a Lesson teaches one concept inside the recommended size", () => {
  for (const id of ["lessons-and-blocks", "rules"]) {
    const body = workflow(id);
    expect(body).toMatch(/one concept per Lesson/i);
    expect(body).toMatch(/5–10 minutes/);
    expect(body).toMatch(/2 to 4 Quiz questions/);
    expect(body).toMatch(/2–6 Lessons/);
    expect(body).toMatch(
      /12 Blocks, 6000 characters of learner-facing text, 6000 characters of code and 3 Code Blocks/,
    );
    expect(body).toMatch(/at most one new idea and one new term per Block/i);
    expect(body).toMatch(/one-line stubs/i);
  }
  expect(workflow("lessons-and-blocks")).toMatch(/schema still accepts up to 200 Blocks/i);
  expect(workflow("lessons-and-blocks")).toMatch(/size warning does not block the save/i);
  expect(workflow("build-track-technology")).toMatch(
    /12 Blocks, 6000 characters of learner-facing text, 6000 characters of code, or 3 Code Blocks/,
  );
});

test("the beginner receipt Lesson asks about the running amounts on the visible program", () => {
  const example = workflow("references/array-reduce-beginner");
  const { blocks } = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(example)![1]);
  expect(blocks.map((block: { type: string }) => block.type)).toEqual([
    "theory",
    "code",
    "theory",
    "quiz",
    "callout",
    "theory",
  ]);
  expect(blocks[1].prediction).toContain("after each item");
  expect(blocks[1].notes).toMatchObject([
    { line: 1 },
    { from: 2, to: 3, text: expect.stringMatching(/3.*5.*8/) },
    { from: 4, to: 5, text: expect.stringContaining("`8`") },
  ]);
  expect(blocks[2].markdown).toContain("accumulator");
  expect(blocks[4].variant).toBe("tip");
});

test("the program is visible before a prediction and caveats match the Track Audience", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(/unscored Prediction.*`prediction`.*runnable Code Block/i);
  expect(lesson).toContain("Skip and just run");
  expect(lesson).toContain("prediction_in_prose");
  expect(lesson).toMatch(/Reserve `predict` for checked practice.*`readonly`/);
  expect(lesson).toMatch(/runnable: true.*runtime: "node-26"/);
  expect(lesson).toMatch(/omit local setup and run instructions/i);
  expect(lesson).toMatch(/2 to 8.*files.*entry/);
  expect(lesson).toMatch(/12,000.*50,000/);
  for (const id of ["platform", "rules", "lessons-and-blocks"]) {
    expect(workflow(id)).not.toMatch(/before (?:its|the) first code/i);
  }
  expect(lesson).toMatch(
    /deeper internals.*`production` or `gotcha` Callouts.*Track Audience naming intermediate or senior learners/,
  );
  expect(lesson).toContain("Beginners get `tip` Callouts");
  expect(lesson).toMatch(/non-obvious condition.*detect or address/i);
  expect(lesson).toMatch(
    /never put prediction questions, Quiz prompts or Exercise prompts in a Callout/i,
  );
});

test("authors can label major Blocks for the sticky Lesson contents sidebar", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(
    /sticky Lesson contents sidebar.*short.*`title`.*major.*Theory and Callout/i,
  );
  expect(lesson).toMatch(/filename.*Code Block.*timers\.cjs/i);
  expect(lesson).toMatch(/optional.*120 characters/i);
  expect(lesson).toMatch(/falls back.*body.*code explanation.*first line of code/i);
  expect(lesson).toMatch(/Quiz.*question count.*ignores.*`title`/i);
});

test("Lesson prose defines terms and adapts citations and tone to learner experience", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(/jargon.*plain language.*first use/i);
  expect(lesson).toMatch(/Markdown link.*publisher.*title/i);
  expect(lesson).toMatch(/background reading.*Track Sources/i);
  expect(lesson).toMatch(/unlinked parenthetical/i);
  expect(lesson).toMatch(/confident learners.*colleague at a whiteboard/i);
  expect(lesson).toMatch(/short, direct sentences/i);
  expect(lesson).toMatch(/filler.*stock introductions.*em dashes/i);
  expect(workflow("rules")).toMatch(/every Lesson.*jargon.*first use/i);
});

test("agents agree on Available Languages, write Translations, and refresh them after an original edit", () => {
  for (const id of [
    "build-track-technology",
    "build-track-from-repo",
    "lessons-and-blocks",
    "rules",
  ]) {
    const body = workflow(id);
    expect(body).toMatch(/Primary Language/);
    expect(body).toMatch(/other Translation Language/);
    expect(body).toMatch(/Decide with the learner/);
    expect(body).toMatch(/`availableLanguages`/);
    expect(body).toMatch(/`update_track`/);
    expect(body).toMatch(/`translation`/);
    expect(body).toMatch(/`update_topic`/);
    expect(body).toMatch(/`update_lesson`/);
    expect(body).toMatch(/`edit_lesson_blocks`/);
    expect(body).toMatch(/The app never translates/);
    expect(body).toMatch(/code, identifiers and technical terms/);
    expect(body).toMatch(/original Block id/);
    expect(body).toMatch(/Quiz option order/);
    expect(body).toMatch(/Change structure only on the original/);
    expect(body).toMatch(/`get_translation_status`/);
    expect(body).toMatch(/`check_track`/);
    expect(body).toMatch(/Stale Translation/);
    expect(body).toMatch(/missing Translation/);
    expect(body).toMatch(/records the current revision for the whole Translation/);
    expect(body).not.toMatch(/\btranslation_missing\b|\btranslation_stale\b/);
  }
  expect(workflow("platform")).toMatch(/The app never translates/);
  expect(workflow("platform")).toMatch(/only after you and the learner agree/);
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(/`untranslatedBlockIds`/);
  expect(lesson).toMatch(/`link\.url`/);
  expect(lesson).toMatch(/`video\.url`/);
  expect(lesson).toMatch(/`callout\.variant`/);
  expect(lesson).toMatch(/`blocks\.9\.url`/);
  expect(lesson).toMatch(/`blocks\.10\.variant`/);
  expect(lesson).toMatch(/"variant": "tip"/);
  expect(lesson).toMatch(/Translate Comparison side titles and both passages .* for text/);
  expect(lesson).toMatch(/For a recognized code language keep both snippets unchanged/);
  expect(lesson).toMatch(/omit `labels`.*`beforeTitle` and `afterTitle`/);
  expect(lesson).toMatch(/Those gaps are not warnings from `check_track`/);
});

test("free-text assessment uses the learner's level, quoted evidence and the Mastery rubric", () => {
  for (const id of ["grill-session", "review-loop"]) {
    const body = workflow(id);
    expect(body).toMatch(/recall.*application.*explanation/i);
    expect(body).toMatch(/quote.*answer/i);
  }
  expect(workflow("rules")).toMatch(/Mastery 3.*mechanism.*4.*internals/i);
  expect(workflow("grill-session")).toMatch(/upper edge/i);
  expect(workflow("grill-session")).toMatch(/confident wrong answer as a misconception/i);
  expect(workflow("review-loop")).toMatch(
    /repair that misconception before introducing a new idea/i,
  );
  expect(workflow("rules")).toMatch(/confident wrong answer as a misconception/i);
});

test("the README describes MCP capabilities without a fixed Tool count", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const description = readme.split("\n").find((line) => line.startsWith("- **MCP server**"));
  expect(description).toContain("Tools");
  expect(description).not.toMatch(/\b\d+ (?:MCP )?Tools\b/i);
});
