import { expect, test } from "vite-plus/test";
import { mkdtemp, cp, appendFile, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { checkGuide, buildGuide } from "./guide.mjs";
import guide from "../apps/web/server/mcp/guide.generated.json";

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

test("the Lesson workflow discloses the complete Block example as a Markdown resource", () => {
  const lesson = guide.find((section) => section.id === "lessons-and-blocks")!;
  const uri = /\]\((startodel:\/\/guide\/references\/[^)]+)\)/.exec(lesson.body)?.[1];
  expect(uri).toBe("startodel://guide/references/browser-tasks");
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
  const reference = guide.find((document) => document.uri === uri);
  expect(reference?.body).toContain("```json");
});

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

test("first steps direct the learner to finish legal consent in the app", () => {
  const onboarding = workflow("first-steps");
  expect(onboarding).toContain("finish the questionnaire in the app");
  expect(onboarding).toContain("separately consent to personal data processing");
});

test("personalization sets depth and pace while preserving the requested technology and foundations", () => {
  const rules = workflow("rules");
  expect(rules).toMatch(/`get_profile`.*Onboarding Questionnaire.*already know/i);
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

test("check_track warns when a Topic has fewer or more than 2–4 Lessons", () => {
  for (const id of ["build-track-technology", "build-track-from-repo", "rules"]) {
    const body = workflow(id);
    expect(body).toMatch(/fewer or more/);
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
  expect(workflow("lessons-and-blocks")).toMatch(/Link Block or Video Block/);
  expect(workflow("build-track-from-repo")).toMatch(/revision.*permalink/is);
});

test("Track modes lead to different demonstrations of understanding", () => {
  const plan = workflow("build-track-technology");
  expect(plan).toMatch(
    /Comparison mode.*mental model.*architecture.*tradeoffs.*decision criteria.*scenario.*Quiz/is,
  );
  expect(plan).toMatch(/Deep-dive mode.*mental model.*setup.*internals.*production.*Exercise/is);
  expect(workflow("build-track-from-repo")).toMatch(/comparison mode.*deep-dive mode/i);
});

test("a complete Lesson explains, demonstrates, cautions, cites and tests transfer", () => {
  const lesson = workflow("lessons-and-blocks");
  for (const criterion of [
    /mechanism/i,
    /minimal runnable or traceable example/i,
    /Callout Block/,
    /`production`/,
    /`gotcha`/,
    /`tip`/,
    /primary source/i,
    /Quiz.*diagnos/i,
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
  const contract = lesson.split("## Lesson contract")[1].split("## Match the learner")[0];
  expect(contract).toMatch(
    /theory.*why.*theory.*one idea.*analogy.*worked example.*line by line.*second example.*quiz.*2–4.*after the idea has been taught.*wrong option.*misconception.*Exercise with hints.*three recap bullets.*next Lesson/is,
  );
  expect(lesson).toMatch(
    /beginner.*scenario before code.*one new term per Block.*100–150 words.*worked example before any Exercise.*tip.*citations in Track Sources/is,
  );
});

test("a Lesson teaches one concept inside the recommended size", () => {
  for (const id of ["lessons-and-blocks", "rules"]) {
    const body = workflow(id);
    expect(body).toMatch(/one concept per Lesson/i);
    expect(body).toMatch(/5–10 minutes/);
    expect(body).toMatch(/2–4 Quiz questions/);
    expect(body).toMatch(/2–4 Lessons/);
    expect(body).toMatch(
      /12 Blocks, 6000 characters of learner-facing text, 6000 characters of code and 3 Code Blocks/,
    );
    expect(body).toMatch(/one idea per `theory` Block/i);
    expect(body).toMatch(/avoid one-line (?:`theory` )?stubs/i);
  }
  expect(workflow("lessons-and-blocks")).toMatch(/schema still accepts up to 200 Blocks/i);
  expect(workflow("lessons-and-blocks")).toMatch(/size warning does not block the save/i);
  expect(workflow("build-track-technology")).toMatch(
    /12 Blocks, 6000 characters of learner-facing text, 6000 characters of code, or 3 Code Blocks/,
  );
});

test("the worked opening explains the score before the Quiz", () => {
  const opening = workflow("lessons-and-blocks").split("## Good vs Bad Lesson opening")[1];
  expect(opening).toMatch(/\*\*Bad\*\*.*`theory`/);
  const good = opening.split("**Good**")[1].split("## Comparisons")[0];
  expect(good).toMatch(/`theory`.*scorecard.*```js\n.+?```.*`theory`.*prints 3.*`quiz`/s);
});

test("an unscored think prompt may precede teaching; a graded Quiz follows it and stays out of Callouts", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(
    /unscored prompt to think or predict may come before the walkthrough.*`theory` Block.*Do not use a graded `quiz` for that prompt.*Lesson Quiz only after the behavior has been taught/is,
  );
  expect(lesson).toMatch(/beginners.*`tip`.*confident learners.*production caveat/i);
  expect(lesson).toMatch(/non-obvious condition.*detect or address/i);
  expect(lesson).toMatch(
    /never put prediction questions, Quiz prompts or Exercise prompts in a Callout/i,
  );
});

test("authors can label major Blocks for the sticky Lesson contents sidebar", () => {
  const lesson = workflow("lessons-and-blocks");
  expect(lesson).toMatch(
    /sticky Lesson contents sidebar.*short.*`title`.*major.*Theory, Callout and Exercise/i,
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
  expect(lesson).toMatch(/only when its `language` is `text`/);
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
  expect(workflow("review-loop")).toMatch(/repair that misconception before introducing a new idea/i);
  expect(workflow("rules")).toMatch(/confident wrong answer as a misconception/i);
});

test("the README describes MCP capabilities without a fixed Tool count", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const description = readme.split("\n").find((line) => line.startsWith("- **MCP server**"));
  expect(description).toContain("Tools");
  expect(description).not.toMatch(/\b\d+ (?:MCP )?Tools\b/i);
});
