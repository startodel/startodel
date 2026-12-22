import { createHash } from "node:crypto";
import {
  codeOutputVerificationHash,
  exerciseVerificationHash,
  EXERCISE_VALIDATOR_VERSION,
  type StoredExercise,
  AuditRubric,
  LessonRubric,
  LessonRubricBatch,
  rubricAxes,
  summarizeLessonRubrics,
  BlockAudit,
  SubjectAudit,
  blockHash,
  canonicalHash,
  subjectHash,
} from "@startodel/core";
import { expect, test } from "vite-plus/test";

test("a whole-Track rubric accepts five integer scores and an optional bounded comment", () => {
  const valid = { accuracy: 1, clarity: 2, practice: 3, pacing: 4, style: 5 };
  expect(AuditRubric.parse(valid)).toEqual(valid);
  expect(AuditRubric.optional().parse(undefined)).toBeUndefined();
  expect(AuditRubric.parse({ ...valid, comment: "x".repeat(2000) }).comment).toHaveLength(2000);
  for (const key of Object.keys(valid)) {
    for (const value of [0, 6, 3.5, "4", undefined]) {
      expect(AuditRubric.safeParse({ ...valid, [key]: value }).success).toBe(false);
    }
  }
  for (const extra of [{ mood: 5 }, { comment: 2 }, { comment: "x".repeat(2001) }]) {
    expect(AuditRubric.safeParse({ ...valid, ...extra }).success).toBe(false);
  }
});

const evidence = {
  blockId: "scan",
  distinction: "Cost estimates work, not time.",
  changedCase: "Doubling cost does not imply twice the elapsed time.",
};
const findings = {
  accuracy: { blockId: "scan", comment: "The units match planner estimates." },
  clarity: { blockId: "scan", comment: "A timing counterexample separates the units." },
  practice: { blockId: "scan", comment: "The learner predicts the effect of caching." },
  pacing: { blockId: "scan", comment: "Timing comes after the estimate." },
  style: { blockId: "scan", comment: "Cost keeps one name throughout." },
};
const strong = { accuracy: 5, clarity: 5, practice: 5, pacing: 5, style: 5, evidence, findings };
test("every grade needs a bounded cited transfer check, and each low axis needs a finding", () => {
  const valid = (input: unknown) => LessonRubric.safeParse(input).success;
  expect(valid(strong)).toBe(true);
  for (const bad of [
    undefined,
    {},
    { ...evidence, blockId: "" },
    { ...evidence, distinction: "  " },
    { ...evidence, changedCase: "" },
    { ...evidence, changedCase: "x".repeat(501) },
  ]) {
    expect(valid({ ...strong, evidence: bad })).toBe(false);
  }
  for (const axis of rubricAxes) {
    for (const value of [undefined, 0, 6, 4.5, "4", 3])
      expect(valid({ ...strong, [axis]: value })).toBe(false);
    for (const invalid of [
      undefined,
      { blockId: "scan", comment: " " },
      { blockId: "scan", comment: "x".repeat(241) },
    ]) {
      expect(valid({ ...strong, [axis]: 4, findings: { ...findings, [axis]: invalid } })).toBe(
        false,
      );
    }
    const low = { ...strong, [axis]: 1 };
    const finding = {
      blockId: "scan",
      comment: "Unit is missing.",
      correction: "Explain the unit.",
    };
    expect(valid({ ...low, findings: { ...findings, [axis]: finding } })).toBe(true);
    for (const comment of ["", "  ", "x".repeat(501)]) {
      expect(valid({ ...low, findings: { ...findings, [axis]: { ...finding, comment } } })).toBe(
        false,
      );
    }
  }
  expect(valid({ ...strong, findings: { ...findings, style: findings.clarity } })).toBe(false);
  const entry = {
    lessonId: crypto.randomUUID(),
    revision: 1,
    hash: "a".repeat(64),
    rubric: strong,
  };
  expect(LessonRubricBatch.safeParse(Array(25).fill(entry)).success).toBe(true);
  for (const batch of [
    [],
    Array(26).fill(entry),
    [{ ...entry, ownerId: "invalid" }],
    [{ ...entry, revision: 0 }],
  ])
    expect(LessonRubricBatch.safeParse(batch).success).toBe(false);
});

