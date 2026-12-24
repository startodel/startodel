import { describe, expect, test } from "vite-plus/test";
import {
  scoreTrack,
  teachingEvidence,
  checkTrack,
  lessonStructure,
  SCORECARD_CAPS as C,
  SCORECARD_RULES as R,
  type TrackScorecardInput as Input,
  type LessonBlocks,
  type LessonRubricResult,
  type StoredExercise,
  type TrackCheckIssue,
} from "../src/index.ts";

const lang = [
  { language: "en", status: "original" },
  { language: "ru", status: "up_to_date" },
] as const;
const preferred = () => lang.map((l) => ({ ...l }));
const quiz = () => ({
  id: "quiz",
  type: "quiz" as const,
  questions: [
    {
      prompt: "Describe the QUEUE",
      correctIndex: 0,
      options: [{ text: "First in" }, { text: "Last in", feedback: "Not a stack." }],
      variants: [{ prompt: "Which leaves first?" }],
    },
  ],
});
const diagram = {
  id: "flow",
  type: "diagram" as const,
  title: "Packets",
  source: "flowchart LR\nA-->B",
  caption: "Order",
};
const code = {
  id: "demo",
  type: "code" as const,
  language: "javascript",
  code: "console.log(1)",
  runnable: true,
  runtime: "node-26" as const,
  notes: [{ line: 1, text: "The call writes one line to stdout." }],
  prediction: "What prints?",
  expectedOutput: "1",
};
const prose = { id: "note", type: "theory" as const, markdown: "word ".repeat(600) };
const hint = () => [
  { tier: "nudge" as const, text: "Notice." },
  { tier: "concept" as const, text: "Trace." },
  { tier: "near-solution" as const, text: "Compare." },
];
const stmt = {
  goal: "Identify the first packet.",
  constraints: [],
  requirements: [],
  examples: [],
  estimatedMinutes: 5,
};
const base = {
  type: "exercise" as const,
  capstone: false,
  difficulty: "easy" as const,
  introduction: "Packets",
  statement: stmt,
  explanation: "Read the queue.",
  hints: hint(),
};
const tested = {
  ...base,
  kind: "write" as const,
  files: [
    { path: "test.js", role: "test" as const, content: "test()" },
    { path: "hidden.js", role: "hiddenTest" as const, content: "test()" },
  ],
  checks: [
    { id: "v", visibility: "visible" as const, title: "public", onFail: "retry" },
    { id: "h", visibility: "hidden" as const, title: "hidden", onFail: "retry" },
  ],
};
const strong = { accuracy: 4, clarity: 4, practice: 4, pacing: 4, style: 4 };
const assessed = {
  status: "current",
  currentHash: "a".repeat(64),
  hash: "a".repeat(64),
  revision: 1,
  recordedAt: "2026-01-01T00:00:00Z",
  runId: "11111111-1111-4111-8111-111111111111",
  ...strong,
  weakAxes: [],
  evidence: {
    blockId: "quiz",
    distinction: "Remove the earliest arrival, regardless of size.",
    changedCase: "A smaller later packet still waits for the first arrival.",
  },
  findings: {
    accuracy: { blockId: "flow", comment: "The arrows preserve arrival order." },
    clarity: { blockId: "flow", comment: "The arrows point from entry to exit." },
    practice: { blockId: "quiz", comment: "The question asks which packet leaves." },
    pacing: { blockId: "quiz", comment: "The ordering question follows the diagram." },
    style: { blockId: "note", comment: "The same vocabulary describes the queue." },
  },
} satisfies LessonRubricResult;
function greenExercise({ id }: { id: string }) {
  return {
    group: "exercises",
    id,
    targetKind: "exercise",
    subject: "exercise",
    level: "green",
  } as const;
}
function fixture(): Input {
  const bodies: StoredExercise[] = [
    structuredClone(tested),
    { ...base, kind: "explain", rubric: ["Order."], files: [], checks: [] },
    { ...base, kind: "answer", mode: "text", files: [], checks: [] },
    {
      ...base,
      kind: "order",
      items: ["a", "b", "c"].map((id) => ({ id, text: id })),
      checks: [],
      files: [],
    },
  ];
  const topics = [
    {
      id: "t",
      position: 0,
      objectives: ["Trace"],
      lessons: [
        {
          id: "l",
          position: 0,
          blocks: [structuredClone(code), structuredClone(diagram), quiz(), prose],
          terms: [{ id: "term", term: "queue", definition: "FIFO" }],
        },
      ],
    },
  ];
  const exercises = bodies.map((body, i) => ({
    id: "x" + i,
    unlockedBy: ["l"],
    relatedLessons: [],
    body,
  }));
  return {
    track: { id: "track", description: "A queue", audience: "beginners" },
    topics,
    exercises,
    report: { ok: true, issues: [] },
    verifications: [
      { kind: "output", id: "demo", lessonId: "l", status: "verified" },
      { kind: "exercise", id: "x0", status: "verified" },
    ],
    audit: {
      inviteReady: true,
      lessons: [{ id: "l", rubric: structuredClone(assessed) }],
      latestRubric: { ...strong, stale: false },
      items: [
        { group: "blocks", id: "demo", targetKind: "block", subject: "block", level: "green" },
        {
          group: "subjects",
          id: "track",
          targetKind: "track",
          subject: "track_flow",
          level: "green",
        },
        { group: "subjects", id: "t", targetKind: "topic", subject: "topic_flow", level: "green" },
        ...exercises.map(greenExercise),
      ],
    },
    translations: {
      primaryLanguage: "en",
      availableLanguages: ["en", "ru"],
      visibleLanguages: ["en", "ru"],
      track: { languages: preferred() },
      topics: [{ id: "t", slug: "queue", languages: preferred() }],
      lessons: [
        {
          id: "l",
          topicId: "t",
          languages: preferred().map((l) => ({ ...l, untranslatedBlockIds: [] })),
        },
      ],
      exercises: exercises.map((x) => ({ exerciseId: x.id, languages: preferred() })),
    },
    targetLanguages: ["en", "ru"],
  };
}
function lesson(f: Input) {
  return f.topics[0]!.lessons[0]!;
}
function blocks(f: Input, b: LessonBlocks) {
  lesson(f).blocks = b;
}
function question(f: Input) {
  return lesson(f).blocks.find((b) => b.type === "quiz")!.questions[0]!;
}
function byDim(f: Input, key: string) {
  return scoreTrack(f).dimensions.find((d) => d.key === key)!;
}
function hideQueueInExercises(f: Input) {
  for (const exercise of f.exercises) {
    const body = exercise.body;
    if ("explanation" in body) body.explanation = "Read the packets.";
    if ("steps" in body) for (const step of body.steps) step.explanation = "Read the packets.";
  }
}
const warning: TrackCheckIssue = {
  code: "short_track_description",
  severity: "warning",
  slugs: [],
  message: "Explain the outcome.",
};
const error: TrackCheckIssue = {
  code: "lesson_without_blocks",
  severity: "error",
  slugs: ["queue"],
  topicId: "t",
  lessonId: "l",
  patchPath: "blocks",
  message: "Add Blocks.",
};
const clean = fixture();
test("seven integer dimensions, a perfect flagship and a byte-stable result", () => {
  const a = scoreTrack(clean);
  expect(a.dimensions.map((d) => [d.score, d.weight, d.passed, d.applicable])).toEqual(
    [15, 20, 15, 15, 10, 15, 10].map((w) => [100, w, true, true]),
  );
  expect(a).toMatchObject({
    overallScore: 100,
    uncappedScore: 100,
    tier: "flagship",
    scorecardVersion: 1,
    totalActionCount: 0,
    nextActions: [],
    blockers: [],
  });
  expect(JSON.stringify(scoreTrack(clean))).toBe(JSON.stringify(a));
});
const cases: [string, string, (f: Input) => void][] = [
  ["structure", "any error", (f) => (f.report = { ok: false, issues: [error] })],
  ["structure", "warning", (f) => f.report.issues.push(warning)],
  ["execution", "failed Exercise proof", (f) => (f.verifications[1]!.status = "failed")],
  ["execution", "missing output proof", (f) => (f.verifications[0]!.status = "unverified")],
  [
    "practice",
    "both Check visibilities",
    (f) => {
      const b = f.exercises[0]!.body;
      if ("checks" in b) b.checks = [];
    },
  ],
  [
    "practice",
    "both test file roles",
    (f) => {
      const b = f.exercises[0]!.body;
      if ("files" in b)
        b.files = b.files.filter((file) => file.role !== "hiddenTest") as typeof b.files;
    },
  ],
  [
    "practice",
    "all three hint tiers",
    (f) => {
      const b = f.exercises[0]!.body;
      if ("hints" in b) b.hints.pop();
    },
  ],
  [
    "quizzes",
    "feedback for distractor",
    (f) => {
      delete question(f).options[1]!.feedback;
    },
  ],
  [
    "quizzes",
    "variant",
    (f) => {
      delete question(f).variants;
    },
  ],
  [
    "quizzes",
    "glossary concept is tested",
    (f) => {
      question(f).prompt = "Describe events";
      hideQueueInExercises(f);
    },
  ],
  ...(["blocks", "exercises", "subjects"] as const).map(
    (group): [string, string, (f: Input) => void] => [
      "audits",
      group,
      (f) => {
        f.audit.items.find((i) => i.group === group)!.level = "unchecked";
      },
    ],
  ),
  [
    "multilingual",
    "stale translation",
    (f) => {
      f.translations.track.languages[1]!.status = "stale";
    },
  ],
  [
    "multilingual",
    "partially missing Lesson",
    (f) => {
      f.translations.lessons[0]!.languages[1]!.untranslatedBlockIds.push("quiz");
    },
  ],
];
describe("metric defects", () => {
  for (const [key, name, edit] of cases)
    test(name, () => {
      const f = fixture();
      edit(f);
      const a = scoreTrack(f);
      expect(a.dimensions.filter((d) => d.score < 100).map((d) => d.key)).toEqual([key]);
    });
});
test("practice evidence cannot be diluted by adding unrelated tasks", () => {
  const f = fixture();
  const write = f.exercises[0]!;
  write.body = { ...tested, hints: hint().slice(1) };
  const broken = byDim(f, "practice");
  expect(broken.passed).toBe(false);
  expect(scoreTrack(f).nextActions).toMatchObject([
    { targetId: write.id, code: "exercise_missing_hint", dimension: "practice" },
  ]);
  f.exercises = [
    ...f.exercises,
    ...Array.from({ length: 10 }, (_, i) => ({
      ...f.exercises[1]!,
      id: "more-" + i,
    })),
  ];
  f.audit.items = [...f.audit.items, ...f.exercises.slice(4).map(greenExercise)];
  const padded = scoreTrack(f);
  expect(byDim(f, "practice").metrics.exercisesWithThreeHintsPct).toBeGreaterThan(90);
  expect(byDim(f, "practice").score).toBe(broken.score);
  expect(padded.tier).toBe("invite_ready");
  write.body = tested;
  expect(padded.nextActions[0]!.estimatedGain).toBe(
    scoreTrack(f).overallScore - padded.overallScore,
  );
});

