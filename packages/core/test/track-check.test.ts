import { expect, test } from "vite-plus/test";
import {
  ANSWER_SKEW_MIN_QUESTIONS,
  ANSWER_SKEW_TRACK_MILD_MIN_QUESTIONS,
  checkTrack,
  checkTrackGraph,
  lessonSizeWarnings,
  lessonTermOccurrences,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  MIN_TRACK_DESCRIPTION_LENGTH,
  QUIZ_NEAR_DUPLICATE_MIN_LENGTH,
  type TrackCheckLesson,
  trackPublishBlockedMessage,
  ExerciseV2Input,
  exerciseV2Issues,
} from "@startodel/core";

const topic = {
  slug: "event-loop",
  topicId: "topic-1",
};
const lessonId = "lesson-1";

function theory(id = "idea", markdown = "One mechanism, traced on a small example.") {
  return { type: "theory", id, markdown };
}

function quiz(questions: Record<string, unknown>[], id = "check") {
  return { type: "quiz", id, questions };
}

let questionNumber = 0;
function question(correctIndex: number, options = ["first", "second", "third"]) {
  questionNumber += 1;
  return {
    prompt: `Run order ${questionNumber}`,
    options: options.map((text, index) =>
      index === correctIndex ? { text } : { text, feedback: `Not ${text}.` },
    ),
    correctIndex,
    variants: [{ prompt: `Order check ${questionNumber}` }],
  };
}

function lesson(blocks: unknown, id = lessonId, title = "When a timer runs") {
  return { id, title, blocks };
}

test("check_track locates legacy Quiz text in original and translated Blocks", () => {
  const block = quiz([
    { prompt: "> quote", options: [{ text: "a" }, { text: "![alt](url)" }], correctIndex: 0 },
  ]);
  const report = checkTrack({
    topics: [topic.slug],
    edges: [],
    topicsContent: [
      {
        ...topic,
        lessons: [
          {
            ...lesson([block]),
            translations: [
              {
                language: "ru",
                sourceRevision: 1,
                blocks: {
                  check: {
                    type: "quiz",
                    questions: [
                      {
                        prompt: "?",
                        options: [
                          { text: "1. list" },
                          { text: "b", feedback: "Второй вариант\nневерен." },
                        ],
                      },
                    ],
                  },
                },
              },
            ],
          },
        ],
      },
    ],
  });
  expect(report.ok).toBe(false);
  const found = report.issues.filter((issue) => issue.code === "quiz_invalid_text");
  expect(found).toHaveLength(4);
  expect(report.issues.filter((i) => i.code === "quiz_option_position_reference")).toMatchObject([
    {
      language: "ru",
      optionIndex: 1,
      patchPath: "questions[0].options[1].feedback",
      severity: "warning",
    },
  ]);
  for (const [patchPath, language, optionIndex] of [
    ["questions[0].prompt", undefined, undefined],
    ["questions[0].options[1].text", undefined, 1],
    ["questions[0].options[0].text", "ru", 0],
    ["questions[0].options[1].feedback", "ru", 1],
  ]) {
    const issue = found.find((item) => item.patchPath === patchPath && item.language === language);
    expect(issue).toMatchObject({
      lessonId,
      blockId: "check",
      severity: "error",
      questionIndex: 0,
    });
    expect(issue?.optionIndex).toBe(optionIndex);
    expect(issue?.message).toContain("questions[0].code");
  }
});

test("code_line_too_long locates the worst line of each Lesson file or Quiz snippet", () => {
  const within = "🌿".repeat(80);
  const wrapped = [within, "a".repeat(81), "b".repeat(84)].join("\r\n");
  const code = (source: string) => ({ language: "js", source });
  const q = { ...question(0), code: code(wrapped), variants: [{ code: code(wrapped) }] };
  const blocks = [
    { type: "code", id: "single", code: wrapped },
    {
      type: "code",
      id: "group",
      files: [
        { path: "a.js", code: within },
        { path: "b.js", code: wrapped },
      ],
    },
    quiz([q, { ...question(0), code: code(within), variants: [{ code: code(within) }] }]),
    theory("long-prose", "word ".repeat(30)),
    { type: "code", id: "exact", code: within },
  ];
  const report = checkTrack({
    topics: [topic.slug],
    edges: [],
    topicsContent: [{ ...topic, lessons: [lesson(blocks)] }],
  });
  const findings = report.issues.filter(({ code }) => code === "code_line_too_long");
  expect(report.ok).toBe(true);
  expect(findings.map(({ blockId, patchPath }) => [blockId, patchPath])).toEqual(
    expect.arrayContaining([
      ["single", "code"],
      ["group", "files[1].code"],
      ["check", "questions[0].code.source"],
      ["check", "questions[0].variants[0].code.source"],
    ]),
  );
  expect(findings).toHaveLength(4);
  for (const finding of findings) {
    expect(finding).toMatchObject({ lessonId, severity: "warning" });
    expect(finding.message).toMatch(/Line 3 .*84 characters/);
  }
});

test("legacy Quiz prompt fences are checked without counting surrounding prose", () => {
  const fence = `The question is ${"long ".repeat(30)}\n\n~~~js\n${"a".repeat(81)}\n~~~`;
  const block = quiz([{ ...question(0), prompt: fence, variants: [{ prompt: fence }] }]);
  const report = checkTrack({
    topics: [topic.slug],
    edges: [],
    topicsContent: [{ ...topic, lessons: [lesson([block])] }],
  });
  const findings = report.issues.filter(({ code }) => code === "code_line_too_long");
  expect(findings).toHaveLength(2);
  expect(new Set(findings.map(({ patchPath }) => patchPath))).toEqual(
    new Set(["questions[0].prompt", "questions[0].variants[0].prompt"]),
  );
  for (const finding of findings) expect(finding.message).toMatch(/Line 4 .*81 characters/);
  // A multiline prompt already violates the independent inline-only Quiz contract.
  expect(report.issues.some(({ code }) => code === "quiz_invalid_text")).toBe(true);
});

function lessonCountMessage(slug: string, count: number) {
  const noun = count === 1 ? "Lesson" : "Lessons";
  return `Topic ${slug} has ${count} ${noun}. The recommended range is 2–6.`;
}

const referenceBlocks = [
  theory("trace", "The current task finishes before the timer callback runs. ".repeat(90)),
  {
    type: "diagram",
    id: "flow",
    title: "Queue",
    source: "flowchart LR\nA --> B",
    caption: "The task finishes before the timer runs.",
  },
  {
    type: "link",
    id: "docs",
    title: "Timers",
    url: "https://nodejs.org/api/timers.html",
    note: "Find the default timer delay.",
  },
];

/** Two Lessons inside the recommended range, with Quizzes that are not skewed. */
function inRangeLessons() {
  return [
    lesson([...referenceBlocks, theory(), quiz([question(0), question(1)])]),
    lesson(
      [...referenceBlocks, theory("next"), quiz([question(1), question(0)], "next")],
      "lesson-2",
      "The next turn",
    ),
  ];
}

function report(lessons: ReturnType<typeof lesson>[], extra: Record<string, unknown> = {}) {
  return checkTrack({
    topics: [topic.slug],
    edges: [],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent: [{ ...topic, lessons }],
    ...extra,
  });
}

test("graph-only input matches checkTrackGraph", () => {
  const input = {
    topics: ["event-loop", "microtasks", "promises"],
    edges: [
      { from: "event-loop", to: "microtasks" },
      { from: "promises", to: "microtasks" },
    ],
    proposedEdges: [{ from: "microtasks", to: "timers" }],
  };
  expect(checkTrack(input)).toEqual(checkTrackGraph(input));
});

test("a Topic with no Lessons is an error, in Track order", () => {
  const issues = checkTrack({
    topics: ["streams", "event-loop"],
    edges: [],
    topicsContent: [
      { slug: "streams", topicId: "t-streams", lessons: [] },
      { slug: "event-loop", topicId: "t-loop", lessons: [] },
    ],
  }).issues.filter((issue) => issue.code === "topic_without_lessons");
  expect(issues).toEqual([
    {
      code: "topic_without_lessons",
      severity: "error",
      slugs: ["streams"],
      topicId: "t-streams",
      message: "Topic streams has no Lessons.",
    },
    {
      code: "topic_without_lessons",
      severity: "error",
      slugs: ["event-loop"],
      topicId: "t-loop",
      message: "Topic event-loop has no Lessons.",
    },
  ]);
});

function checkSummary(summary: string | null | undefined, lessons = inRangeLessons()) {
  return checkTrack({
    topics: [topic.slug],
    edges: [],
    topicsContent: [{ ...topic, summary, lessons }],
  });
}

test("a multiline Topic summary warns once even when the Topic has no Lessons", () => {
  const { issues } = checkSummary("- Trace the queue.\n- Predict the next callback.", []);
  expect(issues.filter((issue) => issue.code === "topic_summary_not_plain_text")).toEqual([
    {
      code: "topic_summary_not_plain_text",
      severity: "warning",
      slugs: [topic.slug],
      topicId: topic.topicId,
      message:
        "The summary for Topic event-loop should state its problem or core mental model in one short plain-text sentence without Markdown, lists or line breaks.",
    },
  ]);
});

test("line breaks and leading list or heading markers in a Topic summary are advisory", () => {
  for (const summary of [
    "Trace the queue.\n",
    "\rTrace the queue.",
    "- Trace",
    "  * Trace",
    "\t+ Trace",
    "• Trace",
    "12. Trace",
    "1. ",
    "1) Trace",
    "# Trace",
    "###### Trace",
  ]) {
    const result = checkSummary(summary);
    expect(result.ok, summary).toBe(true);
    const codes = result.issues.map((issue) => issue.code);
    expect(codes, summary).toEqual(["topic_summary_not_plain_text"]);
  }
});

test("plain text, inline punctuation and empty Topic summaries pass the summary check", () => {
  for (const summary of [
    "Trace the event-loop phases. Predict the next callback.",
    "3.5 seconds elapse before the timer fires.",
    "Compare `poll` and *check* — two phases.",
    "####### Trace",
    "-\tTrace",
    "",
    " \r\n\t",
    null,
    undefined,
  ]) {
    expect(checkSummary(summary).issues, String(summary)).toEqual([]);
  }
});

test("a Topic outside the recommended Lesson count warns, and zero Lessons stays an error only", () => {
  function counted(count: number) {
    return report(
      Array.from({ length: count }, (_, index) =>
        lesson(
          [...referenceBlocks, theory(), quiz([question(index % 3), question((index + 1) % 3)])],
          `lesson-${index}`,
          `Part ${index}`,
        ),
      ),
    );
  }
  for (const count of [2, 3, 4, 5, 6]) expect(counted(count).issues, String(count)).toEqual([]);
  for (const count of [1, 7]) {
    const result = counted(count);
    expect(result.ok, String(count)).toBe(true);
    expect(result.issues, String(count)).toEqual([
      {
        code: "topic_lesson_count",
        severity: "warning",
        slugs: ["event-loop"],
        topicId: topic.topicId,
        message: lessonCountMessage("event-loop", count),
      },
    ]);
    const blocked = trackPublishBlockedMessage(result.issues);
    expect(blocked).not.toContain("event-loop");
    expect(blocked).not.toContain("recommended range");
  }
  const ready = [...referenceBlocks, theory(), quiz([question(0), question(1)])];
  const empty = checkTrack({
    topics: ["streams", "event-loop"],
    edges: [{ from: "streams", to: "event-loop" }],
    topicsContent: [
      { slug: "streams", topicId: "t-streams", lessons: [] },
      { ...topic, lessons: [lesson(ready)] },
    ],
  });
  expect(empty.ok).toBe(false);
  expect(empty.issues.map((issue) => issue.code)).toEqual([
    "topic_without_lessons",
    "topic_lesson_count",
  ]);
  expect(empty.issues[0]).toMatchObject({ slugs: ["streams"] });
  expect(empty.issues[1]).toMatchObject({
    code: "topic_lesson_count",
    slugs: ["event-loop"],
    message: lessonCountMessage("event-loop", 1),
  });
  expect(trackPublishBlockedMessage(empty.issues)).toBe(
    "This Track cannot be published until these errors are fixed:\n- Topic streams has no Lessons.",
  );
});

test("a Lesson with no Blocks is an error and does not also warn about a missing Quiz", () => {
  const result = report([lesson([])]);
  expect(result.ok).toBe(false);
  expect(result.issues.filter((issue) => issue.lessonId === lessonId)).toEqual([
    {
      code: "lesson_without_blocks",
      severity: "error",
      slugs: ["event-loop"],
      topicId: topic.topicId,
      lessonId,
      message: `Lesson "When a timer runs" (${lessonId}) in event-loop has no Blocks.`,
    },
  ]);
});

