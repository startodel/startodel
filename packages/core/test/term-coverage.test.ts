import { expect, test } from "vite-plus/test";
import {
  checkTrack,
  lessonTermCoverage,
  scoreTrack,
  type LessonBlocks,
  type LessonTerms,
  type StoredExercise,
  type TrackScorecardInput,
} from "../src/index.ts";
import { collectFacts } from "../src/scorecard-facts.ts";

const topic = { slug: "streams", topicId: "topic-1" };

function theory(markdown: string, id = "idea") {
  return { type: "theory" as const, id, markdown };
}

function quiz(
  prompt: string,
  options: { text: string; feedback?: string }[],
  extra: Record<string, unknown> = {},
) {
  return {
    type: "quiz" as const,
    id: "check",
    questions: [
      {
        prompt,
        options,
        correctIndex: 0,
        variants: [{ prompt: `${prompt} again` }],
        ...extra,
      },
    ],
  };
}

function explainExercise(
  goal: string,
  unlockedBy: string[],
  relatedLessons: string[] = [],
): { id: string; unlockedBy: string[]; relatedLessons: string[]; body: StoredExercise } {
  return {
    id: "ex-1",
    unlockedBy,
    relatedLessons,
    body: {
      type: "exercise",
      title: "Practice",
      introduction: "Apply the idea.",
      statement: {
        goal,
        requirements: [],
        examples: [],
        constraints: [],
        estimatedMinutes: 5,
      },
      difficulty: "easy",
      capstone: false,
      kind: "explain",
      files: [],
      checks: [],
      hints: [],
      explanation: "Done.",
      rubric: ["Name the idea."],
    } as StoredExercise,
  };
}

type SharedLesson = {
  id: string;
  title: string;
  position: number;
  blocks: LessonBlocks;
  terms: LessonTerms;
};

function sharedLessons(
  lessons: SharedLesson[],
  exercises: ReturnType<typeof explainExercise>[] = [],
) {
  const check = checkTrack({
    topics: [topic.slug],
    edges: [],
    description: "Trace how a stream moves bytes from a producer to a consumer.",
    topicsContent: [
      {
        ...topic,
        lessons: lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          blocks: lesson.blocks,
          terms: lesson.terms,
        })),
      },
    ],
    exercises,
  });
  const input = {
    track: {
      id: "track",
      description: "Trace how a stream moves bytes from a producer to a consumer.",
      audience: "beginners",
    },
    topics: [
      {
        id: topic.topicId,
        position: 0,
        objectives: ["Trace a stream"],
        lessons: lessons.map((lesson) => ({
          id: lesson.id,
          position: lesson.position,
          blocks: lesson.blocks,
          terms: lesson.terms,
        })),
      },
    ],
    exercises,
    report: { ok: true, issues: [] },
    verifications: [],
    audit: { inviteReady: true, items: [] },
    translations: {
      primaryLanguage: "en",
      availableLanguages: ["en"],
      visibleLanguages: ["en"],
      track: { languages: [{ language: "en", status: "original" }] },
      topics: [
        {
          id: topic.topicId,
          slug: topic.slug,
          languages: [{ language: "en", status: "original" }],
        },
      ],
      lessons: lessons.map((lesson) => ({
        id: lesson.id,
        topicId: topic.topicId,
        languages: [{ language: "en", status: "original", untranslatedBlockIds: [] }],
      })),
    },
    targetLanguages: ["en"],
    singleLanguageRequested: true,
  } as TrackScorecardInput;
  return { check, score: scoreTrack(input), facts: collectFacts(input) };
}

function coverageOf(lessons: SharedLesson[], exercises: ReturnType<typeof explainExercise>[] = []) {
  return lessonTermCoverage(
    [
      {
        lessons: lessons.map((lesson) => ({
          id: lesson.id,
          position: lesson.position,
          blocks: lesson.blocks,
          terms: lesson.terms,
        })),
      },
    ],
    exercises,
  );
}

function expectParity(
  lessons: SharedLesson[],
  termId: string,
  tested: boolean,
  exercises: ReturnType<typeof explainExercise>[] = [],
) {
  const { check, score, facts } = sharedLessons(lessons, exercises);
  const neverTested = check.issues.filter((issue) => issue.code === "lesson_term_never_tested");
  const quizzes = score.dimensions.find((dimension) => dimension.key === "quizzes")!;
  const gaps = facts.s.gaps.filter((gap) => gap.action.code === "term_not_tested");
  const helper = coverageOf(lessons, exercises).find((row) => row.termId === termId)!;
  expect(helper.tested).toBe(tested);
  expect(neverTested).toHaveLength(tested ? 0 : 1);
  expect(gaps.some((gap) => gap.action.targetId === termId)).toBe(!tested);
  expect(quizzes.metrics.glossaryTermsTestedPct).toBe(tested ? 100 : 0);
}