test("omitted Exercise evidence cannot masquerade as verified and green", () => {
  const f = fixture();
  f.verifications = f.verifications.filter((item) => item.kind !== "exercise");
  f.audit.items = f.audit.items.filter((item) => item.id !== "x1");
  expect(scoreTrack(f)).toMatchObject({
    tier: "invite_ready",
    blockers: [{ code: "execution_incomplete" }],
    nextActions: [
      { code: "exercise_unverified", targetId: "x0", suggestedTool: "validate_exercise" },
      { code: "audit_exercise_unchecked", targetId: "x1", suggestedTool: "get_track_audit" },
    ],
  });
});

test("no independent practice yields one Track review without changing the invitation gate", () => {
  const f = fixture();
  f.exercises = [];
  f.verifications = f.verifications.filter((item) => item.kind !== "exercise");
  f.audit.items = f.audit.items.filter((item) => item.group !== "exercises");
  expect(byDim(f, "practice")).toMatchObject({
    applicable: true,
    score: 0,
    metrics: {
      topicsWithExercisePct: 0,
      kindsCovered: 0,
      hasEasyEntry: 0,
      exercisesWithThreeHintsPct: null,
      exercisesWithVisibleAndHiddenPct: null,
    },
  });
  expect(scoreTrack(f)).toMatchObject({
    tier: "invite_ready",
    blockers: [],
    nextActions: [
      {
        dimension: "practice",
        targetKind: "track",
        code: "no_independent_practice",
        suggestedTool: "get_track_audit",
        estimatedGain: 0,
      },
    ],
  });
});