test("only current scores contribute to summaries and the five weakest Lessons", () => {
  const inspected = {
    runId: "run",
    recordedAt: "date",
    currentHash: "now",
    hash: "now",
    revision: 1,
  };
  const summary = summarizeLessonRubrics([
    { id: "missing", rubric: { status: "missing", currentHash: "now" } },
    { id: "old", rubric: { ...inspected, hash: "old", status: "stale" } },
    ...[5, 3, 3, 3, 3, 3, 1].map((clarity, i) => ({
      id: String(i),
      rubric: { ...inspected, ...strong, clarity, weakAxes: [], status: "current" as const },
    })),
  ]);
  expect(summary.counts).toEqual({ current: 7, missing: 1, stale: 1 });
  expect(summary.axes).toContainEqual({ axis: "clarity", minimum: 1, mean: 3, belowFour: 6 });
  expect(summary.weakest.map((row) => row.lessonId)).toEqual(["6", "1", "2", "3", "4"]);
  expect(summarizeLessonRubrics([]).axes[0]).toMatchObject({
    minimum: null,
    mean: null,
    belowFour: 0,
  });
});

test("the Block Hash uses sorted JSON keys, preserves array order and excludes the Block id", () => {
  const question = { prompt: "π?", options: [{ text: "α" }, { text: "β" }], correctIndex: 0 };
  const expected = createHash("sha256")
    .update('{"questions":[{"correctIndex":0,"options":["α","β"],"prompt":"π?"}],"type":"quiz"}')
    .digest("hex");
  expect(blockHash({ type: "quiz", questions: [question], id: "a" })).toBe(expected);
  const withFeedback = (feedback: string) =>
    blockHash({
      type: "quiz",
      id: "a",
      questions: [{ ...question, options: [{ text: "α" }, { text: "β", feedback }] }],
    });
  expect(withFeedback("Count both.")).not.toBe(expected);
  expect(withFeedback("Count both.")).not.toBe(withFeedback("Count the pair."));
  expect(blockHash({ id: "b", questions: [question], type: "quiz" })).toBe(expected);
  expect(
    blockHash({
      type: "quiz",
      id: "a",
      questions: [{ ...question, options: [{ text: "β" }, { text: "α" }] }],
    }),
  ).not.toBe(expected);
});

test("Subject Hashes cover only the original fields of each subject", () => {
  const text = {
    title: "Plans",
    description: "Compare plans",
    audience: null,
    objectives: [],
    summary: "Read a plan",
    term: "Cost",
    aliases: ["work", "estimate"],
    definition: "Relative work",
    position: 1,
    translation: "План",
  };
  const expected = (json: string) => createHash("sha256").update(json).digest("hex");
  const reordered = { ...text, position: 2, translation: "Планы", aliases: ["estimate", "work"] };
  for (const original of [text, reordered]) {
    expect(subjectHash.track(original)).toBe(
      expected('{"description":"Compare plans","title":"Plans"}'),
    );
    expect(subjectHash.topic(original)).toBe(expected('{"summary":"Read a plan","title":"Plans"}'));
    expect(subjectHash.lesson(original)).toBe(expected('{"summary":"Read a plan"}'));
    expect(subjectHash.term(original)).toBe(
      expected('{"aliases":["estimate","work"],"definition":"Relative work","term":"Cost"}'),
    );
  }
  for (const field of ["title", "description"] as const)
    expect(subjectHash.track({ ...text, [field]: "Edited" })).not.toBe(subjectHash.track(text));
  for (const field of ["title", "summary"] as const)
    expect(subjectHash.topic({ ...text, [field]: "Edited" })).not.toBe(subjectHash.topic(text));
  expect(subjectHash.lesson({ summary: "Edited" })).not.toBe(subjectHash.lesson(text));
  for (const patch of [{ term: "Costs" }, { aliases: ["work"] }, { definition: "Edited" }])
    expect(subjectHash.term({ ...text, ...patch })).not.toBe(subjectHash.term(text));
  expect(subjectHash.track({ title: " ", description: null, audience: null })).toBeNull();
  expect(subjectHash.topic({ title: "Plans", summary: null, objectives: [] })).toBeNull();
  expect(subjectHash.lesson({ summary: "  " })).toBeNull();
});

test("empty pedagogy fields preserve Subject Hashes and authored fields bind the verdict", () => {
  const track = { title: "Plans", description: "Compare plans" };
  const topic = { title: "Cost", summary: "Read a plan" };
  for (const audience of [null, " "])
    expect(subjectHash.track({ ...track, audience })).toBe(canonicalHash(track));
  expect(subjectHash.topic({ ...topic, objectives: [] })).toBe(canonicalHash(topic));
  expect(subjectHash.track({ ...track, audience: "For analysts." })).not.toBe(canonicalHash(track));
  const objectives = ["Locate cost", "Compare estimates"];
  expect(subjectHash.topic({ ...topic, objectives })).not.toBe(canonicalHash(topic));
  expect(subjectHash.topic({ ...topic, objectives: objectives.toReversed() })).not.toBe(
    subjectHash.topic({ ...topic, objectives }),
  );
  expect(
    subjectHash.track({ title: "", description: null, audience: "For analysts." }),
  ).not.toBeNull();
  expect(subjectHash.topic({ ...topic, summary: null, objectives })).not.toBeNull();
});