test("lessonTermCoverage records alias, later-Lesson Quiz and linked Exercise matches", () => {
  const aliasLesson: SharedLesson = {
    id: "l1",
    title: "Timers",
    position: 0,
    terms: [{ id: "timer", term: "timer", aliases: ["clock"], definition: "A clock." }],
    blocks: [
      theory("A timer waits."),
      quiz("What does the clock measure?", [
        { text: "Delay" },
        { text: "Order", feedback: "Order is the queue." },
      ]),
    ] as LessonBlocks,
  };
  expect(coverageOf([aliasLesson])).toEqual([
    {
      termId: "timer",
      lessonId: "l1",
      tested: true,
      matchedBy: "quiz",
      matchedAlias: "clock",
      sourceLessonId: "l1",
    },
  ]);

  const later: SharedLesson[] = [
    {
      id: "l1",
      title: "Streams",
      position: 0,
      terms: [{ id: "stream", term: "stream", definition: "A byte flow." }],
      blocks: [
        theory("A stream carries bytes."),
        quiz("What happens next?", [
          { text: "Wait" },
          { text: "Stop", feedback: "The producer is idle." },
        ]),
      ] as LessonBlocks,
    },
    {
      id: "l2",
      title: "Consumers",
      position: 1,
      terms: [],
      blocks: [
        theory("The consumer reads."),
        quiz("Where does the stream end?", [
          { text: "Consumer" },
          { text: "Disk", feedback: "Disk is storage." },
        ]),
      ] as LessonBlocks,
    },
  ];
  expect(coverageOf(later)[0]).toMatchObject({
    termId: "stream",
    tested: true,
    matchedBy: "quiz",
    sourceLessonId: "l2",
  });

  const exerciseLesson: SharedLesson = {
    id: "l1",
    title: "Timers",
    position: 0,
    terms: [{ id: "timer", term: "timer", definition: "A clock." }],
    blocks: [
      theory("A timer waits."),
      quiz("When does it run?", [
        { text: "Later" },
        { text: "Now", feedback: "The task is still running." },
      ]),
    ] as LessonBlocks,
  };
  expect(coverageOf([exerciseLesson], [explainExercise("Name the timer.", ["l1"])])).toEqual([
    {
      termId: "timer",
      lessonId: "l1",
      tested: true,
      matchedBy: "exercise",
      exerciseId: "ex-1",
    },
  ]);
});

test("lessonTermCoverage rejects a false substring and unused Terms stay countable", () => {
  const substring: SharedLesson = {
    id: "l1",
    title: "Streams",
    position: 0,
    terms: [{ id: "stream", term: "stream", definition: "A byte flow." }],
    blocks: [
      theory("A stream carries bytes."),
      quiz("What does upstream mean?", [
        { text: "Before" },
        { text: "After", feedback: "After is downstream." },
      ]),
    ] as LessonBlocks,
  };
  expect(coverageOf([substring])).toEqual([{ termId: "stream", lessonId: "l1", tested: false }]);

  const unused: SharedLesson = {
    id: "l1",
    title: "Timers",
    position: 0,
    terms: [{ id: "timer", term: "timer", definition: "A clock." }],
    blocks: [
      theory("A clock."),
      quiz("When does the timer run?", [
        { text: "Later" },
        { text: "Now", feedback: "The task is still running." },
      ]),
    ] as LessonBlocks,
  };
  expect(coverageOf([unused])[0]?.tested).toBe(true);
  const unusedCheck = checkTrack({
    topics: [topic.slug],
    edges: [],
    topicsContent: [
      {
        ...topic,
        lessons: [
          {
            id: unused.id,
            title: unused.title,
            blocks: unused.blocks,
            terms: unused.terms,
          },
        ],
      },
    ],
  });
  expect(unusedCheck.issues.filter((issue) => issue.code === "lesson_term_unused")).toHaveLength(1);
  expect(unusedCheck.issues.filter((issue) => issue.code === "lesson_term_never_tested")).toEqual(
    [],
  );
});