test("warning counters contribute to their own dimension as well as the static report", () => {
  const f = fixture();
  for (let i = 0; i < 4; i++)
    f.report.issues.push(
      { ...warning, code: "quiz_correct_longer" },
      { ...warning, code: "code_without_trace" },
    );
  expect(byDim(f, "quizzes")).toMatchObject({ score: 95, metrics: { quizWarnings: 4 } });
  expect(byDim(f, "pedagogy")).toMatchObject({ score: 90, metrics: { pedagogyWarnings: 4 } });
  expect(byDim(f, "structure").score).toBe(100 - 8 * R.warningPenalty);
});
test("empty denominators are null and are omitted, not zero or perfect individual metrics", () => {
  const f = fixture();
  f.targetLanguages = ["en"];
  f.topics = [];
  f.exercises = [];
  f.audit.items = [];
  f.verifications = [];
  for (const key of ["execution", "practice", "quizzes", "pedagogy", "audits", "multilingual"])
    expect(byDim(f, key)).toMatchObject({ score: 100, applicable: false, passed: true });
  expect(byDim(f, "execution").metrics.codeOutputsVerifiedPct).toBeNull();
  expect(byDim(f, "practice").metrics.hasEasyEntry).toBeNull();
  f.verifications = [{ kind: "output", id: "b", status: "unverified" }];
  expect(byDim(f, "execution").score).toBe(0);
});
test("tier gates, all hard caps, minimum wins and stable concrete IDs/patches", () => {
  const f = fixture();
  f.targetLanguages = ["en"];
  expect(scoreTrack(f)).toMatchObject({
    tier: "invite_ready",
    overallScore: C.flagship_needs_second_language,
  });
  f.audit.inviteReady = false;
  f.audit.items[0]!.level = "red";
  f.verifications[0]!.status = "failed";
  f.report = { ok: false, issues: [error] };
  f.unpublishedLanguages = ["de"];
  f.audit.latestRubric = null;
  f.teaching = teachingEvidence();
  f.teaching.core.openGaps = 1;
  const a = scoreTrack(f);
  expect(a.blockers.map((b) => b.cap)).toEqual(Object.values(C));
  expect(a).toMatchObject({ tier: "draft", overallScore: C.check_errors });
  expect(a.nextActions[0]).toMatchObject({
    code: error.code,
    targetKind: "lesson",
    targetId: "l",
    message: expect.stringContaining("t / l / blocks"),
  });
  expect(byDim(f, "execution").score).toBeLessThanOrEqual(R.failedExecutionCeiling);
  for (const [condition, edit] of [
    [
      "execution_failed",
      (u: Input) => {
        u.verifications[0]!.status = "failed";
      },
    ],
    [
      "audit_red",
      (u: Input) => {
        u.audit.items[2]!.level = "red";
      },
    ],
    [
      "not_invite_ready",
      (u: Input) => {
        u.audit.inviteReady = false;
      },
    ],
    [
      "execution_incomplete",
      (u: Input) => {
        u.verifications[0]!.status = "unverified";
      },
    ],
  ] as const) {
    const u = fixture();
    edit(u);
    expect(scoreTrack(u).overallScore).toBe(C[condition]);
  }
  const u = fixture();
  u.report.issues = [warning];
  expect(scoreTrack(u)).toMatchObject({ tier: "invite_ready", blockers: [] });
  u.report.issues = [];
  expect(scoreTrack(u).tier).toBe("flagship");
  u.singleLanguageRequested = true;
  expect(scoreTrack(u)).toMatchObject({ tier: "invite_ready", overallScore: 94 });
});
test("remove exactly one gap: promotes the gate and estimates the actual capped score delta", () => {
  for (const edit of [
    (f: Input) => {
      f.teaching = teachingEvidence();
      f.teaching.proposals = 1;
      f.teaching.core.recheckRequired = 1;
    },
    (f: Input) => {
      f.verifications[0]!.status = "failed";
    },
    (f: Input) => {
      f.audit.inviteReady = false;
      f.audit.items[0]!.level = "unchecked";
    },
    (f: Input) => {
      f.audit.inviteReady = false;
      f.report = { ok: false, issues: [error] };
    },
    (f: Input) => {
      f.translations.track.languages[1]!.status = "stale";
    },
  ]) {
    const f = fixture();
    edit(f);
    const bad = scoreTrack(f);
    const repaired = scoreTrack(fixture());
    expect(bad.nextActions[0]!.estimatedGain).toBe(repaired.overallScore - bad.overallScore);
  }
});
test("budgeted action list is stable under shuffled input, including same-ID and same-code ties", () => {
  const f = fixture();
  f.verifications = [
    f.verifications[1]!,
    ...Array.from({ length: 24 }, (_, i) => ({
      kind: "output" as const,
      id: "repeat",
      lessonId: "lesson-" + String(i).padStart(2, "0"),
      status: "unverified" as const,
    })),
  ];
  f.report.issues = [warning];
  f.translations.track.languages[1]!.status = "missing";
  const before = scoreTrack(f);
  expect(before.totalActionCount).toBe(26);
  expect(before.nextActions).toHaveLength(20);
  expect(before.nextActions.map((a) => a.priority)).toEqual(
    Array.from({ length: 20 }, (_, i) => i + 1),
  );
  expect(before.nextActions[0]!.message).toContain("lesson-00");
  const shuffled = {
    ...f,
    verifications: [...f.verifications].reverse(),
    exercises: [...f.exercises].reverse(),
    audit: { ...f.audit, items: [...f.audit.items].reverse() },
    targetLanguages: ["ru", "en", "ru"],
  };
  expect(JSON.stringify(scoreTrack(shuffled))).toBe(JSON.stringify(before));
});
test("only today's or a later Lesson of the same Topic can test its term", () => {
  const f = fixture(),
    t = f.topics[0]!,
    l = lesson(f);
  hideQueueInExercises(f);
  const second = { ...l, id: "later", position: 5, terms: [], blocks: [quiz()] };
  l.blocks = l.blocks.filter((b) => b.type !== "quiz");
  f.topics = [{ ...t, lessons: [second, l] }];
  expect(byDim(f, "quizzes").metrics.glossaryTermsTestedPct).toBe(100);
  second.position = -1;
  expect(byDim(f, "quizzes").metrics.glossaryTermsTestedPct).toBe(0);
  f.topics = [t, { ...t, id: "different", lessons: [second] }];
  expect(byDim(f, "quizzes").metrics.glossaryTermsTestedPct).toBe(0);
});