test("Quiz questions report a bad correctIndex, too few options and duplicates", () => {
  const result = report([
    lesson([
      quiz([
        {
          prompt: "Missing",
          options: [{ text: "a" }, { text: "b", feedback: "Not a." }],
          variants: [{ prompt: "Missing again" }],
        },
        {
          prompt: "High",
          options: [{ text: "a" }, { text: "b", feedback: "Not a." }],
          correctIndex: 2,
          variants: [{ prompt: "High again" }],
        },
        {
          prompt: "Fraction",
          options: [{ text: "a" }, { text: "b", feedback: "Not a." }],
          correctIndex: 0.5,
          variants: [{ prompt: "Fraction again" }],
        },
        {
          prompt: "Negative",
          options: [{ text: "a" }, { text: "b", feedback: "Not a." }],
          correctIndex: -1,
          variants: [{ prompt: "Negative again" }],
        },
        {
          prompt: "One",
          options: [{ text: "only" }],
          correctIndex: 0,
          variants: [{ prompt: "One again" }],
        },
        {
          prompt: "Copied",
          options: [{ text: "same" }, { text: " same ", feedback: "Same text." }],
          correctIndex: 0,
          variants: [{ prompt: "Copied again" }],
        },
        question(1),
      ]),
      quiz([], "empty"),
    ]),
  ]);
  expect(result.ok).toBe(false);
  const quizIssues = result.issues.filter((issue) => issue.code.startsWith("quiz_"));
  expect(quizIssues.map((issue) => [issue.code, issue.message])).toEqual([
    [
      "quiz_correct_index",
      `Quiz question 1 in Lesson "When a timer runs" (${lessonId}), Block check, has a correctIndex that is missing or out of range.`,
    ],
    [
      "quiz_correct_index",
      `Quiz question 2 in Lesson "When a timer runs" (${lessonId}), Block check, has a correctIndex that is missing or out of range.`,
    ],
    [
      "quiz_correct_index",
      `Quiz question 3 in Lesson "When a timer runs" (${lessonId}), Block check, has a correctIndex that is missing or out of range.`,
    ],
    [
      "quiz_correct_index",
      `Quiz question 4 in Lesson "When a timer runs" (${lessonId}), Block check, has a correctIndex that is missing or out of range.`,
    ],
    [
      "quiz_too_few_options",
      `Quiz Block empty in Lesson "When a timer runs" (${lessonId}) has no questions.`,
    ],
    [
      "quiz_too_few_options",
      `Quiz question 5 in Lesson "When a timer runs" (${lessonId}), Block check, has fewer than 2 options.`,
    ],
    [
      "quiz_duplicate_options",
      `Quiz question 6 in Lesson "When a timer runs" (${lessonId}), Block check, has duplicate options.`,
    ],
  ]);
  expect(
    quizIssues.map(({ blockId, questionIndex, optionIndex, patchPath }) => [
      blockId,
      questionIndex,
      optionIndex,
      patchPath,
    ]),
  ).toEqual([
    ["check", 0, undefined, "questions[0].correctIndex"],
    ["check", 1, undefined, "questions[1].correctIndex"],
    ["check", 2, undefined, "questions[2].correctIndex"],
    ["check", 3, undefined, "questions[3].correctIndex"],
    ["empty", undefined, undefined, "questions"],
    ["check", 4, undefined, "questions[4].options"],
    ["check", 5, 1, "questions[5].options[1].text"],
  ]);
  expect(
    quizIssues.every((issue) => issue.topicId === topic.topicId && issue.lessonId === lessonId),
  ).toBe(true);
});

test("a valid Lesson with a Quiz and a long enough description has no issues", () => {
  expect(report(inRangeLessons()).issues).toEqual([]);
});

test("correct answers skewed inside a Lesson and across the Track are warnings", () => {
  const skewed = quiz([question(1), question(1), question(1), question(1), question(0)], "skewed");
  const lessonReport = report([lesson([theory(), skewed])]);
  expect(lessonReport.ok).toBe(true);
  expect(lessonReport.issues.map((issue) => issue.code)).toEqual([
    "topic_lesson_count",
    "answer_skew_lesson",
    "answer_skew_track",
    "track_without_links",
    "topic_without_diagram",
  ]);
  expect(lessonReport.issues.find((issue) => issue.code === "answer_skew_lesson")).toMatchObject({
    severity: "warning",
    slugs: ["event-loop"],
    lessonId,
    message: expect.stringContaining(`4 of 5 correct answers at correctIndex 1`),
  });

  const spread = checkTrack({
    topics: ["event-loop", "microtasks"],
    edges: [{ from: "event-loop", to: "microtasks" }],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent: [
      {
        ...topic,
        lessons: [lesson([theory(), quiz([question(0), question(0)])], "lesson-a", "First")],
      },
      {
        slug: "microtasks",
        topicId: "topic-2",
        lessons: [lesson([theory(), quiz([question(0), question(0)])], "lesson-b", "Second")],
      },
    ],
  });
  expect(spread.ok).toBe(true);
  expect(spread.issues.find((issue) => issue.code === "answer_skew_lesson")).toBeUndefined();
  expect(spread.issues.find((issue) => issue.code === "answer_skew_track")).toMatchObject({
    severity: "warning",
    slugs: ["event-loop", "microtasks"],
    message: "The Track has 4 of 4 correct answers at correctIndex 0.",
  });
  expect(ANSWER_SKEW_MIN_QUESTIONS).toBe(4);
});

test("three of four answers warn and three of five do not", () => {
  expect(
    report([lesson([quiz([question(0), question(0), question(0), question(1)])])]).issues.map(
      (issue) => issue.code,
    ),
  ).toContain("answer_skew_lesson");
  expect(
    report([
      lesson([quiz([question(0), question(0), question(0), question(1), question(2)])]),
    ]).issues.map((issue) => issue.code),
  ).toEqual(["topic_lesson_count", "track_without_links", "topic_without_diagram"]);
});

test("an out-of-range correctIndex is excluded from the skew count", () => {
  const result = report([
    lesson([
      quiz([
        question(1),
        question(1),
        question(1),
        question(1),
        {
          prompt: "Broken",
          options: [{ text: "a" }, { text: "b", feedback: "Not a." }],
          correctIndex: 9,
          variants: [{ prompt: "Broken again" }],
        },
      ]),
    ]),
  ]);
  expect(result.issues.map((issue) => issue.code)).toEqual([
    "quiz_correct_index",
    "topic_lesson_count",
    "answer_skew_lesson",
    "answer_skew_track",
    "track_without_links",
    "topic_without_diagram",
  ]);
});

test("a Lesson with Blocks and no Quiz is a warning", () => {
  const result = report([lesson([...referenceBlocks, theory()])]);
  expect(result).toEqual({
    ok: true,
    issues: [
      {
        code: "topic_lesson_count",
        severity: "warning",
        slugs: ["event-loop"],
        topicId: topic.topicId,
        message: lessonCountMessage("event-loop", 1),
      },
      {
        code: "lesson_without_quiz",
        severity: "warning",
        slugs: ["event-loop"],
        topicId: topic.topicId,
        lessonId,
        message: `Lesson "When a timer runs" (${lessonId}) in event-loop has no Quiz.`,
      },
      {
        code: "topic_without_quiz",
        severity: "warning",
        slugs: ["event-loop"],
        topicId: topic.topicId,
        message: expect.stringContaining("Mastery 2"),
      },
    ],
  });
});

test("an oversized Lesson warns for Blocks, text and Code Blocks without failing", () => {
  const code = (id: string) => ({ type: "code", id, language: "js", code: "console.log(1)" });
  const blocks = [
    theory("prose", "x".repeat(MAX_LESSON_TEXT_LENGTH)),
    ...Array.from({ length: MAX_LESSON_BLOCKS }, (_, index) => theory("b" + index, "short")),
    ...Array.from({ length: MAX_LESSON_CODE_BLOCKS + 1 }, (_, index) => code("c" + index)),
  ];
  const result = report([lesson(blocks)]);
  expect(result.ok).toBe(true);
  expect(
    result.issues.map((issue) => issue.code).filter((code) => code.startsWith("lesson_")),
  ).toEqual([
    "lesson_without_quiz",
    "lesson_too_many_blocks",
    "lesson_text_too_long",
    "lesson_too_many_code_blocks",
  ]);
  expect(result.issues.find((issue) => issue.code === "lesson_too_many_blocks")?.message).toContain(
    `${blocks.length} Blocks`,
  );
  expect(
    result.issues.find((issue) => issue.code === "lesson_too_many_code_blocks")?.message,
  ).toContain(`${MAX_LESSON_CODE_BLOCKS + 1} Code Blocks`);
});

test("a Lesson at each size maximum does not warn about size", () => {
  const blocks = [
    theory("prose", "x".repeat(MAX_LESSON_TEXT_LENGTH - "Title".length)),
    ...Array.from({ length: MAX_LESSON_BLOCKS - 1 - MAX_LESSON_CODE_BLOCKS }, (_, index) =>
      theory("b" + index, ""),
    ),
    ...Array.from({ length: MAX_LESSON_CODE_BLOCKS }, (_, index) => ({
      type: "code",
      id: "c" + index,
      language: "js",
      code: "",
      title: index === 0 ? "Title" : undefined,
    })),
  ];
  expect(blocks).toHaveLength(MAX_LESSON_BLOCKS);
  const codes = report([lesson(blocks)]).issues.map((issue) => issue.code);
  expect(codes).not.toContain("lesson_too_many_blocks");
  expect(codes).not.toContain("lesson_text_too_long");
  expect(codes).not.toContain("lesson_code_too_long");
  expect(codes).not.toContain("lesson_too_many_code_blocks");
});

test("Code Block source warns apart from learner-facing text", () => {
  const blocks = [
    theory("note", "Short."),
    {
      type: "code",
      id: "sample",
      language: "js",
      code: `// comment\n${"x".repeat(MAX_LESSON_CODE_LENGTH)}`,
      explanation: "The comment is part of the example.",
    },
  ];
  const result = report([lesson(blocks)]);
  expect(result.ok).toBe(true);
  expect(result.issues.map((issue) => issue.code)).toContain("lesson_code_too_long");
  expect(result.issues.map((issue) => issue.code)).not.toContain("lesson_text_too_long");
  expect(result.issues.find((issue) => issue.code === "lesson_code_too_long")?.message).toContain(
    "characters of code",
  );
});

test("empty and very short Track descriptions warn, and a long enough one does not", () => {
  const lessons = inRangeLessons();
  for (const description of [null, "", "   "]) {
    expect(report(lessons, { description }).issues).toEqual([
      {
        code: "short_track_description",
        severity: "warning",
        slugs: [],
        message: "Track description is empty.",
      },
    ]);
  }
  const short = "x".repeat(MIN_TRACK_DESCRIPTION_LENGTH - 1);
  expect(report(lessons, { description: `  ${short}  ` }).issues[0]).toMatchObject({
    code: "short_track_description",
    message: `Track description is very short (${short.length} characters). Write at least ${MIN_TRACK_DESCRIPTION_LENGTH}.`,
  });
  expect(report(lessons, { description: "x".repeat(MIN_TRACK_DESCRIPTION_LENGTH) }).issues).toEqual(
    [],
  );
});

test("content errors keep graph errors and do not block on warnings", () => {
  const result = checkTrack({
    topics: ["event-loop", "microtasks"],
    edges: [{ from: "microtasks", to: "event-loop" }],
    description: "short",
    topicsContent: [
      { ...topic, lessons: [] },
      { slug: "microtasks", topicId: "topic-2", lessons: [lesson([theory()])] },
    ],
  });
  expect(result.ok).toBe(false);
  expect(result.issues.map((issue) => issue.code)).toEqual([
    "topic_without_lessons",
    "backwards_edge",
    "missing_prerequisite",
    "topic_lesson_count",
    "lesson_without_quiz",
    "topic_without_quiz",
    "track_without_links",
    "topic_without_diagram",
    "lesson_too_short",
    "short_track_description",
  ]);
  expect(result.issues.find((issue) => issue.code === "topic_lesson_count")).toMatchObject({
    slugs: ["microtasks"],
    message: lessonCountMessage("microtasks", 1),
  });
  expect(trackPublishBlockedMessage(result.issues)).toBe(
    "This Track cannot be published until these errors are fixed:\n- Topic event-loop has no Lessons.",
  );
});