test("a clarity finding targets a Block or a whole Lesson's ordered flow", () => {
  const title = "Query plans";
  const first = { id: "intro", type: "theory" as const, markdown: "Read a plan." };
  const last = { ...first, id: "scan", markdown: "Find the scan." };
  const flow = (blocks: (typeof first)[]) => subjectHash.flow({ title, blocks });
  const hash = flow([first, last]);
  expect(hash).toBe("9839e40ddbbf9d69388f36d0944b9dc838f3273305edeff9281e0d6e71cfbc76");
  expect(flow([{ ...first, id: "renamed" }, last])).toBe(hash);
  for (const changed of [
    [last, first],
    [first],
    [first, first, last],
    [{ ...first, markdown: "Edited" }, last],
  ])
    expect(flow(changed)).not.toBe(hash);
  expect(subjectHash.flow({ title: "Scans", blocks: [first, last] })).not.toBe(hash);
  expect(flow([])).toBeNull();
  const finding = {
    lessonId: "9839e899-1759-443b-a4c9-e2cde798d395",
    level: "yellow",
    category: "clarity",
    comment: "Explain the cost before comparing scans.",
    hash,
  };
  expect(SubjectAudit.safeParse({ ...finding, kind: "lesson_flow" }).success).toBe(true);
  expect(SubjectAudit.safeParse({ ...finding, kind: "lesson_flow", termId: "cost" }).success).toBe(
    false,
  );
  expect(
    BlockAudit.safeParse({ ...finding, blockId: first.id, hash: blockHash(first) }).success,
  ).toBe(true);
});

test("Block Audit targets are strict and use the same feedback rules", () => {
  const id = "9839e899-1759-443b-a4c9-e2cde798d395";
  const finding = {
    exerciseId: id,
    level: "red",
    hash: "a".repeat(64),
    category: "facts",
    comment: "Correct the claimed date.",
  };
  expect(BlockAudit.safeParse(finding).success).toBe(true);
  for (const patch of [
    { exerciseId: undefined },
    { lessonId: id },
    { blockId: "other" },
    { lessonId: id, blockId: "other" },
    { comment: " " },
    { category: undefined },
  ])
    expect(BlockAudit.safeParse({ ...finding, ...patch }).success).toBe(false);
});

test("Topic flow binds objectives and ordered Lesson content, independent of presentation", () => {
  const topic = { title: "Plans", summary: "Read a plan", objectives: ["Compare costs"] };
  const block = { type: "theory" as const, id: "cost", markdown: "Find the cost." };
  const read = { title: "Read", summary: "Find cost", blocks: [block] };
  const task = { type: "theory" as const, id: "try", markdown: "Compare two plans." };
  const apply = { title: "Apply", summary: null, blocks: [task] };
  const lessons = [read, apply];
  const hash = subjectHash.topicFlow(topic, lessons);
  const translated = { ...topic, translation: "Планы" };
  const renumbered = { ...read, position: 42, translation: "Прочитать" };
  expect(subjectHash.topicFlow({ ...topic }, [renumbered, apply])).toBe(hash);
  expect(subjectHash.topicFlow(translated, lessons)).toBe(hash);
  for (const change of [
    { title: "Query plans" },
    { summary: "Compare plans" },
    { objectives: ["Find a scan"] },
  ])
    expect(subjectHash.topicFlow({ ...topic, ...change }, lessons)).not.toBe(hash);
  for (const changed of [
    [apply, read],
    [read],
    [read, apply, apply],
    [{ ...read, title: "First scan" }, apply],
    [{ ...read, summary: null }, apply],
    [{ ...read, blocks: [{ ...block, markdown: "Find a scan." }] }, apply],
    [read, { ...apply, blocks: [{ ...task, markdown: "Estimate cost." }] }],
  ])
    expect(subjectHash.topicFlow(topic, changed)).not.toBe(hash);
});