test("equal gains sort by dimension, target kind, ID, then stable code", () => {
  const f = fixture();
  // A binding structural cap keeps these repairs at exactly zero points.
  f.report = { ok: false, issues: [error] };
  f.audit.items = [
    ...f.audit.items.filter((item) => item.group !== "blocks"),
    { id: "z", subject: "track_flow", targetKind: "track", group: "subjects", level: "yellow" },
    { id: "b", subject: "topic_summary", targetKind: "topic", group: "subjects", level: "yellow" },
    { id: "a", subject: "topic_summary", targetKind: "topic", group: "subjects", level: "yellow" },
    { id: "a", subject: "topic_flow", targetKind: "topic", group: "subjects", level: "yellow" },
  ];
  delete question(f).variants;
  const actions = scoreTrack(f).nextActions;
  expect(actions.map((a) => [a.dimension, a.targetKind, a.targetId, a.code])).toEqual([
    ["structure", "lesson", "l", error.code],
    ["quizzes", "block", "quiz", "missing_variant"],
    ["audits", "track", "z", "audit_track_flow_yellow"],
    ["audits", "topic", "a", "audit_topic_flow_yellow"],
    ["audits", "topic", "a", "audit_topic_summary_yellow"],
    ["audits", "topic", "b", "audit_topic_summary_yellow"],
  ]);
});
test("a single repair is ranked by its actual gain, not the number of fields it touches", () => {
  const f = fixture();
  f.verifications[1]!.status = "unverified";
  delete question(f).variants;
  const a = scoreTrack(f);
  expect(a.nextActions[0]!.dimension).toBe("execution");
  f.verifications[1]!.status = "verified";
  expect(a.nextActions[0]!.estimatedGain).toBe(scoreTrack(f).overallScore - a.overallScore);
});
test("a current green subject and stale green subject cannot both contribute to flagship", () => {
  const f = fixture();
  f.audit.items[2]!.level = "unchecked";
  expect(scoreTrack(f).tier).toBe("invite_ready");
  expect(byDim(f, "audits").metrics).toMatchObject({ subjectsGreenPct: 50, red: 0, unchecked: 1 });
});

