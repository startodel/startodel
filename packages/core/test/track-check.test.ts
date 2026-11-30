import { expect, test } from "vite-plus/test";
import {
  ANSWER_SKEW_MIN_QUESTIONS,
  checkTrack,
  checkTrackGraph,
  lessonSizeWarnings,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  MIN_TRACK_DESCRIPTION_LENGTH,
  TOPIC_LESSON_COUNT,
  trackPublishBlockedMessage,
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

function question(correctIndex: number, options = ["first", "second", "third"]) {
  return { prompt: "Which line runs first?", options, correctIndex };
}

function lesson(blocks: unknown, id = lessonId, title = "When a timer runs") {
  return { id, title, blocks };
}

function lessonCountMessage(slug: string, count: number) {
  const noun = count === 1 ? "Lesson" : "Lessons";
  return `Topic ${slug} has ${count} ${noun}. The recommended range is ${TOPIC_LESSON_COUNT.min}–${TOPIC_LESSON_COUNT.max}.`;
}

/** Two Lessons inside the recommended range, with Quizzes that are not skewed. */
function inRangeLessons() {
  return [
    lesson([theory(), quiz([question(0), question(1)])]),
    lesson([theory("next"), quiz([question(1), question(0)], "next")], "lesson-2", "The next turn"),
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

test("a Topic outside the recommended Lesson count warns, and zero Lessons stays an error only", () => {
  const ready = [theory(), quiz([question(0), question(1)])];
  function counted(count: number) {
    return report(
      Array.from({ length: count }, (_, index) =>
        lesson(ready, `lesson-${index}`, `Part ${index}`),
      ),
    );
  }
  for (const count of [TOPIC_LESSON_COUNT.min, 3, TOPIC_LESSON_COUNT.max])
    expect(counted(count).issues, String(count)).toEqual([]);
  for (const count of [1, TOPIC_LESSON_COUNT.max + 1]) {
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
        { prompt: "Missing", options: ["a", "b"] },
        { prompt: "High", options: ["a", "b"], correctIndex: 2 },
        { prompt: "Fraction", options: ["a", "b"], correctIndex: 0.5 },
        { prompt: "Negative", options: ["a", "b"], correctIndex: -1 },
        { prompt: "One", options: ["only"], correctIndex: 0 },
        { prompt: "Copied", options: ["same", " same "], correctIndex: 0 },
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
  ).toEqual(["topic_lesson_count"]);
});

test("an out-of-range correctIndex is excluded from the skew count", () => {
  const result = report([
    lesson([
      quiz([
        question(1),
        question(1),
        question(1),
        question(1),
        { prompt: "Broken", options: ["a", "b"], correctIndex: 9 },
      ]),
    ]),
  ]);
  expect(result.issues.map((issue) => issue.code)).toEqual([
    "quiz_correct_index",
    "topic_lesson_count",
    "answer_skew_lesson",
    "answer_skew_track",
  ]);
});

test("a Lesson with Blocks and no Quiz is a warning", () => {
  const result = report([lesson([theory()])]);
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
  expect(result.issues.map((issue) => issue.code)).toEqual([
    "topic_lesson_count",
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