test("missing and stale Translations warn without blocking, including a reused Topic", () => {
  const translations = {
    primaryLanguage: "ru",
    availableLanguages: ["ru", "en"],
    revision: 2,
    translations: [{ language: "en", sourceRevision: 2 }],
  };
  const result = checkTrack({
    topics: ["loops", "queues"],
    edges: [],
    description: "Trace how a loop stops and how a queue delivers the next job.",
    translations,
    topicsContent: [
      {
        slug: "loops",
        topicId: "topic-loops",
        language: "ru",
        revision: 1,
        translations: [{ language: "en", sourceRevision: 1 }],
        lessons: [
          {
            ...lesson([theory(), quiz([question(0), question(1)])]),
            language: "ru",
            revision: 3,
            translations: [{ language: "en", sourceRevision: 2 }],
          },
          {
            ...lesson(
              [theory("next"), quiz([question(1), question(0)], "next")],
              "lesson-2",
              "Next",
            ),
            language: "ru",
            revision: 1,
            translations: [],
          },
        ],
      },
      {
        slug: "queues",
        topicId: "topic-queues",
        language: "en",
        revision: 1,
        translations: [],
        lessons: [
          {
            ...lesson([theory("job")], "lesson-3", "Delivery"),
            language: "en",
            revision: 1,
            translations: [],
          },
        ],
      },
    ],
  });
  expect(result.ok).toBe(true);
  expect(result.issues.filter((issue) => issue.code.startsWith("translation_"))).toEqual([
    {
      code: "translation_missing",
      severity: "warning",
      slugs: ["loops"],
      topicId: "topic-loops",
      lessonId: "lesson-2",
      language: "en",
      message: 'Lesson "Next" (lesson-2) in loops has no Translation in en.',
    },
    {
      code: "translation_missing",
      severity: "warning",
      slugs: ["queues"],
      topicId: "topic-queues",
      language: "ru",
      message: "Topic queues has no Translation in ru.",
    },
    {
      code: "translation_missing",
      severity: "warning",
      slugs: ["queues"],
      topicId: "topic-queues",
      lessonId: "lesson-3",
      language: "ru",
      message: 'Lesson "Delivery" (lesson-3) in queues has no Translation in ru.',
    },
    {
      code: "translation_stale",
      severity: "warning",
      slugs: ["loops"],
      topicId: "topic-loops",
      lessonId: lessonId,
      language: "en",
      message: 'Lesson "When a timer runs" (lesson-1) in loops Translation in en is stale.',
    },
  ]);
  expect(result.issues.some((issue) => issue.language === "ru" && issue.slugs[0] === "loops")).toBe(
    false,
  );
  const blocked = checkTrack({
    topics: ["loops"],
    edges: [],
    topicsContent: [{ slug: "loops", topicId: "topic-loops", lessons: [] }],
    translations,
  });
  expect(blocked.ok).toBe(false);
  expect(trackPublishBlockedMessage(blocked.issues)).toBe(
    "This Track cannot be published until these errors are fixed:\n- Topic loops has no Lessons.",
  );
  expect(trackPublishBlockedMessage(blocked.issues)).not.toMatch(/Translation/);
  expect(
    checkTrack({
      topics: ["loops"],
      edges: [],
      description: "Trace how a loop stops and how a queue delivers the next job.",
      translations: {
        primaryLanguage: "ru",
        availableLanguages: ["ru"],
        revision: 1,
        translations: [],
      },
      topicsContent: [
        {
          slug: "loops",
          topicId: "topic-loops",
          language: "ru",
          revision: 1,
          lessons: inRangeLessons().map((item) => ({ ...item, language: "ru", revision: 1 })),
        },
      ],
    }).issues,
  ).toEqual([]);
});

test("saved Lesson size warnings name the same thresholds and stay silent at the maximum", () => {
  const code = { type: "code", id: "sample", language: "js", code: "const n = 1" };
  expect(lessonSizeWarnings([code, theory()])).toEqual([]);
  expect(lessonSizeWarnings(Array.from({ length: MAX_LESSON_BLOCKS + 1 }, () => theory()))).toEqual(
    [expect.stringContaining(`${MAX_LESSON_BLOCKS + 1} Blocks`)],
  );
  expect(lessonSizeWarnings([theory("long", "y".repeat(MAX_LESSON_TEXT_LENGTH + 1))])).toEqual([
    expect.stringContaining(`${MAX_LESSON_TEXT_LENGTH + 1} characters`),
  ]);
  expect(
    lessonSizeWarnings(Array.from({ length: MAX_LESSON_CODE_BLOCKS + 1 }, () => code)),
  ).toEqual([expect.stringContaining(`${MAX_LESSON_CODE_BLOCKS + 1} Code Blocks`)]);
  expect(lessonSizeWarnings([{ type: "comparison", id: "diff", before: "a", after: "b" }])).toEqual(
    [],
  );
});

function asked(prompt: string, correctIndex: number, options: string[]) {
  return {
    prompt,
    options: options.map((text, index) =>
      index === correctIndex ? { text } : { text, feedback: `${text} misses the point.` },
    ),
    correctIndex,
    variants: [{ prompt: `${prompt} again` }],
  };
}

test.each([
  "What does the line above return?",
  "What do the statements above print?",
  "What does this code return?",
  "What does this snippet return?",
  "What does this component return?",
  "What happens during this render?",
  "What does the following return?",
  "Which call runs first in the example?",
  "Which call runs first in the code?",
  "Что происходит в коде выше?",
  "Что вернёт этот код?",
  "Что вернёт этот компонент?",
  "Что произойдёт при этом рендере?",
  "Какой вызов первый в примере?",
  "Что вернёт этот фрагмент?",
  "Какой вызов первый в этом фрагменте?",
  "Что выведет код выше?",
])("only a question missing its own snippet warns for the prompt %s", (prompt) => {
  const prediction = asked(prompt, 1, ["0", "1"]);
  const result = report([
    lesson([quiz([{ ...prediction, code: { language: "js", source: "return 1" } }, prediction])]),
    lesson([quiz([question(0)])], "lesson-2"),
  ]);
  expect(result.ok).toBe(true);
  expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([
    {
      code: "quiz_question_needs_code",
      severity: "warning",
      slugs: [topic.slug],
      topicId: topic.topicId,
      lessonId,
      blockId: "check",
      questionIndex: 1,
      patchPath: "questions[1].code",
      message: `Quiz question 2 in Lesson "When a timer runs" (${lessonId}), Block check, may need code. Attach the snippet to the question or rewrite it so it stands alone in a Practice Quiz.`,
    },
  ]);
});

test.each(["This snippet runs twice", "Этот фрагмент выполнится дважды"])(
  "an option referring to a missing snippet warns once for its question: %s",
  (option) => {
    const prediction = asked("Which callback runs twice?", 1, [option, "Neither"]);
    const result = report([
      lesson([quiz([{ ...prediction, code: { language: "js", source: "  " } }])]),
      lesson([quiz([question(1)])], "lesson-2"),
    ]);
    expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([
      expect.objectContaining({ code: "quiz_question_needs_code", patchPath: "questions[0].code" }),
    ]);
  },
);

const comparison = (language: string, before: string, after: string) => ({
  type: "comparison",
  id: "pair",
  language,
  before,
  after,
  labels: "before-after",
});
const snippetFindings = (blocks: unknown[]) =>
  report([lesson(blocks)]).issues.filter((i) => i.code === "quiz_question_needs_code");

const groupedExample = {
  type: "code",
  id: "counter-example",
  language: "js",
  entry: "main.js",
  files: [
    { path: "helper.js", code: "export const server = 1;" },
    { path: "main.js", code: "const total = 2;" },
  ],
};

test("a helper-only identifier does not make a later Quiz question need code", () => {
  expect(
    snippetFindings([
      groupedExample,
      theory(),
      quiz([asked("What does a server provide?", 0, ["A service", "An address"])]),
    ]),
  ).toEqual([]);
});

test("helper declarations still count as declared names in teaching vocabulary", () => {
  const block = {
    ...groupedExample,
    files: [
      ...groupedExample.files,
      { path: "labels.js", code: "let FirstAPI, SecondAPI, ThirdAPI" },
    ],
  };
  const intro = theory("intro", "Use FirstAPI, SecondAPI and ThirdAPI.");
  const termWarning = (blocks: unknown[]) =>
    report([lesson([intro, ...blocks])]).issues.some((i) => i.code === "block_too_many_new_terms");
  expect(termWarning([groupedExample])).toBe(true);
  expect(termWarning([block])).toBe(false);
});

test("a Quiz warning names the first identifier in the first matching field and its first declaring Block", () => {
  const single = { type: "code", id: "single", language: "js", code: "let total = 3, retry = 4" };
  const pair = comparison("js", "const origin = 1", "const target = 2");
  const variants = [
    { prompt: "Where is total?", code: { language: "js", source: "let total = 0" } },
    { prompt: "Where does retry run?" },
    { prompt: "Where is origin?" },
  ];
  const block = quiz([
    { ...asked("Compare total with retry.", 0, ["origin", "target"]), variants },
    { ...asked("Explain this code.", 0, ["target then origin", "total"]), variants },
    { ...asked("Which value changed?", 0, ["A", "B"]), variants },
    asked("Explain the switch.", 0, ["origin", "target"]),
  ]);
  const findings = snippetFindings([groupedExample, single, pair, block]);
  expect(findings).toEqual(
    [
      ["total", "counter-example"],
      ["target", "pair"],
      ["retry", "single"],
      ["origin", "pair"],
    ].map(([name, source], index) => ({
      slugs: [topic.slug],
      topicId: topic.topicId,
      lessonId,
      questionIndex: index,
      code: "quiz_question_needs_code",
      severity: "warning",
      blockId: "check",
      patchPath: `questions[${index}].code`,
      message: `Quiz question ${index + 1} in Lesson "When a timer runs" (lesson-1), Block check, may need code: "${name}" is declared in Block ${source}. Attach the snippet to the question or rewrite it so it stands alone in a Practice Quiz.`,
    })),
  );
});

test("position or wording without an identifier keeps the generic Quiz warning", () => {
  const adjacent = quiz([asked("Choose a color.", 0, ["Blue", "Red"])], "adjacent");
  const later = quiz([asked("What does this code return?", 0, ["Blue", "Red"])], "later");
  expect(
    snippetFindings([groupedExample, adjacent, theory(), later]).map((i) => i.message),
  ).toEqual(
    ["adjacent", "later"].map(
      (id) =>
        `Quiz question 1 in Lesson "When a timer runs" (lesson-1), Block ${id}, may need code. Attach the snippet to the question or rewrite it so it stands alone in a Practice Quiz.`,
    ),
  );
});

test.each([
  {
    language: "en",
    prompt: "Which label describes an elected office?",
    options: ["Archon", "Citizen"],
    passages: ["An official governs.", "An elected archon governs."],
    codeLanguage: "JS",
    snippets: ["let count = 0", "let count = 1"],
  },
  {
    language: "ru",
    prompt: "Кто занимал выборную должность?",
    options: ["Архонт", "Гражданин"],
    passages: ["Должностное лицо управляет.", "Выборный архонт управляет."],
    codeLanguage: "python",
    snippets: ["count = 0", "count = 1"],
  },
])("B01 ($language): only a code Comparison triggers the adjacent-Quiz warning", (fixture) => {
  const block = quiz([asked(fixture.prompt, 0, fixture.options)]);
  const [before, after] = fixture.passages as [string, string];
  for (const language of ["text", " TEXT ", "plaintext", "plain", "markdown", "museum-label"]) {
    expect(snippetFindings([comparison(language, before, after), block])).toEqual([]);
  }
  const [codeBefore, codeAfter] = fixture.snippets as [string, string];
  expect(snippetFindings([comparison(fixture.codeLanguage, codeBefore, codeAfter), block])).toEqual(
    [
      expect.objectContaining({
        code: "quiz_question_needs_code",
        blockId: "check",
        patchPath: "questions[0].code",
      }),
    ],
  );
});

test.each([
  {
    language: "en",
    prose: "The label calls an elected official an archon.",
    prompt: "What does this example describe?",
    option: "The example above",
  },
  {
    language: "ru",
    prose: "Табличка называет выборное должностное лицо архонтом.",
    prompt: "Что описывает этот пример?",
    option: "Пример выше",
  },
])("B02 ($language): a contextual reference alone is not evidence of code", (fixture) => {
  const block = quiz([
    asked(fixture.prompt, 0, ["Archon", "Citizen"]),
    asked("Name the official.", 0, ["Archon", fixture.option]),
    {
      ...asked("Name a duty.", 0, ["Governing", "Trading"]),
      variants: [{ prompt: fixture.prompt }],
    },
    asked("Choose a rank.", 0, ["Archon", "All of the above"]),
  ]);
  const prose = theory("label", fixture.prose);
  for (const intro of [[], [comparison("text", fixture.prose, fixture.prose)]]) {
    const reportIssues = report([lesson([...intro, prose, block])]).issues;
    expect(reportIssues.filter((i) => i.code === "quiz_question_needs_code")).toEqual([]);
    expect(reportIssues).toContainEqual(
      expect.objectContaining({ code: "quiz_option_position_reference" }),
    );
  }
  const code = { type: "code", id: "sample", language: "js", code: "const title = 'Archon';" };
  expect(snippetFindings([code, prose, block]).map((i) => i.patchPath)).toEqual([
    "questions[0].code",
    "questions[1].code",
    "questions[2].code",
  ]);
});

test.each([
  ["en", "What does this example describe?"],
  ["ru", "Что описывает этот пример?"],
])(
  "B02 (%s): only real snippets provide context for other questions in the same Quiz",
  (_language, prompt) => {
    const question = asked(prompt, 0, ["a", "b"]);
    const fixture = (language: string, source: string) => [
      quiz([{ ...question, code: { language, source } }, question]),
      quiz([question], "another-quiz"),
    ];
    for (const language of ["text", "unknown-label"]) {
      expect(snippetFindings(fixture(language, "A prose example"))).toEqual([]);
    }
    expect(snippetFindings(fixture("python", "  ")).map((i) => i.patchPath)).toEqual([
      "questions[0].code",
    ]);
    expect(
      snippetFindings(fixture("python", "print('a')")).map((i) => [i.blockId, i.patchPath]),
    ).toEqual([["check", "questions[1].code"]]);
  },
);

test.each([
  [
    "en",
    "What does this example describe?",
    "What does this code return?",
    "What happens to combined?",
  ],
  ["ru", "Что описывает этот пример?", "Что вернёт этот код?", "Как изменится combined?"],
])(
  "B01 and B02 (%s): a prose Comparison wins over unrelated code for generic references",
  (_language, generic, explicit, identifier) => {
    const findings = snippetFindings([
      { type: "code", id: "sample", language: "js", code: "const combined = 1 + 2" },
      comparison("text", "An official governs.", "An elected archon governs."),
      quiz([generic, explicit, identifier].map((prompt) => asked(prompt, 0, ["a", "b"]))),
    ]);
    expect(findings.map((i) => i.patchPath)).toEqual(["questions[1].code", "questions[2].code"]);
  },
);