test("an unpublished target language caps flagship and points at update_track", () => {
  const f = fixture();
  f.unpublishedLanguages = ["ru"];
  const preview = scoreTrack(f);
  expect(preview.unpublishedLanguages).toEqual(["ru"]);
  expect(preview.tier).not.toBe("flagship");
  expect(preview.overallScore).toBeLessThanOrEqual(C.language_not_available);
  expect(preview.blockers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: "language_not_available",
        cap: C.language_not_available,
        message: expect.stringMatching(/ru.*update_track/),
      }),
    ]),
  );
  expect(preview.nextActions).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        code: "language_not_available",
        suggestedTool: "update_track",
      }),
    ]),
  );
  expect(scoreTrack(fixture()).unpublishedLanguages).toEqual([]);
  expect(scoreTrack(fixture()).tier).toBe("flagship");
});
test("selecting a second language credits only the available translation evidence", () => {
  const f = fixture();
  f.targetLanguages = ["en"];
  f.singleLanguageRequested = true;
  const gain = () =>
    scoreTrack(f).nextActions.find((a) => a.code === "flagship_needs_second_language")!
      .estimatedGain;
  const rescoreGain = () =>
    Math.max(
      0,
      scoreTrack({ ...f, targetLanguages: ["en", "ru"], singleLanguageRequested: false })
        .overallScore - scoreTrack(f).overallScore,
    );
  expect(gain()).toBe(rescoreGain());
  expect(gain()).toBeGreaterThan(0);
  f.translations.track.languages[1]!.status = "missing";
  expect(gain()).toBe(rescoreGain());
  expect(gain()).toBe(0);
  f.translations.availableLanguages = ["en"];
  f.translations.track.languages[1]!.status = "up_to_date";
  expect(gain()).toBe(0);
});
test("glossary coverage uses Quiz scan text, including code, options and variant prose", () => {
  const f = fixture(),
    q = question(f);
  hideQueueInExercises(f);
  q.prompt = "What happens?";
  q.code = { language: "javascript", source: "queue()" };
  q.variants = [{ code: { language: "javascript", source: "QUEUE()" } }];
  const coverage = () => byDim(f, "quizzes").metrics.glossaryTermsTestedPct;
  expect(coverage()).toBe(100);
  q.code = { language: "javascript", source: "ready()" };
  q.variants = [{ code: { language: "javascript", source: "READY()" } }];
  expect(coverage()).toBe(0);
  q.variants[0]!.prompt = "Explain the QUEUE.";
  expect(coverage()).toBe(100);
  delete q.variants[0]!.prompt;
  q.options[0]!.text = "A queue";
  expect(coverage()).toBe(100);
});

test.each([
  ["predict-output", "Which line prints?", 100],
  ["edit-code", undefined, 0],
  ["run-only", undefined, 0],
  [undefined, "What prints?", 100],
  [undefined, undefined, 0],
] as const)("a valid %s example with prompt %s keeps its score", (mode, prediction, rate) => {
  const f = fixture();
  blocks(f, [{ ...code, mode, prediction }, quiz()]);
  expect(byDim(f, "pedagogy")).toMatchObject({
    score: 100,
    metrics: { runnableBlocksWithPredictionPct: rate, runnableBlocksWithMatchingModePct: 100 },
  });
  expect(scoreTrack(f)).toMatchObject({ overallScore: 100, nextActions: [] });
});

