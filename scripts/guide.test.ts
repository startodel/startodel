import {
  AuditRubric,
  ProbeWrite,
  LessonRubricEntry,
  BlockInput,
  BoardAgentBatch,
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
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, cp, appendFile, rm, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { checkGuide, buildGuide } from "./guide.mjs";
import guide from "../apps/web/server/mcp/guide.generated.json";
import { teachingPlan } from "../apps/web/server/mcp/teaching-plan";
import { registerCatalog } from "../apps/web/server/mcp/catalog";
import type { UserData } from "../apps/web/server/mcp/register";

test("the first 512 characters of MCP instructions carry the complete authoring workflow", async () => {
  const { instructions } = await import("../apps/web/server/mcp/guide");
  const prefix = instructions.slice(0, 512);
  expect(prefix).toMatch(
    /get_guide.*create_track.*upsert_topics.*add_edges.*attach_topics_to_track.*create_lesson.*every Topic.*check_track/i,
  );
  expect(prefix).toMatch(/Boards.*read_guide.*name: "boards"/);
  expect(prefix).toMatch(/get_guide.*mode: "author".*phase: "edit"/);
  expect(instructions).toContain("due ReviewItems");
  expect(prefix).toContain("one observable outcome per Lesson");
  expect(prefix).toMatch(/teaching-plan.*check_teaching_plan.*create_lesson/);
  expect(prefix).toContain("teaching-review");
  expect(prefix).toMatch(/how many Topics.*ready-to-paste/i);
});

test("committed MCP resources match the guide source", async () => {
  await checkGuide("docs/agent-guide", "apps/web/server/mcp/guide.generated.json");
});

test("the teaching plan distinguishes citation from an unexposed transfer question", () => {
  const plan = guide.find(({ id }) => id === "references/teaching-plan")!.body;
  expect(plan).toContain('side: "before"');
  expect(plan).toMatch(/same Block[\s\S]*new transfer question/);
  expect(plan).toMatch(/teaching-review[\s\S]*get_probe_packet/);
  expect(plan).toMatch(/get_track[\s\S]*learner\.audience[\s\S]*admin\.audienceLanguage/);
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

test("each worked reference is linked from the relevant Lesson or Board workflow", () => {
  const lesson = guide.find((section) => section.id === "lessons-and-blocks")!;
  const references = guide.filter((document) => document.id.startsWith("references/"));
  expect(references.map((document) => document.id)).toContain("references/stream-roles-beginner");
  for (const reference of references)
    expect(
      reference.id === "references/board-operations" ? workflow("boards") : lesson.body,
    ).toContain(`](${reference.uri})`);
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
  const actual = exampleOutput(program);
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
    const fences = [...body.matchAll(/^(`{3,})json\n([\s\S]*?)\n\1$/gm)];
    if (id !== "references/roadmap-skeleton") expect(fences.length, id).toBeGreaterThan(0);
    for (const [, , json] of fences) {
      const payload = JSON.parse(json);
      if (id === "references/board-operations") {
        const { boardId, ...batch } = payload;
        expect(boardId).toBeTypeOf("string");
        BoardAgentBatch.parse(batch);
        continue;
      }
      if (id === "references/teaching-plan") {
        teachingPlan.parse(payload);
        continue;
      }
      if (id === "references/teaching-review") {
        expect(ProbeWrite.parse(payload).batch.operation).toBe("propose");
        continue;
      }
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
      expect(blocks.length, id).toBeGreaterThan(0);
      expect(blocks, id).not.toContainEqual(expect.objectContaining({ type: "exercise" }));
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

test("Lesson guidance covers evidence and transfer without assigning a closing sequence", () => {
  const lesson = workflow("lessons-and-blocks");
  for (const criterion of [
    /mechanism/i,
    /minimal runnable or traceable example/i,
    /No required Theory opening/,
    /`production`/,
    /`gotcha`/,
    /`tip`/,
    /primary source/i,
    /without answer choices/i,
    /A Lesson stands alone without an Exercise/,
    /independent, optional task in a fresh context/,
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
    "Continue building the Track <slug> with get_guide. Write Lessons for the remaining Topics: <slugs>. Reconcile the full outcome map, audit and repair the sequence, then run check_track.",
  );
});

test("authors and reviewers use one outcome and a visible explanation without a Block template", () => {
  for (const id of ["platform", "rules", "lessons-and-blocks"]) {
    const body = workflow(id);
    expect(body, id).toContain("one observable outcome");
    expect(body, id).toContain("Lesson feed");
    expect(body, id).toContain("without answer choices");
    expect(body, id).not.toMatch(/2 to 4 Quiz questions|one practical tip|follow the Quiz with/i);
    for (const mode of ["run-only", "edit-code", "predict-output"])
      expect(body, id).toContain(mode);
  }
  const lesson = workflow("lessons-and-blocks");
  for (const form of [
    "Walkthrough",
    "Visual model",
    "Comparison",
    "Debug or experiment",
    "Practice first",
  ])
    expect(lesson).toContain(form);
  expect(lesson).toContain("Only `predict-output` needs a Prediction");
  expect(lesson).toMatch(/Explain every unfamiliar operation and connect it to its effect/);
  expect(lesson).toMatch(/all citations and background reading in Track Sources/);
});

test("whole-Track review challenges every Lesson and revisits downstream effects", () => {
  for (const id of ["build-track-technology", "rebuild-track"]) {
    expect(workflow(id), id).toContain("outcome-to-evidence map");
    expect(workflow(id), id).toContain("startodel://guide/references/lesson-design");
  }
  const rebuild = workflow("rebuild-track");
  expect(rebuild).toContain("expectedRevision");
  expect(rebuild).toContain("Repeat the repair cycle");
  const audit = workflow("content-audit");
  expect(audit).toContain('exclude: ["solutions"]');
  expect(audit).toMatch(/still returns options, Code Notes/);
  for (const chapter of [audit, rebuild, workflow("lessons-and-blocks")])
    expect(chapter).toContain("get_lesson_review_view");
  for (const tool of [
    "record_probe_validity",
    "get_probe_validity",
    "get_probe_packet",
    "record_probe_evidence",
    "get_probe_evidence",
  ]) {
    expect(audit).toContain(tool);
    expect(rebuild).toContain(tool);
  }
  expect(audit).toContain("Partial packets support observations about what is shown only");
  expect(audit).toContain("admin.partial");
  expect(audit).toContain("admin.snapshot");
  expect(audit).toMatch(/Without answer choices.*condition.*reason/);
  expect(audit).toMatch(/first confusing phrase or Block transition/);
  for (const chapter of ["build-track-technology", "rules", "rebuild-track", "content-audit"])
    expect(workflow(chapter), chapter).toContain("record_lesson_rubrics");
  expect(audit).toMatch(/five ratings.*including 4 and 5.*distinct .*comment/);
  expect(audit).toContain("`rubricHash` to `hash`");
  expect(audit).toContain("`rubricScope` is `original`");
  expect(audit).toMatch(/Below 4.*correction/);
  expect(audit).toMatch(/later Lessons.*indirect dependent Topics/);
  expect(audit).toMatch(/matching snapshot.*green Block, Exercise and subject audits/);
  expect(audit).toContain("lessonStructure");
  expect(audit).not.toMatch(/lesson_flow.*include the five ratings/);
  expect(audit).toContain("editorial judgment, not measured comprehension");
  expect(audit).not.toMatch(/six beats/);
  const rubric = workflow("references/flagship-standard");
  for (const axis of ["accuracy", "clarity", "practice", "pacing", "style"])
    expect(rubric).toContain("| " + axis);
  expect(rubric).toContain("Never average away weak clarity or pacing");
  expect(rubric).toContain("Never choose 5 to reach a tier");
});

test("the guide separates the flagship rubric gate, action preview and verification", () => {
  for (const id of ["content-audit", "references/flagship-standard"]) {
    const body = workflow(id);
    for (const field of [
      "flagship_needs_rubrics",
      "editorial.lessonCounts",
      "editorial.trackStatus",
      "editorial.issues",
      "nextActions",
      "totalActionCount",
    ])
      expect(body, id).toContain(field);
    expect(body, id).toMatch(/flagship_needs_rubrics.*94/);
    expect(body, id).toMatch(/weak.*subset of .*current/);
    expect(body, id).toMatch(/nextActions.*20.*totalActionCount/);
  }
  const rubric = workflow("references/flagship-standard");
  expect(rubric).toMatch(/Every axis at both scopes.*4 .*strong/);
  expect(rubric).toMatch(/A 5 gives no bonus/);
  for (const id of [
    "rules",
    "content-audit",
    "lessons-and-blocks",
    "references/flagship-standard",
  ]) {
    const body = workflow(id);
    expect(body, id).toContain("start_track_verification");
    expect(body, id).toContain("get_track_verification");
    expect(body, id).toContain("starts no verification");
    expect(body, id).not.toMatch(/Only the Owner’s `check_track` call verifies/);
  }
});

test("guidance sizes Lessons by understanding, not the historical format thresholds", () => {
  for (const id of ["lessons-and-blocks", "rules"]) {
    const body = workflow(id);
    expect(body).toMatch(/one concept per Lesson/i);
    expect(body).toMatch(/2–6 Lessons/);
    expect(body).toMatch(/causal step|why each new step follows/i);
    expect(body).toMatch(/do not cut or pad|do not pad or compress/i);
    expect(body).toMatch(/one-line stubs/i);
  }
  expect(workflow("lessons-and-blocks")).toMatch(/schema still accepts up to 200 Blocks/i);
  expect(workflow("lessons-and-blocks")).toMatch(/size warning does not block the save/i);
  expect(workflow("build-track-technology")).toMatch(/advisories are reported, not scored/i);
});

function exampleOutput(source: string) {
  return execFileSync(process.execPath, ["--permission", "--input-type=module"], {
    input: source,
    env: {},
    encoding: "utf8",
    timeout: 2000,
  });
}

function referenceExamples(slug: string) {
  const text = workflow("references/" + slug);
  return [...text.matchAll(/^```json\n([\s\S]*?)\n```$/gm)].map(([, json]) => JSON.parse(json));
}

test("the timer Checks distinguish an early increment from a delayed one", async () => {
  const task = referenceExamples("level-pair").find((entry) => entry.kind === "fix");
  const body = TrackExerciseInput.shape.body.parse(task);
  if (!("kind" in body) || body.kind !== "fix") throw new Error("Missing timer Exercise");
  expect(exerciseV2Issues(body)).toEqual([]);
  const cwd = await mkdtemp(join(process.cwd(), ".guide-timer-"));
  try {
    const suites = body.files.filter((file) => file.role === "test" || file.role === "hiddenTest");
    for (const file of suites) await writeFile(join(cwd, file.path), file.content);
    const run = async (content: string) => {
      await writeFile(join(cwd, "main.cjs"), content);
      const result = spawnSync(
        process.execPath,
        [
          "--permission",
          "--allow-fs-read=.",
          "--test",
          "--test-isolation=none",
          "--test-reporter=tap",
          ...suites.map((file) => file.path),
        ],
        { cwd, env: {}, encoding: "utf8", timeout: 2000 },
      );
      if (result.error) throw result.error;
      return result.stdout;
    };
    const starter = body.files.find((file) => file.role === "starter")!;
    const solution = body.files.find((file) => file.role === "solution")!;
    expect(await run(starter.content)).toMatch(/not ok \d+ - updated/);
    const early = await run(`module.exports = (increment, save) => {
      const count = increment();
      setTimeout(() => save(count), 0);
    };`);
    expect(early).toMatch(/not ok \d+ - updated/);
    expect(early).toContain("ERR_ASSERTION");
    const constant = await run(`module.exports = (increment, save) => {
      setTimeout(() => { increment(); save(1); }, 0);
    };`);
    expect(constant).toMatch(/not ok \d+ - arrivals/);
    expect(await run(solution.content)).toMatch(/# pass 2\n# fail 0/);
    const output = execFileSync(process.execPath, ["--permission", "main.cjs"], {
      cwd,
      env: {},
      encoding: "utf8",
      timeout: 2000,
    });
    expect(output).toBe(body.statement.examples[0]!.output);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("the writer reveals the finished file with and without its newline", async () => {
  const [lesson] = referenceExamples("stream-roles-beginner");
  const writer = lesson.blocks.find((block: { title: string }) => block.title === "write.mjs");
  const cwd = await mkdtemp(join(process.cwd(), ".guide-writer-"));
  try {
    const copy = join(cwd, "copy.csv");
    const write = (input: string) =>
      execFileSync(
        process.execPath,
        [
          "--permission",
          "--allow-fs-read=" + copy,
          "--allow-fs-write=" + copy,
          "--input-type=module",
        ],
        { cwd, input, env: {}, encoding: "utf8", timeout: 2000 },
      );
    expect(write(writer.code)).toBe(writer.expectedOutput);
    expect(writer.expectedOutput).toBe('"ok,no\\n"\n');
    expect(await readFile(copy, "utf8")).toBe("ok,no\n");
    expect(write(writer.code.replace("write('no\\n')", "write('no')"))).toBe('"ok,no"\n');
    expect(await readFile(copy, "utf8")).toBe("ok,no");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("a successful Transform callback needs its output to pass the changed chunk on", () => {
  const [, lesson] = referenceExamples("stream-roles-beginner");
  const upper = lesson.blocks.find((block: { type: string }) => block.type === "code");
  expect(exampleOutput(upper.code)).toBe(upper.expectedOutput);
  expect(exampleOutput(upper.code.replace("null, String(chunk).toUpperCase()", "null"))).toBe("");
  const feed = lesson.blocks.map((block: { markdown?: string }) => block.markdown).join("\n");
  expect(feed).toContain("callback(null, output)");
});

test("the CSV Capstone checks exact stdout without an unverified Statement example", () => {
  const task = referenceExamples("reference-topic").find((entry) => entry.capstone);
  const body = TrackExerciseInput.shape.body.parse(task);
  if (!("steps" in body)) throw new Error("Missing CSV Steps");
  expect(exerciseV2Issues(body)).toEqual([]);
  expect(body.statement.examples).toEqual([]);
  const prediction = body.steps.find((step) => step.kind === "predict")!;
  const source = prediction.files.find((file) => file.role === "readonly")!;
  const solution = prediction.files.find((file) => file.role === "solution")!;
  expect(exampleOutput(source.content)).toBe(solution.content);
  expect(solution.content).toBe("BOX,EAST\n");
});

test("the editable receipt example works before and after the suggested change", () => {
  const example = workflow("references/array-reduce-beginner");
  const { blocks } = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(example)![1]);
  const receipt = blocks.find((block: { type: string }) => block.type === "code");
  expect(receipt.mode).toBe("edit-code");
  expect(receipt.prediction).toBeUndefined();
  expect(exampleOutput(receipt.code)).toBe(receipt.expectedOutput);
  expect(exampleOutput(receipt.code.replace("[3, 5]", "[3, 5, 2]"))).toBe("3\n8\n10\n");
  expect(receipt.notes).toMatchObject([
    { line: 1 },
    { from: 2, to: 3, text: expect.stringMatching(/3.*5.*8/) },
    { from: 4, to: 5, text: expect.stringContaining("`8`") },
  ]);
  expect(blocks[2].markdown).toContain("accumulator");
});

test("the club demonstration isolates equality and the separate task checks reasoning", () => {
  const cases = workflow("references/lesson-design");
  const [signs, admission, task] = [...cases.matchAll(/^(`{3,})json\n([\s\S]*?)\n\1$/gm)].map(
    ([, , json]) => JSON.parse(json),
  );
  expect(signs.blocks[0]).toMatchObject({ type: "comparison", language: "text" });
  const demo = admission.blocks[0];
  expect(demo).toMatchObject({ type: "code", mode: "run-only" });
  expect(demo.prediction).toBeUndefined();
  expect(exampleOutput(demo.code)).toBe(demo.expectedOutput);
  expect(exampleOutput(demo.code.replace("age = 12", "age = 13"))).toBe("true\ntrue\n");
  expect(exampleOutput(demo.code.replace("age = 12", "age = 11"))).toBe("false\nfalse\n");
  expect(admission.blocks[1].markdown).toContain("greater than or equal to");
  expect(task).toMatchObject({ kind: "explain", rubric: expect.any(Array) });
  expect(exerciseV2Issues(TrackExerciseInput.shape.body.parse(task))).toEqual([]);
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
  expect(lesson).toContain("Use a `tip` only for a useful action");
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
  expect(lesson).toMatch(/connected explanatory paragraphs with natural sentence rhythm/i);
  expect(lesson).not.toMatch(/use short, direct sentences/i);
  const editorial = workflow("references/editorial-standard");
  expect(editorial).not.toMatch(/use short, connected sentences/i);
  expect(editorial).toContain("**Fact-list draft**");
  expect(editorial).toContain("**Connected explanation**");
  expect(workflow("references/teaching-review")).toMatch(/paragraph joins[\s\S]*passage aloud/);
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
  expect(lesson).toMatch(
    /source revision matches.*`missingFields`.*`patchPath`.*`blockId` or `stepId`/,
  );
  expect(lesson).toMatch(
    /`check_track` warns about missing fields on current Translations in Available Languages/,
  );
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