const temperaturePrompt = "Какая температура выше?";

test("standalone conceptual questions can refer to their own options and numeric thresholds", () => {
  const result = report([
    lesson([
      quiz([
        asked("Which of the following are timers?", 1, ["Intervals", "All of the above"]),
        asked("What happens above 100 degrees Celsius at sea level?", 0, [
          "Water boils",
          "Ice forms",
        ]),
        asked(temperaturePrompt, 1, ["Холодная", "Горячая"]),
      ]),
    ]),
    lesson([quiz([question(0)])], "lesson-2"),
  ]);
  expect(
    result.issues.map((issue) => issue.code).filter((code) => code.startsWith("quiz_")),
  ).toEqual(["quiz_option_position_reference"]);
});

test.each([
  { type: "code", id: "sample", language: "js", code: "count++" },
  {
    type: "comparison",
    id: "sample",
    language: "js",
    before: "count++",
    after: "++count",
    labels: "before-after",
  },
])("only questions missing snippets immediately after a $type Block warn", (sample) => {
  const prediction = asked("What does this code return?", 1, ["0", "1"]);
  const result = report([
    lesson([
      sample,
      quiz([
        question(0),
        prediction,
        { ...prediction, code: { language: "js", source: "let count = 0; count++" } },
      ]),
      { ...sample, id: "second" },
      theory(),
      quiz([question(0)], "after-prose"),
      { ...sample, id: "last" },
    ]),
    lesson([quiz([question(0)])], "lesson-2"),
  ]);
  expect(result.ok).toBe(true);
  expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([
    expect.objectContaining({
      code: "quiz_question_needs_code",
      blockId: "check",
      patchPath: "questions[0].code",
    }),
    expect.objectContaining({
      code: "quiz_question_needs_code",
      blockId: "check",
      patchPath: "questions[1].code",
    }),
  ]);
});

test.each([
  {
    type: "code",
    language: "jsx",
    code: "function Panel(props) { return <p>{props.children}</p> }",
  },
  { type: "comparison", language: "jsx", before: "function Panel() {}", after: "<Frame />" },
  {
    type: "comparison",
    language: "tsx",
    before: "<Frame />",
    after: "const frame: JSX.Element = <Frame />; function Panel() { return frame }",
  },
])("a question naming an earlier $type declaration warns across intervening Blocks", (example) => {
  const prompt = "How does the Panel component receive the paragraph?";
  const prediction = asked(prompt, 1, ["A property", "Nested content"]);
  const code = { language: "jsx", source: "<Panel><p>Hello</p></Panel>" };
  const result = report([
    lesson([
      example,
      { type: "code", language: "js", code: "let size = 1" },
      theory(),
      quiz([prediction, { ...prediction, code }], "children-source"),
    ]),
    lesson([quiz([question(0)])], "lesson-2"),
  ]);
  expect(result.ok).toBe(true);
  expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([
    {
      code: "quiz_question_needs_code",
      severity: "warning",
      slugs: [topic.slug],
      topicId: topic.topicId,
      lessonId,
      blockId: "children-source",
      questionIndex: 0,
      patchPath: "questions[0].code",
      message: expect.stringContaining("Quiz question 1"),
    },
  ]);
});

test("only whole, case-sensitive names declared earlier in the same Lesson belong to a Quiz question", () => {
  const example = {
    type: "code",
    language: "js",
    code: "const x = 0; function readValue(props, id, type, data, value, name, children, component) { return props[id] }",
  };
  const result = report([
    lesson([
      example,
      theory("terms", "Compare readValue with unreadValue."),
      quiz([
        asked("Which function reads the input?", 1, ["readValues", "readValue"]),
        asked("Which function reads props?", 0, [
          "id type data value",
          "name children component x",
        ]),
        asked("Which calls return a value?", 1, ["readValues", "unreadValue", "readvalue"]),
        asked("When does handleClick run?", 0, ["On entry", "On exit"]),
      ]),
      { type: "code", language: "js", code: "function handleClick() {}" },
    ]),
    lesson([quiz([asked("Who calls readValue?", 1, ["Caller", "Callee"])])], "lesson-2"),
  ]);
  expect(result.ok).toBe(true);
  expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([
    expect.objectContaining({ code: "quiz_question_needs_code", lessonId, questionIndex: 0 }),
  ]);
});

test("words in comments, string literals and JSX text do not identify an earlier program", () => {
  const result = report([
    lesson([
      {
        type: "code",
        language: "jsx",
        code: '/* humidity */ const label = "condensation"; const note = <p>vapour</p>',
      },
      theory(),
      quiz([asked("How does humidity affect condensation?", 0, ["More vapour", "Less rain"])]),
    ]),
    lesson([quiz([question(1)])], "lesson-2"),
  ]);
  expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([]);
});

function needsCodeAfterTheory(language: string, code: string, question: Record<string, unknown>) {
  const result = report([lesson([{ type: "code", language, code }, theory(), quiz([question])])]);
  return result.issues.some((issue) => issue.code === "quiz_question_needs_code");
}

test.each([
  {
    code: "import { Transform } from 'node:stream'",
    question: asked("Какой тип описывает источник байтов из файла?", 0, [
      "Readable",
      "Writable",
      "Transform",
    ]),
  },
  {
    code: "const sink = new Writable({ write(chunk, encoding, callback) { callback() } })",
    question: asked("`write(chunk)` вернул false. Что случилось с порцией?", 0, [
      "Принята",
      "Отброшена",
    ]),
  },
  {
    code: "import { setInterval } from 'node:timers/promises'",
    question: asked("Какое значение возвращает setInterval из node:timers/promises?", 0, [
      "Итератор",
      "Число",
    ]),
  },
])("a standalone API question needs no snippet: $question.prompt", ({ code, question }) => {
  expect(needsCodeAfterTheory("js", code, question)).toBe(false);
});

test("a call inside a generic TypeScript arrow function does not declare the callee", () => {
  const code = "const copy = <T>(input: T) => cloneItem(input); let copied = copy(original)";
  expect(
    needsCodeAfterTheory(
      "ts",
      code,
      asked("Which call duplicates the argument?", 1, ["slice", "cloneItem"]),
    ),
  ).toBe(false);
  expect(
    needsCodeAfterTheory("ts", code, asked("Where is the result?", 0, ["copied", "original"])),
  ).toBe(true);
});

test("only top-level bindings in declarations and destructuring patterns need a snippet", () => {
  const code = `export const { counts: [combined = fallback], ...rest } = input;
    let first = 0, second = 1;
    var value = 2;
    export class Counter { reset() {} }
    function run(limit) { let subtotal = limit; }
    for (const item of rest) { const entry = item; }
    { const local = 3; }`;
  function needsSnippet(name: string) {
    return needsCodeAfterTheory("js", code, asked(`What is ${name}?`, 0, ["1", "2"]));
  }
  for (const name of ["combined", "rest", "first", "second", "value", "Counter", "run"]) {
    expect(needsSnippet(name), name).toBe(true);
  }
  for (const name of [
    "counts",
    "fallback",
    "input",
    "reset",
    "limit",
    "subtotal",
    "item",
    "entry",
    "local",
  ]) {
    expect(needsSnippet(name), name).toBe(false);
  }
});

test("an anonymous class declares no name for its base class", () => {
  const code = "export default class extends Factory {}";
  expect(
    needsCodeAfterTheory("js", code, asked("What is Factory?", 0, ["A class", "A module"])),
  ).toBe(false);
});

const sumQuestion = asked("What is one plus two?", 1, ["2", "3"]);
const sumSnippet = { language: "js", source: "const combined = 1 + 2; console.log(combined)" };

test("a Quiz prompt naming the example's combined result needs its own snippet", () => {
  const question = { ...sumQuestion, prompt: "Каков результат `combined`?" };
  expect(needsCodeAfterTheory("js", sumSnippet.source, question)).toBe(true);
});

test.each([
  ["What does this code print?", "What value does the example above log?"],
  ["Каков результат `combined`?", "Which value is stored in combined?"],
])("a Question Variant without a snippet warns once for its question: %s", (first, second) => {
  const variants = [
    { prompt: "What is the sum of one and two?" },
    { prompt: first },
    { prompt: second },
  ];
  const result = report([
    lesson([
      { type: "code", language: sumSnippet.language, code: sumSnippet.source },
      theory(),
      quiz([{ ...sumQuestion, variants }]),
    ]),
  ]);
  expect(result.issues.filter((issue) => issue.code === "quiz_question_needs_code")).toEqual([
    expect.objectContaining({ questionIndex: 0, patchPath: "questions[0].code" }),
  ]);
});

test.each([
  { origin: "its own", variant: { code: sumSnippet }, question: {} },
  { origin: "the question's", variant: {}, question: { code: sumSnippet } },
])("a Question Variant can refer to $origin snippet", ({ variant, question }) => {
  expect(
    needsCodeAfterTheory("js", sumSnippet.source, {
      ...sumQuestion,
      ...question,
      variants: [{ prompt: "What does this code print for combined?", ...variant }],
    }),
  ).toBe(false);
});

test("Python examples can trigger position and wording warnings", () => {
  const example = { type: "code", language: "python", code: "def total(): return 42" };
  const total = asked("What does total return?", 0, ["42", "0"]);
  const result = report([
    lesson([
      example,
      quiz([total], "adjacent"),
      theory(),
      quiz([total, asked("Что выведет этот код?", 0, ["42", "0"])], "after-theory"),
    ]),
  ]);
  expect(result.issues.filter((issue) => issue.code === "quiz_question_needs_code")).toEqual([
    expect.objectContaining({ blockId: "adjacent", questionIndex: 0 }),
    expect.objectContaining({ blockId: "after-theory", questionIndex: 1 }),
  ]);
});

test.each([
  "What does this component return?",
  "What does the function above return?",
  "Что вернёт этот компонент?",
  "Что вернёт функция выше?",
  "What does Panel return in this example?",
])("a reference across theory warns once for %s", (prompt) => {
  const result = report([
    lesson([
      { type: "code", language: "jsx", code: "function Panel() {}" },
      theory(),
      quiz([asked(prompt, 0, ["An element", "Nothing"])]),
    ]),
    lesson([quiz([question(1)])], "lesson-2"),
  ]);
  expect(result.ok).toBe(true);
  expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([
    expect.objectContaining({ code: "quiz_question_needs_code", patchPath: "questions[0].code" }),
  ]);
});

test("a correct option much longer than its distractors is a warning", () => {
  const distractors = ["x".repeat(40), "y".repeat(40)];
  const exact = report([
    lesson([
      quiz([asked("How long is the right answer?", 0, ["z".repeat(52), ...distractors])]),
      quiz(
        [asked("Which length is still fair?", 0, ["z".repeat(27), "a".repeat(20), "b".repeat(20)])],
        "border",
      ),
    ]),
    lesson(
      [quiz([asked("Which answer states the rule?", 0, ["z".repeat(55), ...distractors])], "long")],
      "lesson-2",
      "The longer answer",
    ),
  ]);
  expect(exact.ok).toBe(true);
  expect(exact.issues.filter((i) => i.code.startsWith("quiz_"))).toEqual([
    {
      code: "quiz_correct_longer",
      severity: "warning",
      slugs: ["event-loop"],
      topicId: topic.topicId,
      lessonId: "lesson-2",
      blockId: "long",
      questionIndex: 0,
      patchPath: "questions[0].options[0].text",
      optionIndex: 0,
      message:
        'Quiz question 1 in Lesson "The longer answer" (lesson-2), Block long, has a correct option of 55 characters, longer than 1.3x the average distractor of 40 characters.',
    },
  ]);
});

test.each([
  { options: [10, 29, 10], warns: false }, // all options under 30
  { options: [14, 30, 16], warns: true }, // exactly 30 characters and a gap of 15
  { options: [15, 30, 16], warns: false }, // a gap of 14.5 before rounding
  { options: [50, 65, 50], warns: false }, // exactly 1.3 times the average
  { options: [50, 66, 50], warns: true },
  { options: [30, 29, 3, 3], warns: true }, // a distractor can reach 30
])(
  "checks trimmed option lengths $options against the ratio, gap and minimum length",
  ({ options, warns }) => {
    const values = options.map((length, i) => " " + String(i).repeat(length) + " ");
    const result = report([lesson([quiz([question(1, values)])])]);
    expect(result.issues.some((issue) => issue.code === "quiz_correct_longer")).toBe(warns);
  },
);