test.each([
  ["predict-output", "  ", "predict_output_without_prediction", "missing_prediction"],
  ["run-only", "What prints?", "prediction_mode_conflict", "prediction_mode_conflict"],
  ["edit-code", "What prints?", "prediction_mode_conflict", "prediction_mode_conflict"],
] as const)(
  "one actionable %s mode mismatch including its warning",
  (mode, prediction, issue, action) => {
    const f = fixture();
    blocks(f, [{ ...code, mode, prediction }, quiz()]);
    // Exercise the scorecard both alone and with the corresponding static finding.
    expect(byDim(f, "pedagogy").metrics.runnableBlocksWithMatchingModePct).toBe(0);
    const report = checkTrack({
      topics: ["queue"],
      edges: [],
      topicsContent: [{ slug: "queue", topicId: "t", lessons: [{ ...lesson(f), title: "Queue" }] }],
    });
    f.report.issues = report.issues.filter((i) => i.code === issue);
    expect(f.report.issues).toHaveLength(1);
    const result = scoreTrack(f);
    expect(result.nextActions).toMatchObject([
      {
        code: action,
        targetId: "demo",
        suggestedTool: "edit_lesson_blocks",
        message: expect.stringContaining(mode),
        estimatedGain: 100 - result.overallScore,
      },
    ]);
  },
);

test("size is observable, not a repair or a reason to downgrade the same teaching", () => {
  function checked(long: boolean) {
    const f = fixture();
    const t = f.topics[0]!;
    const sql = (i: number) => ({
      id: "query-" + i,
      type: "code" as const,
      language: "sql",
      code: "select 1;\n".repeat(long ? 175 : 1),
    });
    const trace = "The first arrival leaves first. ";
    const b = [
      { ...prose, markdown: trace.repeat(long ? 550 : 1) },
      ...Array.from({ length: long ? 4 : 1 }, (_, i) => sql(i)),
      ...Array.from({ length: long ? 8 : 1 }, (_, i) => ({
        ...prose,
        id: "detail-" + i,
        markdown: "Trace the queue.",
      })),
      { type: "link" as const, id: "reference", title: "Queue", url: "https://example.org" },
      quiz(),
    ];
    blocks(f, b);
    f.report = checkTrack({
      topics: ["queue"],
      edges: [],
      track: { slug: "queue", audience: "Beginners", sources: { docs: ["https://example.org"] } },
      topicsContent: [
        {
          slug: "queue",
          topicId: t.id,
          objectives: ["Trace", "Identify", "Apply"],
          lessons: [{ ...lesson(f), title: "Queue" }],
        },
      ],
    });
    return f;
  }
  const short = checked(false);
  const long = checked(true);
  expect(short.report.issues.map((i) => i.code)).toEqual(["topic_lesson_count"]);
  expect(long.report.issues.map((i) => i.code).sort()).toEqual([
    "lesson_code_too_long",
    "lesson_text_too_long",
    "lesson_too_many_blocks",
    "lesson_too_many_code_blocks",
    "topic_lesson_count",
  ]);
  const shortScore = scoreTrack(short);
  const longScore = scoreTrack(long);
  expect(byDim(short, "pedagogy").metrics.lessonsWithinTimeLimitPct).toBe(100);
  expect(byDim(long, "pedagogy").metrics.lessonsWithinTimeLimitPct).toBe(0);
  expect(byDim(long, "structure").metrics).toMatchObject({ warnings: 5, sizeAdvisories: 5 });
  expect(longScore.dimensions.map((d) => d.score)).toEqual(
    shortScore.dimensions.map((d) => d.score),
  );
  for (const result of [shortScore, longScore]) {
    expect(result).toMatchObject({ overallScore: 100, tier: "flagship", nextActions: [] });
  }
  long.report.issues.push(warning);
  expect(scoreTrack(long)).toMatchObject({
    tier: "invite_ready",
    nextActions: [{ code: warning.code }],
  });
  expect(byDim(long, "structure").score).toBeLessThan(100);
});

test("a short Theory Lesson needs no padding or separate Track Exercise", () => {
  const f = fixture();
  const t = f.topics[0]!;
  // Only the second Lesson has a Quiz. No Exercise points at the introduction.
  const intro = {
    id: "intro",
    position: 0,
    terms: [],
    blocks: [{ ...prose, markdown: "In a queue, the first arrival leaves first." }],
  };
  const practice = {
    ...lesson(f),
    position: 1,
    terms: [],
    blocks: [{ ...prose, markdown: "Add A to the queue and then B. Remove A first." }, quiz()],
  };
  f.topics = [{ ...t, lessons: [intro, practice] }];
  f.audit.lessons = [intro, practice].map(({ id }) => ({ id, rubric: assessed }));
  f.report = checkTrack({
    topics: ["queue"],
    edges: [],
    track: {
      slug: "queue",
      audience: "Beginners",
      sources: { docs: ["https://example.org/queues"] },
    },
    topicsContent: [
      {
        slug: "queue",
        topicId: t.id,
        objectives: ["Trace", "Identify", "Apply"],
        lessons: [intro, practice].map((l) => ({ ...l, title: l.id })),
      },
    ],
  });
  expect(f.report.issues).toEqual([]);
  f.verifications = f.verifications.filter((v) => v.kind !== "output");
  expect(scoreTrack(f)).toMatchObject({ overallScore: 100, nextActions: [] });
  expect(byDim(f, "quizzes").metrics.lessonsWithQuizPct).toBe(50);
  expect(byDim(f, "pedagogy").metrics).toMatchObject({
    lessonsInReadingBandPct: 0,
    topicsWithDiagramPct: 0,
    runnableBlocksWithPredictionPct: null,
    runnableBlocksWithMatchingModePct: null,
  });
  const structure = lessonStructure(f.topics);
  f.exercises = [];
  expect(lessonStructure(f.topics)).toEqual(structure);
  expect(byDim(f, "pedagogy").score).toBe(100);
  expect(byDim(f, "practice").score).toBeLessThan(100);
});