test("Track flow binds membership order, directed prerequisites, outcomes and Topic flow", () => {
  const track = { title: "Plans", description: "Choose a scan.", audience: "Analysts" };
  const topic = { title: "Cost", summary: null, objectives: ["Estimate cost"] };
  const cost = { id: "1", slug: "cost", flowHash: subjectHash.topicFlow(topic, []) };
  const scans = {
    id: "2",
    slug: "scans",
    flowHash: subjectHash.topicFlow({ ...topic, title: "Scans" }, []),
  };
  const joins = {
    id: "3",
    slug: "joins",
    flowHash: subjectHash.topicFlow({ ...topic, title: "Joins" }, []),
  };
  const topics = [cost, scans, joins];
  const edges = [
    { fromTopicId: cost.id, toTopicId: scans.id },
    { fromTopicId: scans.id, toTopicId: joins.id },
  ];
  const hash = subjectHash.trackFlow(track, topics, edges);
  expect(subjectHash.trackFlow(track, topics, edges, [])).toBe(
    canonicalHash({
      textHash: subjectHash.track(track),
      topics: topics.map(({ slug, flowHash }) => ({ slug, flowHash })),
      edges: [
        ["cost", "scans"],
        ["scans", "joins"],
      ],
    }),
  );
  const translated = { ...track, translation: "Планы" };
  expect(subjectHash.trackFlow(translated, topics, edges.toReversed())).toBe(hash);
  expect(subjectHash.trackFlow(track, [scans, cost, joins], edges)).not.toBe(hash);
  expect(subjectHash.trackFlow(track, topics, edges.slice(1))).not.toBe(hash);
  expect(
    subjectHash.trackFlow(track, topics, [
      { fromTopicId: scans.id, toTopicId: cost.id },
      edges[1]!,
    ]),
  ).not.toBe(hash);
  for (const change of [{ description: "Choose a join." }, { audience: "Beginners" }])
    expect(subjectHash.trackFlow({ ...track, ...change }, topics, edges)).not.toBe(hash);
  const flowHash = subjectHash.topicFlow(topic, [
    { title: "Read cost", summary: null, blocks: [] },
  ]);
  expect(subjectHash.trackFlow(track, [{ ...cost, flowHash }, scans, joins], edges)).not.toBe(hash);
});

test("verification hashes bind execution inputs but not surrounding prose", () => {
  const code = {
    type: "code" as const,
    id: "demo",
    language: "js",
    runtime: "node-26" as const,
    code: "print()",
    runnable: true,
    expectedOutput: "",
  };
  const base = codeOutputVerificationHash(code);
  for (const change of [
    { code: "other" },
    { runtime: "python-3.15" as const },
    { language: "ts" },
    { entry: "a.js" },
    { files: [{ path: "a.js", code: "print()" }] },
    { expectedOutput: "ok" },
  ]) {
    expect(codeOutputVerificationHash({ ...code, ...change })).not.toBe(base);
  }
  expect(
    codeOutputVerificationHash({ ...code, title: "Title", notes: [{ line: 1, text: "Note" }] }),
  ).toBe(base);
  const files = [
    { path: "a.js", code: "one" },
    { path: "b.js", code: "two" },
  ];
  expect(codeOutputVerificationHash({ ...code, files })).toBe(
    codeOutputVerificationHash({
      ...code,
      files: files.map((f) => ({ ...f, notes: [{ line: 1, text: "Comment" }] })),
    }),
  );
  expect(codeOutputVerificationHash({ ...code, files })).not.toBe(
    codeOutputVerificationHash({ ...code, files: files.toReversed() }),
  );
  const body: StoredExercise = {
    type: "exercise",
    kind: "explain",
    difficulty: "easy",
    introduction: "Trace",
    statement: {
      goal: "Explain",
      requirements: [],
      examples: [],
      constraints: [],
      estimatedMinutes: 5,
    },
    capstone: false,
    files: [],
    checks: [],
    hints: [],
    rubric: ["Both events"],
    explanation: "First one.",
  };
  expect(EXERCISE_VALIDATOR_VERSION).toBe(3);
  const { id: _id, ...exerciseBody } = { ...body, id: "increment" };
  expect(exerciseVerificationHash(body)).toBe(
    canonicalHash({ validatorVersion: EXERCISE_VALIDATOR_VERSION, body: exerciseBody }),
  );
  expect(exerciseVerificationHash({ ...body, id: "increment" })).toBe(
    exerciseVerificationHash(body),
  );
  expect(exerciseVerificationHash(body)).not.toBe(blockHash(body));
  expect(exerciseVerificationHash(body)).not.toBe(
    canonicalHash({ validatorVersion: EXERCISE_VALIDATOR_VERSION - 1, body: exerciseBody }),
  );
  expect(exerciseVerificationHash({ ...body, explanation: "Both." })).not.toBe(
    exerciseVerificationHash(body),
  );
  expect(codeOutputVerificationHash(code)).toBe(
    canonicalHash({
      language: code.language,
      runtime: code.runtime,
      entry: undefined,
      code: code.code,
      files: undefined,
      expectedOutput: code.expectedOutput,
    }),
  );
});