test("checkTrack and scoreTrack agree on alias, Exercise, later-Lesson and substring cases", () => {
  expectParity(
    [
      {
        id: "l1",
        title: "Timers",
        position: 0,
        terms: [{ id: "timer", term: "timer", aliases: ["clock"], definition: "A clock." }],
        blocks: [
          theory("A timer waits."),
          quiz("What does the clock measure?", [
            { text: "Delay" },
            { text: "Order", feedback: "Order is the queue." },
          ]),
        ] as LessonBlocks,
      },
    ],
    "timer",
    true,
  );

  expectParity(
    [
      {
        id: "l1",
        title: "Таймеры",
        position: 0,
        terms: [{ id: "timer", term: "Таймер", aliases: ["часы"], definition: "Часы." }],
        blocks: [
          theory("Таймер ждёт."),
          quiz("Когда сработают часы?", [
            { text: "Позже" },
            { text: "Сейчас", feedback: "Задача ещё выполняется." },
          ]),
        ] as LessonBlocks,
      },
    ],
    "timer",
    true,
  );

  const untested: SharedLesson = {
    id: "l1",
    title: "Timers",
    position: 0,
    terms: [{ id: "timer", term: "timer", definition: "A clock." }],
    blocks: [
      theory("A timer waits."),
      quiz("When does it run?", [
        { text: "Later" },
        { text: "Now", feedback: "The task is still running." },
      ]),
    ] as LessonBlocks,
  };
  expectParity([untested], "timer", false);
  expectParity([untested], "timer", true, [explainExercise("Name the timer.", ["l1"])]);
  const earlier = {
    id: "other",
    title: "Clocks",
    position: 0,
    terms: [],
    blocks: [theory("Measure a delay.")],
  };
  const lessons = [earlier, { ...untested, position: 1 }];
  const exercise = explainExercise("Name the timer.", ["other"]);
  expectParity(lessons, "timer", false, [exercise]);
  expectParity(lessons, "timer", false, [{ ...exercise, relatedLessons: ["l1"] }]);

  expectParity(
    [
      {
        id: "l1",
        title: "Streams",
        position: 0,
        terms: [{ id: "stream", term: "stream", definition: "A byte flow." }],
        blocks: [
          theory("A stream carries bytes."),
          quiz("What happens next?", [
            { text: "Wait" },
            { text: "Stop", feedback: "The producer is idle." },
          ]),
        ] as LessonBlocks,
      },
      {
        id: "l2",
        title: "Consumers",
        position: 1,
        terms: [],
        blocks: [
          theory("The consumer reads."),
          quiz("Where does the stream end?", [
            { text: "Consumer" },
            { text: "Disk", feedback: "Disk is storage." },
          ]),
        ] as LessonBlocks,
      },
    ],
    "stream",
    true,
  );

  expectParity(
    [
      {
        id: "l1",
        title: "Потоки",
        position: 0,
        terms: [{ id: "stream", term: "поток", definition: "Поток байтов." }],
        blocks: [
          theory("Поток несёт байты."),
          quiz("Что будет дальше?", [
            { text: "Ждать" },
            { text: "Стоп", feedback: "Производитель простаивает." },
          ]),
        ] as LessonBlocks,
      },
      {
        id: "l2",
        title: "Читатели",
        position: 1,
        terms: [],
        blocks: [
          theory("Читатель получает данные."),
          quiz("Где заканчивается поток?", [
            { text: "Читатель" },
            { text: "Диск", feedback: "Диск хранит данные." },
          ]),
        ] as LessonBlocks,
      },
    ],
    "stream",
    true,
  );

  expectParity(
    [
      {
        id: "l1",
        title: "Streams",
        position: 0,
        terms: [{ id: "stream", term: "stream", definition: "A byte flow." }],
        blocks: [
          theory("A stream carries bytes."),
          quiz("What does upstream mean?", [
            { text: "Before" },
            { text: "After", feedback: "After is downstream." },
          ]),
        ] as LessonBlocks,
      },
    ],
    "stream",
    false,
  );

  expectParity(
    [
      {
        id: "l1",
        title: "Потоки",
        position: 0,
        terms: [{ id: "stream", term: "поток", definition: "Поток байтов." }],
        blocks: [
          theory("Поток несёт байты."),
          quiz("Что значит подпоток?", [
            { text: "Часть" },
            { text: "Целое", feedback: "Целое шире части." },
          ]),
        ] as LessonBlocks,
      },
    ],
    "stream",
    false,
  );
});