test("the same Block id in two Lessons yields one repair per missing prompt", () => {
  const f = fixture();
  const lessons = ["first", "second"].map((id, position) => ({
    id,
    position,
    title: id,
    terms: [],
    blocks: [{ ...code, mode: "predict-output" as const, prediction: undefined }],
  }));
  f.topics = [{ ...f.topics[0]!, lessons }];
  f.report = checkTrack({
    topics: ["queue"],
    edges: [],
    topicsContent: [{ slug: "queue", topicId: "t", lessons }],
  });
  const actions = scoreTrack(f).nextActions.filter((a) => a.targetId === "demo");
  expect(actions).toMatchObject([
    { code: "missing_prediction", message: expect.stringContaining("Lesson first") },
    { code: "missing_prediction", message: expect.stringContaining("Lesson second") },
  ]);
  expect(actions[0]!.estimatedGain).toBe(actions[1]!.estimatedGain);
});

test("every original Lesson needs all five strong axes, even when every technical measure is perfect", () => {
  const f = fixture();
  f.audit.lessons = [{ id: "another", rubric: assessed }];
  const missing = scoreTrack(f);
  expect(missing).toMatchObject({
    tier: "invite_ready",
    overallScore: 94,
    uncappedScore: 100,
    blockers: [{ code: "flagship_needs_rubrics" }],
    editorial: {
      minimum: 4,
      rubricScope: "original",
      lessonCounts: { current: 0, missing: 1, stale: 0, weak: 0 },
      trackStatus: "current",
    },
    nextActions: [
      {
        code: "lesson_rubric_missing",
        lessonId: "l",
        axis: "all",
        suggestedTool: "record_lesson_rubrics",
      },
    ],
  });
  const high = { accuracy: 5, clarity: 5, practice: 5, pacing: 5, style: 5 };
  const clarity = {
    blockId: "flow",
    nextBlockId: "quiz",
    comment: "The diagram omits arrival times.",
    correction: "Label both arrivals before asking about service order.",
  };
  const lessons = Array.from({ length: 60 }, (_, i) => ({
    ...lesson(f),
    id: i ? "l" + i : "l",
    position: i,
  }));
  f.topics = [{ ...f.topics[0]!, lessons }];
  f.audit.lessons = lessons.map(({ id }) => ({
    id,
    rubric:
      id === "l59"
        ? {
            ...assessed,
            ...high,
            clarity: 2,
            weakAxes: ["clarity"],
            findings: { ...assessed.findings, clarity },
          }
        : { ...assessed, ...high },
  }));
  const weak = scoreTrack(f);
  expect(weak).toMatchObject({
    tier: "invite_ready",
    overallScore: 94,
    uncappedScore: 100,
    editorial: { lessonCounts: { current: 60, weak: 1 } },
    nextActions: [
      {
        code: "lesson_rubric_weak",
        lessonId: "l59",
        axis: "clarity",
        score: 2,
        ...clarity,
        suggestedTool: "edit_lesson_blocks",
        message: expect.stringContaining(clarity.correction),
      },
    ],
  });
  expect(weak.dimensions).toEqual(missing.dimensions);
  f.audit.lessons = lessons.map(({ id }) => ({ id, rubric: assessed }));
  expect(scoreTrack(f)).toMatchObject({ tier: "flagship", overallScore: 100, nextActions: [] });
});

test("Track grades cannot replace Lesson grades or overcome missing flows", () => {
  const f = fixture();
  f.audit.latestRubric = null;
  expect(scoreTrack(f)).toMatchObject({
    tier: "invite_ready",
    overallScore: 94,
    nextActions: [{ code: "track_rubric_missing", suggestedTool: "finish_audit_run" }],
  });
  const grade = { ...strong, pacing: 3, comment: "Service order precedes arrival times." };
  f.audit.latestRubric = { ...grade, stale: true };
  expect(scoreTrack(f).editorial.issues).toEqual([
    { code: "track_rubric_stale", axis: "all", suggestedTool: "finish_audit_run" },
  ]);
  f.audit.latestRubric.stale = false;
  expect(scoreTrack(f)).toMatchObject({
    tier: "invite_ready",
    overallScore: 94,
    nextActions: [{ code: "track_rubric_weak", axis: "pacing", score: 3, comment: grade.comment }],
  });
  f.audit.latestRubric = { ...strong, stale: false };
  for (const flow of ["topic_flow", "track_flow"]) {
    f.audit.items = clean.audit.items.filter((item) => item.subject !== flow);
    expect(scoreTrack(f)).toMatchObject({
      tier: "invite_ready",
      nextActions: [{ code: "audit_" + flow + "_unchecked" }],
    });
  }
});