test("track answer skew warns above 40% once enough questions exist, and a fair two-option split does not", () => {
  expect(ANSWER_SKEW_TRACK_MILD_MIN_QUESTIONS).toBe(10);
  const choices = ["one", "two", "six", "ten"];
  let spreadNumber = 0;
  const spread = (indexes: number[]) => {
    spreadNumber += 1;
    const id = `lesson-s${spreadNumber}`;
    return lesson(
      [
        quiz(
          indexes.map((correctIndex, index) =>
            asked(`Prompt ${spreadNumber} ${index} ${correctIndex}`, correctIndex, choices),
          ),
        ),
      ],
      id,
      `Spread ${spreadNumber}`,
    );
  };
  const mild = report([spread([0, 1, 2]), spread([0, 1, 2]), spread([0, 1, 3]), spread([0, 0, 2])]);
  expect(mild.ok).toBe(true);
  expect(mild.issues.filter((i) => i.code.startsWith("answer_skew"))).toEqual([
    {
      code: "answer_skew_track",
      severity: "warning",
      slugs: ["event-loop"],
      message: "The Track has 5 of 12 correct answers at correctIndex 0.",
    },
  ]);

  const under = report([
    lesson(
      [
        quiz([
          asked("A", 0, choices),
          asked("B", 0, choices),
          asked("C", 1, choices),
          asked("D", 2, choices),
          asked("E", 3, choices),
        ]),
      ],
      "lesson-a",
      "First half",
    ),
    lesson(
      [
        quiz([
          asked("F", 0, choices),
          asked("G", 0, choices),
          asked("H", 1, choices),
          asked("I", 2, choices),
          asked("J", 3, choices),
        ]),
      ],
      "lesson-b",
      "Second half",
    ),
  ]);
  expect(under.issues.filter((i) => i.code.startsWith("answer_skew"))).toEqual([]);

  const pair = ["yes", "no"];
  const binary = (indexes: number[], id: string) =>
    lesson(
      [
        quiz(
          indexes.map((correctIndex, index) => asked(`Binary ${id} ${index}`, correctIndex, pair)),
        ),
      ],
      id,
      id,
    );
  expect(
    report([binary([0, 0, 0, 1, 1], "left"), binary([0, 0, 0, 1, 1], "right")]).issues.filter((i) =>
      i.code.startsWith("answer_skew"),
    ),
  ).toEqual([
    expect.objectContaining({
      code: "answer_skew_track",
      severity: "warning",
      message: "The Track has 6 of 10 correct answers at correctIndex 0.",
    }),
  ]);
  expect(
    report([binary([0, 0, 0, 1, 1], "left"), binary([0, 0, 1, 1, 1], "right")]).issues.filter((i) =>
      i.code.startsWith("answer_skew"),
    ),
  ).toEqual([]);
});

test("duplicate and near-duplicate questions across Lessons are warnings and stay inside one Lesson", () => {
  expect(QUIZ_NEAR_DUPLICATE_MIN_LENGTH).toBe(24);
  const repeated = "Which callback runs before the paint?";
  const close = "a queue delivers one job to the waiting worker before the client times out";
  const result = checkTrack({
    topics: ["event-loop", "microtasks"],
    edges: [{ from: "event-loop", to: "microtasks" }],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent: [
      {
        ...topic,
        lessons: [
          lesson([
            quiz([
              asked(repeated, 0, ["timer", "sync"]),
              asked(repeated, 1, ["timer", "sync"]),
              asked("Why?", 0, ["timer", "sync"]),
            ]),
          ]),
          lesson(
            [
              quiz(
                [
                  asked("which   callback runs before the paint!", 1, ["timer", "sync"]),
                  asked("Why not?", 0, ["timer", "sync"]),
                ],
                "again",
              ),
            ],
            "lesson-2",
            "The next turn",
          ),
        ],
      },
      {
        slug: "microtasks",
        topicId: "topic-2",
        lessons: [
          lesson([quiz([asked(close, 0, ["paint", "frame"])], "near")], "lesson-3", "Before paint"),
          lesson(
            [quiz([asked(close.replace("client", "caller"), 1, ["paint", "frame"])], "closer")],
            "lesson-4",
            "Before frame",
          ),
        ],
      },
    ],
  });
  expect(result.ok).toBe(true);
  expect(result.issues.filter((i) => i.code.startsWith("quiz_"))).toHaveLength(2);
  expect(result.issues.filter((issue) => issue.code === "quiz_duplicate_question")).toEqual([
    {
      code: "quiz_duplicate_question",
      severity: "warning",
      slugs: ["event-loop"],
      topicId: topic.topicId,
      lessonId: "lesson-2",
      blockId: "again",
      questionIndex: 0,
      patchPath: "questions[0].prompt",
      message:
        'Quiz question 1 in Lesson "The next turn" (lesson-2), Block again, Topic event-loop repeats Quiz question 1 in Lesson "When a timer runs" (lesson-1), Block check, Topic event-loop.',
    },
    {
      code: "quiz_duplicate_question",
      severity: "warning",
      slugs: ["microtasks"],
      topicId: "topic-2",
      lessonId: "lesson-4",
      blockId: "closer",
      questionIndex: 0,
      patchPath: "questions[0].prompt",
      message:
        'Quiz question 1 in Lesson "Before frame" (lesson-4), Block closer, Topic microtasks nearly repeats Quiz question 1 in Lesson "Before paint" (lesson-3), Block near, Topic microtasks.',
    },
  ]);
});

test("the same prediction prompt can ask about different snippets across Lessons", () => {
  const lessons = ["console.log(1)", "console.log(2)", "console.log(1)"].map((source, i) =>
    lesson(
      [
        quiz([
          { ...question(0), prompt: "What will this print?", code: { language: "js", source } },
        ]),
      ],
      `lesson-${i}`,
    ),
  );
  const report = checkTrack({
    topics: [topic.slug],
    edges: [],
    topicsContent: [{ ...topic, lessons }],
  });
  expect(
    report.issues
      .filter((issue) => issue.code === "quiz_duplicate_question")
      .map((issue) => issue.lessonId),
  ).toEqual(["lesson-2"]);
});

test("duplicate warnings keep the earliest eligible question and the inclusive bigram threshold", () => {
  // 36 common bigrams out of 40 is exactly 0.9. The next pair shares only 35.
  const source = "a".repeat(37) + "bbbb";
  const boundary = "a".repeat(37) + "cccc";
  const below = "a".repeat(36) + "ddddd";
  const prompts = [
    source,
    below,
    boundary,
    boundary,
    "Why?",
    "WHY!",
    "a".repeat(23),
    "a".repeat(24),
  ];
  const result = report(
    prompts.map((prompt, i) => lesson([quiz([asked(prompt, 0, ["a", "b"])])], "item-" + i)),
  );
  const duplicates = result.issues.filter((issue) => issue.code === "quiz_duplicate_question");
  expect(duplicates.map((issue) => issue.lessonId)).toEqual(["item-2", "item-3", "item-5"]);
  expect(duplicates[1]?.message).toContain("nearly repeats");
  expect(duplicates[1]?.message).toContain("(item-0)");
});

test.each(["", "*", "**", "`"])("formatting a Term with %j gives the same seen set", (markup) => {
  const markdown = `${markup}AbortController${markup} принимает решение`;
  const terms = [
    { id: "controller", term: "AbortController", definition: "Cancels an operation." },
  ];
  const { seen } = lessonTermOccurrences([theory("intro", markdown)], terms);
  expect([...seen]).toEqual(["controller"]);
});

test("inline code matches whole names and aliases in reading order, reserving longer spellings first", () => {
  const terms = [
    { id: "task", term: "task", definition: "A unit of work." },
    { id: "tasks", term: "task queue", definition: "Pending tasks." },
    {
      id: "abort",
      term: "abort signal",
      aliases: ["AbortSignal"],
      definition: "Signals cancellation.",
    },
    { id: "queue", term: "queueMicrotask", definition: "Schedules a microtask." },
    { id: "other", term: "other signal", aliases: ["AbortSignal"], definition: "Another signal." },
  ];
  const blocks = [
    theory("names", "Use `queueMicrotask(fn)` with `AbortSignal.timeout(ms)`."),
    theory("tasks", "Look in the `TASK QUEUE` for the other signal."),
    theory("again", "Handle the `other signal` from a `subtask`."),
  ];
  const { seen, byBlock } = lessonTermOccurrences(blocks, terms);
  expect([...seen]).toEqual(["queue", "abort", "tasks", "other"]);
  expect([...byBlock.keys()]).toEqual(["names", "tasks"]);
});

test("only teaching prose can introduce a Term for check_track", () => {
  const blocks = [
    theory("intro", "`AbortController` принимает решение"),
    theory(
      "references",
      [
        "# `timer`",
        "[`timer`](https://example.org) ![timer](https://example.org/img)",
        "```js\ntimer\n```",
        "    timer",
      ].join("\n\n"),
    ),
    { type: "code", id: "sample", code: "timer" },
    { type: "diagram", id: "drawing", source: "flowchart LR\nA[timer] --> B", caption: "`timer`" },
    quiz([
      { prompt: "What is a timer?", options: [{ text: "a" }, { text: "b" }], correctIndex: 0 },
    ]),
  ];
  const terms = [
    { id: "controller", term: "AbortController", definition: "Cancels an operation." },
    { id: "timer", term: "timer", definition: "A clock." },
  ];
  const withTerms = { ...lesson(blocks), terms };
  const { issues } = report([withTerms]);
  expect(issues.filter((issue) => issue.code === "lesson_term_unused")).toMatchObject([
    { lessonId, patchPath: "terms[1]" },
  ]);
});

test("unused Terms and missing glossary Translations are advisory and identify the Lesson", () => {
  const report = checkTrack({
    topics: ["queue"],
    edges: [],
    translations: {
      primaryLanguage: "en",
      availableLanguages: ["en", "ru"],
      revision: 1,
      translations: [],
    },
    topicsContent: [
      {
        slug: "queue",
        topicId: "t",
        lessons: [
          {
            id: "l",
            title: "Work",
            language: "en",
            revision: 1,
            blocks: [{ type: "theory", id: "idea", markdown: "`timer` calls the handler." }],
            terms: [
              { id: "callback", term: "callback", aliases: ["handler"], definition: "A function." },
              { id: "timer", term: "timer", definition: "A clock." },
              { id: "clock", term: "clock", definition: "A time source." },
            ],
            translations: [
              {
                language: "ru",
                sourceRevision: 1,
                terms: { timer: { term: "Таймер", definition: "Часы." } },
              },
            ],
          },
        ],
      },
    ],
  });
  expect(report.ok).toBe(true);
  expect(report.issues.filter((i) => i.code === "lesson_term_unused")).toMatchObject([
    { lessonId: "l", patchPath: "terms[2]", severity: "warning" },
  ]);
  expect(report.issues).toContainEqual(
    expect.objectContaining({
      code: "translation_missing",
      language: "ru",
      lessonId: "l",
      patchPath: "terms",
      severity: "warning",
    }),
  );
});

test("a Quiz option that renames a network socket points to the wording to edit", () => {
  const result = report([
    lesson([
      theory("idea", "The kernel reads network sockets."),
      quiz([asked("Which read uses the network?", 1, ["A file read", "Reading a TCP socket"])]),
    ]),
  ]);
  expect(result.ok).toBe(true);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toEqual([
    expect.objectContaining({
      severity: "warning",
      slugs: [topic.slug],
      topicId: topic.topicId,
      lessonId,
      blockId: "check",
      questionIndex: 0,
      optionIndex: 1,
      patchPath: "questions[0].options[1].text",
      message: expect.stringMatching(/Quiz question 1.*TCP.*option 2/),
    }),
  ]);
});

test.each([
  "UDP",
  "fs.readFile",
  "openSocket",
  "SocketReader",
  "socket_id",
  "IPv6",
  "poll()",
  "`kernel`",
  "`return`",
])("a distinctive spelling %s warns until the Lesson uses it", (term) => {
  const block = quiz([asked(`Which step uses ${term}?`, 0, ["The first", "The last"])]);
  const check = (text: string) =>
    report([lesson([theory("idea", text), block])]).issues.filter(
      (issue) => issue.code === "quiz_term_not_taught",
    );
  expect(check("Read the socket.")).toMatchObject([{ patchPath: "questions[0].prompt" }]);
  expect(check("Read " + term.replaceAll("`", "").toLowerCase())).toEqual([]);
});