test("repairs respect prerequisites, then impact, and all remain visible past the action limit", () => {
  const f = fixture();
  const t = f.topics[0]!;
  const extra = ["dependent", "independent", "prerequisite"].map((id, i) => ({
    ...t,
    id,
    position: i + 1,
    lessons: [{ ...lesson(f), id }],
  }));
  const rest = Array.from({ length: 24 }, (_, i) => ({
    ...lesson(f),
    id: "extra" + i,
    position: i + 1,
  }));
  f.topics = [...extra, { ...t, position: 4, lessons: [...rest.reverse(), lesson(f)] }];
  f.edges = [{ fromTopicId: "prerequisite", toTopicId: "dependent" }];
  f.audit.items = [...f.audit.items, ...extra.map(({ id }) => ({ ...f.audit.items[2]!, id }))];
  f.exercises = f.exercises.map((x) => ({
    ...x,
    relatedLessons: ["l", ...extra.map((t) => t.id)],
    unlockedBy: ["dependent"],
  }));
  f.audit.latestRubric = null;
  f.audit.lessons = ["dependent", "independent"].map((id) => ({
    id,
    rubric: {
      ...assessed,
      clarity: id === "dependent" ? 1 : 2,
      style: 3,
      weakAxes: ["clarity", "style"],
      findings: {
        ...assessed.findings,
        clarity: { ...assessed.findings.clarity, correction: "Add times." },
        style: { ...assessed.findings.style, correction: "Use arrival throughout." },
      },
    },
  }));
  const card = scoreTrack(f);
  expect(card.nextActions).toHaveLength(20);
  expect(card.totalActionCount).toBe(31);
  expect(card.editorial.issues).toHaveLength(31);
  expect(card.nextActions.slice(0, 7).map((a) => [a.lessonId, a.axis])).toEqual([
    ["independent", "clarity"],
    ["independent", "style"],
    ["prerequisite", "all"],
    ["dependent", "clarity"],
    ["dependent", "style"],
    ["l", "all"],
    ["extra0", "all"],
  ]);
  expect(card.editorial.issues.at(-2)).toMatchObject({ lessonId: "extra23" });
  expect(card.editorial.issues.at(-1)).toMatchObject({ code: "track_rubric_missing" });
  f.topics = [...f.topics].reverse();
  expect(scoreTrack(f)).toEqual(card);
});

test.each([1, 2, 3])(
  "a nonprogramming Track can qualify with %i kinds and no Runner targets",
  (kinds) => {
    const f = fixture();
    f.track.description = "Follow the queue at a ticket counter.";
    f.exercises = f.exercises.slice(1, kinds + 1);
    for (const { body } of f.exercises) body.difficulty = "medium";
    f.audit.items = [
      ...f.audit.items.filter((item) => item.group !== "exercises"),
      ...f.exercises.map(greenExercise),
    ];
    f.verifications = [];
    blocks(f, [
      {
        ...prose,
        markdown:
          "The queue serves the earliest arrival. A smaller group arriving later still waits.",
      },
      diagram,
      quiz(),
    ]);
    const result = scoreTrack(f);
    expect(result).toMatchObject({ tier: "flagship", overallScore: 100, nextActions: [] });
    expect(byDim(f, "practice")).toMatchObject({
      score: 100,
      metrics: { kindsCovered: kinds, hasEasyEntry: 0, exercisesWithVisibleAndHiddenPct: null },
    });
    expect(result.dimensions.find((d) => d.key === "execution")!.applicable).toBe(false);
    f.audit.lessons = [];
    expect(scoreTrack(f)).toMatchObject({
      tier: "invite_ready",
      dimensions: result.dimensions,
      editorial: { lessonCounts: { missing: 1 } },
    });
  },
);

test("current rows cannot certify an invisible or unpublished target", () => {
  const f = fixture();
  f.translations.visibleLanguages = ["en"];
  expect(scoreTrack(f)).toMatchObject({
    tier: "invite_ready",
    blockers: [{ code: "flagship_needs_second_language" }],
  });
  f.translations.availableLanguages = ["en"];
  const draft = scoreTrack(f);
  expect(draft.unpublishedLanguages).toEqual(["ru"]);
  expect(draft.blockers.map((b) => b.code)).toContain("language_not_available");
  expect(byDim(f, "multilingual").score).toBe(100);
  expect(draft.nextActions).toMatchObject([
    { code: "language_not_available", estimatedGain: 100 - draft.overallScore },
  ]);
});

test("several gaps count once per entity and a stale row stays stale", () => {
  const f = fixture();
  const translation = f.translations.exercises![0]!.languages[1]!;
  translation.missingFields = [{ patchPath: "introduction" }, { patchPath: "statement.goal" }];
  expect(byDim(f, "multilingual").metrics).toMatchObject({ missing: 1, stale: 0 });
  expect(scoreTrack(f).nextActions).toMatchObject([
    { targetId: "x0", code: "translation_missing", language: "ru" },
  ]);
  translation.status = "stale";
  expect(byDim(f, "multilingual").metrics).toMatchObject({ missing: 0, stale: 1 });
});