test.each([
  {
    name: "route names",
    taught: "The event loop runs one callback at a time.",
    terms: [
      {
        id: "callback",
        term: "колбэк",
        definition: "A function called when an operation completes.",
        aliases: [
          "колбэка",
          "колбэки",
          "колбэков",
          "колбэку",
          "колбэком",
          "колбэке",
          "callback",
          "callbacks",
        ],
      },
      {
        id: "event-loop",
        term: "event loop",
        definition: "Runs callbacks when the stack is empty.",
      },
      { id: "libuv", term: "libuv", definition: "Provides asynchronous I/O for Node." },
      {
        id: "thread-pool",
        term: "пул потоков",
        definition: "Workers for tasks that can run off the main thread.",
        aliases: ["пула потоков", "пуле потоков", "пулом потоков"],
      },
      {
        id: "call-stack",
        term: "стек вызовов",
        definition: "The active chain of function calls.",
        aliases: ["стек", "стека", "стеке", "стеком", "call stack"],
      },
    ],
    question: {
      prompt:
        "Обработчик `/report` делает 2 секунды синхронных вычислений. В это же время приходит запрос `/health`. Что произойдёт?",
      options: [
        { text: "`/health` ответит сразу, потому что его обработает другой поток" },
        { text: "Node прервёт `/report` и обслужит `/health`" },
        { text: "`/health` получит ошибку 503 автоматически" },
        { text: "`/health` будет ждать, пока `/report` не закончит вычисления" },
      ],
      correctIndex: 3,
    },
  },
  {
    name: "option-local variables",
    taught: "Start independent requests together and handle their errors.",
    terms: [],
    question: {
      code: {
        source:
          "try {\n  const [p, o] = await Promise.all([getProfile(), getOrders()]);\n} catch (err) {\n  // ошибка любого из запросов\n}",
        language: "js",
      },
      prompt:
        "Нужно загрузить профиль и заказы пользователя, запросы независимы, ошибку любого из них надо поймать в `try/catch`. Какой вариант правильный?",
      options: [
        { text: "`const p = await getProfile(); const o = await getOrders();`" },
        {
          text: "`const pp = getProfile(); const op = getOrders(); const p = await pp; const o = await op;`",
        },
        { text: "`const [p, o] = await Promise.all([getProfile(), getOrders()]);`" },
        { text: "`const [p, o] = [await getProfile(), getOrders()];`" },
      ],
      correctIndex: 2,
    },
  },
  {
    name: "string literal output",
    taught: "A Buffer can contain the bytes a and b.",
    terms: [
      {
        id: "object-mode",
        term: "objectMode",
        definition: "A stream processes each supplied value as a unit.",
      },
    ],
    question: {
      code: {
        source:
          "import { Readable } from 'node:stream';\n\nawait Readable.from(['ab', 'cd']).toArray();",
        language: "js",
      },
      prompt: "Что вернёт `await Readable.from(['ab', 'cd']).toArray()` в этом коде?",
      options: [
        { text: "`[ 'a', 'b', 'c', 'd' ]`" },
        { text: "`[ 'ab', 'cd' ]`" },
        { text: "`[ <Buffer 61 62>, <Buffer 63 64> ]`" },
        { text: "`[ <Buffer 61 62 63 64> ]`" },
      ],
      correctIndex: 1,
    },
  },
])("the audited Quiz question introduces its own $name", ({ taught, terms, question }) => {
  const audited = { ...lesson([theory("idea", taught), quiz([question])]), terms };
  const result = report([audited]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toEqual([]);
});

test("inline declarations and literals leave the exact unfamiliar APIs in the warning", () => {
  const block = quiz([
    asked("Given `const stats = process.memoryUsage();`, what does `stats` hold?", 0, [
      "`unhandledRejection`",
      "`ERR_STREAM_FULL`",
    ]),
    asked("Which call uses this setting?", 1, [
      "`function decode([head], {encoding: alias}, limit = highWaterMark) { if (limit) head.setEncoding(alias ?? 'utf8'); }`",
      "`let bytes = new Uint8Array(); var copy = bytes; copy`",
    ]),
  ]);
  const issues = report([lesson([theory("idea", "The encoding of a stream."), block])]).issues;
  expect(
    issues
      .filter((issue) => issue.code === "quiz_term_not_taught")
      .map((issue) => issue.untaughtTerms),
  ).toEqual([
    [
      { term: "process.memoryUsage" },
      { term: "unhandledRejection", optionIndex: 0 },
      { term: "ERR_STREAM_FULL", optionIndex: 1 },
    ],
    [
      { term: "highWaterMark", optionIndex: 0 },
      { term: "setEncoding", optionIndex: 0 },
      { term: "Uint8Array", optionIndex: 1 },
    ],
  ]);
});

test.each([
  ["а", "б", "готово"],
  ["x", "y", "done"],
])("an option can show output assembled from %s and %s", (first, second, status) => {
  const block = quiz([
    {
      ...asked("What does this print?", 0, [`\`${first}${second} ${status}\``, "Nothing"]),
      code: { language: "js", source: `console.log('${first}' + '${second}', '${status}');` },
    },
  ]);
  expect(report([lesson([block])]).issues.filter((i) => i.code === "quiz_term_not_taught")).toEqual(
    [],
  );
});

test.each(["node main.mjs", "node sample.mjs", "main.mjs", "sample.json"])(
  "a shell command or standalone file name in a code span supplies no Quiz terms: %s",
  (source) => {
    const block = quiz([asked(`What happens with \`${source}\`?`, 0, ["It starts", "It stops"])]);
    expect(
      report([lesson([block])]).issues.filter((i) => i.code === "quiz_term_not_taught"),
    ).toEqual([]);
  },
);

test("inline labels, quoted words and notation survive without an actual JS snippet", () => {
  const question = asked('Which `"assembly"` used `public vote` and `α → β`?', 0, [
    "Citizens",
    "Officials",
  ]);
  const snippet = { language: "typescript", source: "const x: number = 42" };
  const warnings = (questions: unknown[], taught = "A meeting.") =>
    report([lesson([theory("example", taught), { type: "quiz", id: "terms", questions }])])
      .issues.filter((i) => i.code === "quiz_term_not_taught")
      .map((i) => i.untaughtTerms?.map((t) => t.term));
  const terms = ["assembly", "public", "vote", "α", "β"];
  expect(warnings([asked("Read `A => B` and `let go`", 0, ["One", "Two"])], "Meeting.")).toEqual([
    ["A", "B", "let", "go"],
  ]);
  expect(warnings([asked("Read `x => measure(x)`", 0, ["One", "Two"])])).toEqual([["measure"]]);
  expect(
    warnings([question, { ...question, code: { language: "text", source: "A record" } }]),
  ).toEqual([terms, terms]);
  expect(warnings([question], "The assembly held a public vote. α and β")).toEqual([]);
  expect(warnings([{ ...question, code: snippet }])).toEqual([]);
  expect(
    warnings([
      {
        ...question,
        code: snippet,
        variants: [{ prompt: question.prompt, code: { language: "history", source: "A record" } }],
      },
    ]),
  ).toEqual([terms]);
  expect(
    warnings(
      [asked("Read `const x: string = labelName();` and `x`", 0, ["One", "Two"])],
      "A string",
    ),
  ).toEqual([["labelName"]]);
});

test("an API introduced in a distractor still warns when the feedback explains it", () => {
  const block = quiz([
    {
      ...asked("How would you read this?", 0, ["Open the file", "Call `Readable.from(x)`"]),
      code: { language: "js", source: "const x = ['a'];" },
      explanation: "Readable.from creates a stream.",
    },
  ]);
  const warnings = report([lesson([block])]).issues.filter(
    (i) => i.code === "quiz_term_not_taught",
  );
  expect(warnings).toMatchObject([{ untaughtTerms: [{ term: "Readable.from", optionIndex: 1 }] }]);
});

test("an option sees bindings from its prompt only when every Question Variant supplies them", () => {
  const q = asked("Given `let batchSize = 2`, which value is larger?", 0, [
    "`batchSize`",
    "`batchSize + 1`",
  ]);
  const block = quiz([q, { ...q, variants: [{ prompt: "Which value is larger?" }] }]);
  const issues = report([lesson([block])]).issues.filter(
    (issue) => issue.code === "quiz_term_not_taught",
  );
  expect(
    issues.map(({ questionIndex, untaughtTerms }) => ({ questionIndex, untaughtTerms })),
  ).toEqual([{ questionIndex: 1, untaughtTerms: [{ term: "batchSize", optionIndex: 0 }] }]);
});

test("emphasis inside a Quiz term preserves the visible spelling", () => {
  const block = quiz([asked("Will **T**CP carry a packet?", 0, ["Yes", "No"])]);
  const result = report([lesson([theory("term", "A TCP socket."), block])]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toEqual([]);
});

test("dotted abbreviations in ordinary prose are not mistaken for member access", () => {
  const block = quiz([asked("At what time, e.g. 3 p.m., would a.b run?", 0, ["Early", "Late"])]);
  const result = report([lesson([block])]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toMatchObject([
    { untaughtTerms: [{ term: "a.b" }] },
  ]);
});

test("ordinary vocabulary, title casing and numeric literals do not signal terminology", () => {
  const result = report([
    lesson([
      quiz([asked("Which Module has 42 sockets?", 0, ["The small module", "The large module"])]),
    ]),
  ]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toEqual([]);
});

test("inline code matches trivial Latin plurals and visible Markdown across emphasis", () => {
  const block = quiz([asked("Which `SOCKET` sends `packets`?", 0, ["One", "Two"])]);
  const result = report([lesson([block, theory("idea", "Open **sock**ets and send a packet.")])]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toEqual([]);
});

test("Unicode acronym shapes work in Russian prose without stemming", () => {
  const word = temperaturePrompt.split(" ")[1]!;
  const acronym = word.slice(0, 3).toUpperCase();
  const block = quiz([asked(temperaturePrompt + " TCP " + acronym, 0, [word, word + "?"])]);
  const check = (markdown: string) =>
    report([lesson([theory("idea", markdown), block])]).issues.filter(
      (issue) => issue.code === "quiz_term_not_taught",
    );
  expect(check(temperaturePrompt)).toMatchObject([
    { untaughtTerms: [{ term: "TCP" }, { term: acronym }] },
  ]);
  expect(check("tcp " + acronym.toLowerCase())).toEqual([]);
});

function topicWithLessons(slug: string, ...lessons: TrackCheckLesson[]) {
  return { slug, topicId: slug, lessons };
}

test.each([
  { name: "direct", edges: [{ from: "promises", to: "streams" }] },
  {
    name: "transitive",
    edges: [
      { from: "promises", to: "iteration" },
      { from: "iteration", to: "streams" },
    ],
  },
])("prompts and Question Variants can use terms from $name prerequisites", ({ edges }) => {
  const prompt = "When would you use `Promise.all`?";
  const block = quiz([
    asked(prompt, 0, ["Together", "In order"]),
    { ...asked("Which order works?", 1, ["Together", "In order"]), variants: [{ prompt }] },
  ]);
  const result = checkTrack({
    topics: ["streams", "iteration", "promises"],
    edges,
    topicsContent: [
      topicWithLessons("streams", lesson([block])),
      topicWithLessons("iteration", lesson([theory()], "iterator")),
      topicWithLessons("promises", lesson([theory("all", "Use Promise.all.")], "all")),
    ],
  });
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toEqual([]);
});

test("without edges only this and earlier Lessons in the Topic teach a Quiz term", () => {
  const tcp = theory("read", "Read a TCP socket.");
  const block = quiz([asked("What does TCP carry?", 1, ["A file", "Data"])]);
  const other = { topicId: "other", slug: "other", lessons: [lesson([tcp], "other-lesson")] };
  const result = checkTrack({
    topics: [other.slug, topic.slug],
    edges: [],
    topicsContent: [
      other,
      { ...topic, lessons: [lesson([block]), lesson([tcp], "middle"), lesson([block], "last")] },
    ],
  });
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toMatchObject([
    { lessonId },
  ]);
});

test("a cyclic proposal teaches prerequisite aliases and preserves Lesson order and snippet scope", () => {
  const snippet = {
    ...asked("Which value is shown?", 0, ["One", "Two"]),
    code: { language: "js", source: "snippetOnly()" },
  };
  const source = {
    ...lesson([quiz([snippet])], "source"),
    terms: [{ id: "stream", term: "stream", aliases: ["StreamAlias"], definition: "A sequence." }],
  };
  const block = quiz([asked("Does StreamAlias use snippetOnly or laterCall?", 0, ["Yes", "No"])]);
  const result = checkTrack({
    topics: ["source", "reader"],
    edges: [{ from: "reader", to: "source" }],
    proposedEdges: [{ from: "source", to: "reader" }],
    topicsContent: [
      topicWithLessons("source", source),
      topicWithLessons(
        "reader",
        lesson([block]),
        lesson([theory("next", "Use laterCall.")], "later"),
      ),
    ],
  });
  expect(result.issues).toContainEqual(expect.objectContaining({ code: "cycle" }));
  expect(result.issues.filter((i) => i.code === "quiz_term_not_taught")).toMatchObject([
    { lessonId, untaughtTerms: [{ term: "snippetOnly" }, { term: "laterCall" }] },
  ]);
});

test("a sibling cannot teach Quiz wording through a Topic outside the Track", () => {
  const block = quiz([asked("When does Promise.all settle?", 0, ["Immediately", "Later"])]);
  const result = checkTrack({
    topics: ["root", "promises", "streams"],
    edges: [
      { from: "root", to: "promises" },
      { from: "root", to: "streams" },
      { from: "promises", to: "outside" },
    ],
    proposedEdges: [{ from: "outside", to: "streams" }],
    topicsContent: [
      topicWithLessons("root", lesson([theory()], "root")),
      topicWithLessons("promises", lesson([theory("all", "Use Promise.all.")], "all")),
      topicWithLessons("streams", lesson([block])),
    ],
  });
  expect(result.issues.filter((i) => i.code === "quiz_term_not_taught")).toMatchObject([
    { lessonId, untaughtTerms: [{ term: "Promise.all" }] },
  ]);
});

test("glossary names, aliases and definitions teach terms in this and later Lessons", () => {
  const block = quiz([asked("Which API accepts a URI in UTF8?", 0, ["One", "Two"])]);
  const terms = [
    { id: "api", term: "API", aliases: ["URI"], definition: "The interface uses UTF8." },
  ];
  const first = { ...lesson([block]), terms };
  const result = report([first, lesson([block], "next")]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toEqual([]);
});

test("includes learner-facing Block fields and excludes markup destinations and Quiz feedback", () => {
  const blocks = [
    {
      type: "theory",
      markdown: "# HeadingTerm\nSee [LabelTerm](https://example.test/HiddenTerm).",
    },
    { type: "callout", markdown: "CalloutTerm" },
    { type: "code", code: "CodeTerm", explanation: "ExplainTerm" },
    { type: "comparison", before: "BeforeTerm", after: "AfterTerm", explanation: "DiffTerm" },
    { type: "diagram", caption: "CaptionTerm", source: "flowchart LR\nA[NodeTerm] --> B" },
    { type: "link", note: "NoteTerm" },
    {
      ...quiz([
        {
          ...asked(
            "HeadingTerm LabelTerm CalloutTerm CodeTerm ExplainTerm BeforeTerm AfterTerm DiffTerm CaptionTerm NodeTerm NoteTerm TitleTerm HiddenTerm FeedbackTerm",
            0,
            ["One", "Two"],
          ),
          explanation: "FeedbackTerm",
        },
      ]),
      title: "TitleTerm",
    },
  ];
  const result = report([lesson(blocks)]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toMatchObject([
    { untaughtTerms: [{ term: "HiddenTerm" }, { term: "FeedbackTerm" }] },
  ]);
});

test("Question Variants use their effective snippet and other questions can supply a term", () => {
  const code = (source: string) => ({ language: "js", source });
  const result = report([
    lesson([
      quiz([
        {
          ...asked("Which call uses ownName and sharedName?", 0, ["One", "Two"]),
          code: code("ownName()"),
          variants: [
            { prompt: "When does ownName return?" },
            { prompt: "Which call uses variantName and absentName?", code: code("variantName()") },
          ],
        },
      ]),
      quiz(
        [
          {
            ...asked("Which call uses variantName?", 0, ["One", "Two"]),
            code: code("sharedName()"),
          },
        ],
        "next",
      ),
    ]),
  ]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toMatchObject([
    {
      blockId: "check",
      patchPath: "questions[0].variants[1].prompt",
      untaughtTerms: [{ term: "absentName", variantIndex: 1 }],
      message: expect.stringContaining("variant 2 prompt"),
    },
  ]);
});

test("one warning lists the first five distinct terms and the field of each first occurrence", () => {
  const result = report([
    lesson([
      quiz([asked("Read TCP or TCP over UDP?", 0, ["Use HTTP with DNS", "Use TLS over SSH"])]),
    ]),
  ]);
  expect(result.issues.filter((issue) => issue.code === "quiz_term_not_taught")).toMatchObject([
    {
      patchPath: "questions[0].prompt",
      untaughtTerms: [
        { term: "TCP" },
        { term: "UDP" },
        { term: "HTTP", optionIndex: 0 },
        { term: "DNS", optionIndex: 0 },
        { term: "TLS", optionIndex: 1 },
      ],
    },
  ]);
});

test("Quiz wording and teaching text both come from the original Lesson", () => {
  const block = quiz([asked("Read TCP?", 0, ["Yes", "No"])]);
  const original = {
    ...lesson([theory("idea", "Network sockets carry data."), block]),
    translations: [
      {
        language: "en",
        sourceRevision: 1,
        blocks: {
          idea: { type: "theory", markdown: "TCP carries data." },
          check: {
            type: "quiz",
            questions: [{ prompt: "Read UDP?", options: [{ text: "Yes" }, { text: "No" }] }],
          },
        },
      },
    ],
  };
  expect(
    report([original]).issues.filter((issue) => issue.code === "quiz_term_not_taught"),
  ).toMatchObject([{ untaughtTerms: [{ term: "TCP" }] }]);
});

test("a variant-only snippet cannot teach a term in the primary prompt", () => {
  const block = quiz([
    {
      ...asked("Which step needs a DNS lookup?", 0, ["One", "Two"]),
      variants: [{ prompt: "Why does DNS run?", code: { language: "text", source: "DNS lookup" } }],
    },
  ]);
  expect(
    report([lesson([block])]).issues.filter((issue) => issue.code === "quiz_term_not_taught"),
  ).toMatchObject([{ patchPath: "questions[0].prompt", untaughtTerms: [{ term: "DNS" }] }]);
});

test("position warnings identify each affected Quiz field in either language", () => {
  // Excerpts from the Node.js streams Quiz explanations supplied for triage.
  const markers = [
    "**A.** for await не запускает несколько тел параллельно при поступлении данных.",
    "**B.** close не управляет окончанием отдельного сохранения.",
    "**C.** Цикл сам не создаёт параллелизм обработки.",
    "**A.** Преждевременное закрытие может произойти без успешного end.",
    "**B.** Несколько порций ещё не означают, что получены все данные.",
  ];
  const positive = [
    ...markers,
    "A) A timer fires.",
    "B: The stream ends.",
    "Б. Поток закрывается.",
    "См. (в).",
    "Выберите вариант 2.",
    "Сравните вариант Б.",
    "See option 3 or answer C.",
    "Проверьте первый ответ.",
    "Подходит второй вариант.",
    "Consider the second answer.",
    "Try the last option.",
    "См. ответ выше.",
    "Используйте ответ ниже.",
  ];
  const negative = [
    "Use a buffer to collect bytes.",
    "Передайте поток в обработчик.",
    "Ответ с сервера готов.",
    "Запишите ответ в буфер.",
    "Inspect `answer C` and `(в)`.",
    "Run an A/B testing experiment.",
    "Plan B: retry the request.",
    "Promise A+ describes chaining.",
    "HTTP 2 supports multiplexing.",
    "Node 26 supports ES2015 syntax.",
    "Первый chunk может быть пустым.",
    "The first call opens a file.",
    "1. Open a file.\n2. Close it.",
    "- Read\n- Write",
    "Pass a value of type A.",
  ];
  const warnings = (q: Record<string, unknown>) =>
    report([lesson([quiz([q])])]).issues.filter((i) => i.code === "quiz_option_position_reference");
  const base = {
    prompt: "Choose a stream.",
    options: [{ text: "Readable" }, { text: "Writable" }],
    correctIndex: 0,
  };
  for (const explanation of positive)
    expect(warnings({ ...base, explanation }), explanation).toMatchObject([
      { patchPath: "questions[0].explanation", severity: "warning" },
    ]);
  for (const explanation of negative)
    expect(warnings({ ...base, explanation }), explanation).toEqual([]);
  expect(
    warnings({
      ...base,
      prompt: "See option 3",
      variants: [{ prompt: "See answer C" }],
      options: [{ text: "The last option", feedback: "См. вариант Б." }, { text: "Writable" }],
    }).map((i) => i.patchPath),
  ).toEqual([
    "questions[0].prompt",
    "questions[0].variants[0].prompt",
    "questions[0].options[0].text",
    "questions[0].options[0].feedback",
  ]);
});

test("check_track locates missing, miscounted and marked objectives without echoing their text", () => {
  const check = (audience: string | null, objectives: string[], lessons = inRangeLessons()) =>
    checkTrack({
      topics: [topic.slug],
      edges: [],
      track: { slug: "timers", audience },
      topicsContent: [{ ...topic, objectives, lessons }],
    });
  const missing = check(" ", []);
  expect(missing.ok).toBe(true);
  expect(missing.issues).toEqual([
    {
      code: "track_audience_missing",
      severity: "warning",
      slugs: [],
      message: "Track timers has no audience.",
    },
    {
      code: "topic_objectives_missing",
      severity: "warning",
      slugs: [topic.slug],
      topicId: topic.topicId,
      message: "Topic event-loop has no objectives.",
    },
  ]);
  expect(check(null, [], []).issues.map((i) => i.code)).toEqual(["topic_without_lessons"]);
  for (const marker of ["- ", "* ", "+ ", "• ", "12. ", "1) ", "# ", "###### "]) {
    const marked = check("For developers.", ["  " + marker + "Trace", "- Predict"]);
    expect(marked.ok).toBe(true);
    expect(marked.issues.map((i) => i.code)).toEqual([
      "topic_objectives_count",
      "topic_objective_not_plain_text",
    ]);
    expect(marked.issues[1]).toEqual({
      code: "topic_objective_not_plain_text",
      severity: "warning",
      slugs: [topic.slug],
      topicId: topic.topicId,
      message: "Remove list or heading markers from objectives in Topic event-loop.",
    });
  }
  expect(check("For developers.", Array(7).fill("Trace")).issues.map((i) => i.code)).toEqual([
    "topic_objectives_count",
  ]);
  expect(
    check("For developers.", ["Trace a - b", "3.5 seconds", "C# basics", "####### text"]).issues,
  ).toEqual([]);
});

const writeShared = {
  type: "exercise" as const,
  introduction: "Practice addition.",
  statement: {
    goal: "Return the sum.",
    requirements: ["Accept two numbers."],
    examples: [{ input: "1, 2", output: "3" }],
    constraints: ["No mutation."],
    estimatedMinutes: 7,
  },
  difficulty: "easy" as const,
  capstone: false,
  runtime: "node-26" as const,
  command: "test" as const,
};
const writeStarter = {
  path: "sum.js",
  role: "starter" as const,
  content: "export function sum(a,b) {}",
};
const writeSolutionLine = "export const sum = (left, right) => left + right;";
const writeTask = {
  kind: "write" as const,
  files: [
    writeStarter,
    { path: "sum.test.js", role: "test" as const, content: "test('pair', checkPair)" },
    {
      path: "hidden.js",
      role: "hiddenTest" as const,
      content: "test('zero', checkZero)\ntest('negative', checkNegative)",
    },
    { path: "answer.js", role: "solution" as const, content: writeSolutionLine },
  ],
  checks: [
    { id: "pair", title: "Adds a pair", visibility: "visible" as const, onFail: "Check both." },
    { id: "zero", title: "Adds zero", visibility: "hidden" as const, onFail: "Keep zero." },
    {
      id: "negative",
      title: "Adds negatives",
      visibility: "hidden" as const,
      onFail: "Keep sign.",
    },
  ],
  hints: [
    { tier: "nudge" as const, text: "Which operator combines the inputs?" },
    { tier: "concept" as const, text: "Return one expression from both parameters." },
  ],
  explanation: "Add the two operands.",
};
const writeExercise = { ...writeShared, ...writeTask };

function exerciseWarnings(body: unknown) {
  return exerciseV2Issues(ExerciseV2Input.parse(body));
}

test("exercise_hint_leaks_solution warns once per Hint that copies a distinctive solution line", () => {
  expect(exerciseWarnings(writeExercise)).toEqual([]);
  const leaked = exerciseWarnings({
    ...writeExercise,
    hints: [
      { tier: "nudge", text: "Which operator combines the inputs?" },
      { tier: "near-solution", text: "Use this line.\n" + writeSolutionLine },
    ],
  });
  expect(leaked).toMatchObject([{ code: "exercise_hint_leaks_solution", patchPath: "hints[1]" }]);
  expect(JSON.stringify(leaked)).not.toContain("left + right");
});

test("exercise_hint_leaks_solution ignores imports, braces, short lines, comments and starter-shared lines", () => {
  const shared = "export function sum(a,b) { return a + b; }";
  const source = [
    "import { strict as assert } from 'node:assert';",
    "}",
    "return 1;",
    "// a long distinctive comment that should stay quiet",
    shared,
    writeSolutionLine,
  ].join("\n");
  const quiet = exerciseWarnings({
    ...writeExercise,
    files: writeExercise.files.map((file) => {
      if (file.role === "starter") return { ...file, content: shared };
      if (file.role === "solution") return { ...file, content: source };
      return file;
    }),
    hints: [
      {
        tier: "nudge",
        text: [
          "import { strict as assert } from 'node:assert';",
          "}",
          "return 1;",
          "// a long distinctive comment that should stay quiet",
          shared,
        ].join("\n"),
      },
      { tier: "concept", text: "Return one expression from both parameters." },
    ],
  });
  expect(quiet.filter((issue) => issue.code === "exercise_hint_leaks_solution")).toEqual([]);
  expect(
    exerciseWarnings({
      ...writeExercise,
      files: writeExercise.files.map((file) =>
        file.role === "solution" ? { ...file, content: source } : file,
      ),
      hints: [
        { tier: "nudge", text: "See the solution.\n" + writeSolutionLine },
        { tier: "concept", text: "Return one expression from both parameters." },
      ],
    }).filter((issue) => issue.code === "exercise_hint_leaks_solution"),
  ).toMatchObject([{ patchPath: "hints[0]" }]);
});

test("exercise_answer_tolerance_suspicious warns for a range that spans zero or a unit around zero", () => {
  const { runtime: _runtime, command: _command, ...textShared } = writeShared;
  const number = {
    ...textShared,
    kind: "answer" as const,
    mode: "number" as const,
    files: [],
    checks: [],
    hints: writeTask.hints,
    explanation: "Two stops.",
    statement: { ...writeShared.statement, examples: [] },
    value: 2.5,
    tolerance: 0.05,
  };
  expect(exerciseWarnings(number)).toEqual([]);
  expect(exerciseWarnings({ ...number, value: 2.5, tolerance: 2.5 })).toMatchObject([
    { code: "exercise_answer_tolerance_suspicious", patchPath: "tolerance" },
  ]);
  expect(exerciseWarnings({ ...number, value: -4, tolerance: 4 })).toMatchObject([
    { code: "exercise_answer_tolerance_suspicious", patchPath: "tolerance" },
  ]);
  expect(exerciseWarnings({ ...number, value: 0, tolerance: 1 })).toMatchObject([
    { code: "exercise_answer_tolerance_suspicious", patchPath: "tolerance" },
  ]);
  expect(exerciseWarnings({ ...number, value: 0, tolerance: 0.5 })).toEqual([]);
  const parsed = ExerciseV2Input.parse(number);
  if (!("kind" in parsed) || parsed.kind !== "answer") throw new Error("Expected an answer task");
  expect(
    exerciseV2Issues({
      ...parsed,
      value: 2.5,
      tolerance: Number.POSITIVE_INFINITY,
    }),
  ).toMatchObject([{ code: "exercise_answer_tolerance_suspicious", patchPath: "tolerance" }]);
});

test("exercise_answer_duplicate_accepted uses the answer checker normalisation", () => {
  const { runtime: _runtime, command: _command, ...textShared } = writeShared;
  const text = {
    ...textShared,
    kind: "answer" as const,
    mode: "text" as const,
    files: [],
    checks: [],
    hints: writeTask.hints,
    explanation: "The capital.",
    statement: { ...writeShared.statement, examples: [] },
    acceptedAnswers: ["Athens", "Pallas"],
  };
  expect(exerciseWarnings(text)).toEqual([]);
  expect(
    exerciseWarnings({ ...text, acceptedAnswers: ["Athens", "  athens. ", "Pallas"] }),
  ).toMatchObject([
    { code: "exercise_answer_duplicate_accepted", patchPath: "acceptedAnswers[1]" },
  ]);
  expect(
    exerciseWarnings({ ...text, acceptedAnswers: ["Белое озеро", "белое   озеро!"] }),
  ).toMatchObject([
    { code: "exercise_answer_duplicate_accepted", patchPath: "acceptedAnswers[1]" },
  ]);
});

test("exercise_order_spoiler flags leading ordinals in English and Russian and ignores mid-sentence numbers", () => {
  const { runtime: _runtime, command: _command, ...textShared } = writeShared;
  const order = {
    ...textShared,
    kind: "order" as const,
    files: [],
    checks: [],
    hints: writeTask.hints,
    explanation: "Follow the path.",
    statement: { ...writeShared.statement, examples: [] },
    items: [
      { id: "a", text: "Lake" },
      { id: "b", text: "Bridge" },
      { id: "c", text: "Square" },
    ],
  };
  expect(exerciseWarnings(order)).toEqual([]);
  expect(
    exerciseWarnings({
      ...order,
      items: [
        { id: "a", text: "1. Mix the dough" },
        { id: "b", text: "Then bake" },
        { id: "c", text: "Finally cool" },
      ],
    }).map((issue) => issue.patchPath),
  ).toEqual(["items[0].text", "items[1].text", "items[2].text"]);
  expect(
    exerciseWarnings({
      ...order,
      items: [
        { id: "a", text: "Сначала смешайте тесто" },
        { id: "b", text: "Затем испеките" },
        { id: "c", text: "В конце остудите" },
      ],
    }).map((issue) => issue.code),
  ).toEqual(["exercise_order_spoiler", "exercise_order_spoiler", "exercise_order_spoiler"]);
  expect(
    exerciseWarnings({
      ...order,
      items: [
        { id: "a", text: "Read 1 file" },
        { id: "b", text: "Ask for the first request" },
        { id: "c", text: "Первый запрос к API" },
      ],
    }),
  ).toEqual([]);
});

function completeQuestion(
  prompt: string,
  correctIndex: number,
  options: { text: string; feedback?: string }[],
  extra: Record<string, unknown> = {},
) {
  return {
    prompt,
    options,
    correctIndex,
    variants: [{ prompt: `${prompt} again` }],
    ...extra,
  };
}

function practiceBody(
  kind: "write" | "fix" | "predict" | "order" | "answer" | "explain",
  difficulty: "easy" | "medium" | "hard" = "medium",
  extra: Record<string, unknown> = {},
) {
  return {
    type: "exercise" as const,
    title: "Practice",
    introduction: "Apply the idea.",
    statement: {
      goal: "Solve the case.",
      requirements: [],
      examples: [],
      constraints: [],
      estimatedMinutes: 5,
    },
    difficulty,
    capstone: false,
    kind,
    files: [],
    checks: [],
    hints: [],
    explanation: "Done.",
    ...extra,
  };
}

test("quiz_option_missing_feedback warns once per question and skips the correct option", () => {
  const missing = report([
    lesson([
      quiz([
        completeQuestion("Pick one", 0, [
          { text: "Right" },
          { text: "Wrong" },
          { text: "Also wrong", feedback: "   " },
        ]),
      ]),
    ]),
  ]);
  expect(missing.issues.filter((issue) => issue.code === "quiz_option_missing_feedback")).toEqual([
    expect.objectContaining({
      severity: "warning",
      questionIndex: 0,
      optionIndex: 1,
      patchPath: "questions[0].options[1].feedback",
      message: expect.stringMatching(/options 2, 3/),
    }),
  ]);
  const quiet = report([
    lesson([
      quiz([
        completeQuestion("Pick one", 0, [
          { text: "Right" },
          { text: "Wrong", feedback: "That confuses the order." },
        ]),
      ]),
    ]),
  ]);
  expect(quiet.issues.filter((issue) => issue.code === "quiz_option_missing_feedback")).toEqual([]);
});

test("quiz_missing_variant warns once per Quiz Block and lists the questions", () => {
  const missing = report([
    lesson([
      quiz([
        {
          prompt: "First",
          options: [{ text: "A" }, { text: "B", feedback: "Not A." }],
          correctIndex: 0,
        },
        completeQuestion("Second", 1, [{ text: "A", feedback: "Not B." }, { text: "B" }]),
        {
          prompt: "Third",
          options: [{ text: "A" }, { text: "B", feedback: "Not A." }],
          correctIndex: 0,
          variants: [],
        },
      ]),
    ]),
  ]);
  expect(missing.issues.filter((issue) => issue.code === "quiz_missing_variant")).toEqual([
    expect.objectContaining({
      severity: "warning",
      questionIndex: 0,
      patchPath: "questions[0].variants",
      message: expect.stringMatching(/questions 1, 3/),
    }),
  ]);
  const quiet = report([
    lesson([
      quiz([completeQuestion("First", 0, [{ text: "A" }, { text: "B", feedback: "Not A." }])]),
    ]),
  ]);
  expect(quiet.issues.filter((issue) => issue.code === "quiz_missing_variant")).toEqual([]);
});

test("lesson_term_never_tested matches RU and EN Terms, aliases and linked Exercises", () => {
  const taught = (markdown: string, terms: TrackCheckLesson["terms"], questions: unknown[]) =>
    report([
      {
        ...lesson([theory("idea", markdown), quiz(questions as Record<string, unknown>[])]),
        terms,
      } as TrackCheckLesson,
    ]);
  const unused = taught(
    "A clock.",
    [{ id: "timer", term: "timer", definition: "A clock." }],
    [
      completeQuestion("When does it run?", 0, [
        { text: "Later" },
        { text: "Now", feedback: "The task is still running." },
      ]),
    ],
  );
  expect(unused.issues.filter((issue) => issue.code === "lesson_term_unused")).toHaveLength(1);
  expect(unused.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toEqual([]);

  const untested = taught(
    "A timer waits.",
    [{ id: "timer", term: "timer", definition: "A clock." }],
    [
      completeQuestion("When does it run?", 0, [
        { text: "Later" },
        { text: "Now", feedback: "The task is still running." },
      ]),
    ],
  );
  expect(untested.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toEqual([
    expect.objectContaining({
      severity: "warning",
      patchPath: "terms[0]",
      lessonId,
    }),
  ]);

  const alias = taught(
    "A timer waits.",
    [{ id: "timer", term: "timer", aliases: ["clock"], definition: "A clock." }],
    [
      completeQuestion("What does the clock measure?", 0, [
        { text: "Delay" },
        { text: "Order", feedback: "Order is the queue." },
      ]),
    ],
  );
  expect(alias.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toEqual([]);

  const russian = taught(
    "Таймер ждёт.",
    [{ id: "timer", term: "Таймер", definition: "Часы." }],
    [
      completeQuestion("Когда сработает таймер?", 0, [
        { text: "Позже" },
        { text: "Сейчас", feedback: "Задача ещё выполняется." },
      ]),
    ],
  );
  expect(russian.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toEqual([]);

  const noTerms = report([
    lesson([
      theory("idea", "A timer waits."),
      quiz([
        completeQuestion("When does it run?", 0, [
          { text: "Later" },
          { text: "Now", feedback: "The task is still running." },
        ]),
      ]),
    ]),
  ]);
  expect(noTerms.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toEqual([]);

  const viaExercise = checkTrack({
    topics: [topic.slug],
    edges: [],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent: [
      {
        ...topic,
        lessons: [
          {
            ...lesson([
              theory("idea", "A timer waits."),
              quiz([
                completeQuestion("When does it run?", 0, [
                  { text: "Later" },
                  { text: "Now", feedback: "The task is still running." },
                ]),
              ]),
            ]),
            terms: [{ id: "timer", term: "timer", definition: "A clock." }],
          },
        ],
      },
    ],
    exercises: [
      {
        id: "ex-1",
        unlockedBy: [lessonId],
        relatedLessons: [],
        body: practiceBody("explain", "easy", {
          statement: {
            goal: "Name the timer.",
            requirements: [],
            examples: [],
            constraints: [],
            estimatedMinutes: 5,
          },
        }) as never,
      },
    ],
  });
  expect(viaExercise.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toEqual(
    [],
  );

  const codeOnly = checkTrack({
    topics: [topic.slug],
    edges: [],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent: [
      {
        ...topic,
        lessons: [
          {
            ...lesson([
              theory("idea", "A timer waits."),
              quiz([
                completeQuestion("When does it run?", 0, [
                  { text: "Later" },
                  { text: "Now", feedback: "The task is still running." },
                ]),
              ]),
            ]),
            terms: [{ id: "timer", term: "timer", definition: "A clock." }],
          },
        ],
      },
    ],
    exercises: [
      {
        id: "ex-1",
        unlockedBy: [lessonId],
        relatedLessons: [],
        body: practiceBody("write", "easy", {
          files: [{ path: "main.js", role: "starter", content: "const timer = 1;" }],
        }) as never,
      },
    ],
  });
  expect(codeOnly.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toHaveLength(
    1,
  );
});

test("track_exercise_kind_skew fires from five tasks and an 80 percent share", () => {
  const lessons = inRangeLessons();
  const run = (kinds: Array<"write" | "predict">) =>
    report(lessons, {
      exercises: kinds.map((kind, index) => ({
        id: "ex-" + index,
        unlockedBy: [lessonId],
        relatedLessons: [],
        body: practiceBody(kind, "easy") as never,
      })),
    });
  expect(
    run(["write", "write", "write", "write"]).issues.filter(
      (issue) => issue.code === "track_exercise_kind_skew",
    ),
  ).toEqual([]);
  expect(
    run(["write", "write", "write", "write", "write"]).issues.filter(
      (issue) => issue.code === "track_exercise_kind_skew",
    ),
  ).toEqual([
    expect.objectContaining({
      severity: "warning",
      message: expect.stringMatching(/write.*5 of 5.*predict/),
    }),
  ]);
  expect(
    run(["write", "write", "write", "write", "predict"]).issues.filter(
      (issue) => issue.code === "track_exercise_kind_skew",
    ),
  ).toEqual([
    expect.objectContaining({
      message: expect.stringMatching(/write.*4 of 5.*80%/),
    }),
  ]);
  expect(
    run(["write", "write", "write", "predict", "predict"]).issues.filter(
      (issue) => issue.code === "track_exercise_kind_skew",
    ),
  ).toEqual([]);
});

test("track_missing_easy_ramp warns when no easy Exercise unlocks in the first two Topics", () => {
  const topicAt = (slug: string, topicId: string, id: string) => ({
    slug,
    topicId,
    lessons: [
      lesson(
        [
          ...referenceBlocks,
          theory(),
          quiz([
            completeQuestion("Ready?", 0, [
              { text: "Yes" },
              { text: "No", feedback: "Read the Lesson." },
            ]),
          ]),
        ],
        id,
        slug,
      ),
    ],
  });
  const topicsContent = [
    topicAt("one", "t1", "l1"),
    topicAt("two", "t2", "l2"),
    topicAt("three", "t3", "l3"),
  ];
  const exercise = (
    id: string,
    unlockedBy: string[],
    difficulty: "easy" | "medium" | "hard" = "medium",
  ) => ({
    id,
    unlockedBy,
    relatedLessons: [] as string[],
    body: practiceBody("write", difficulty) as never,
  });
  const late = checkTrack({
    topics: ["one", "two", "three"],
    edges: [],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent,
    exercises: [exercise("a", ["l3"], "easy"), exercise("b", ["l2"]), exercise("c", ["l1"])],
  });
  expect(late.issues.filter((issue) => issue.code === "track_missing_easy_ramp")).toEqual([
    expect.objectContaining({ severity: "warning", slugs: [] }),
  ]);
  const early = checkTrack({
    topics: ["one", "two", "three"],
    edges: [],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent,
    exercises: [exercise("a", ["l1"], "easy"), exercise("b", ["l2"]), exercise("c", ["l3"])],
  });
  expect(early.issues.filter((issue) => issue.code === "track_missing_easy_ramp")).toEqual([]);
  const few = checkTrack({
    topics: ["one", "two", "three"],
    edges: [],
    description: "Trace how the browser runs a timer after the current task.",
    topicsContent,
    exercises: [exercise("a", ["l3"], "easy"), exercise("b", ["l2"])],
  });
  expect(few.issues.filter((issue) => issue.code === "track_missing_easy_ramp")).toEqual([]);
});
