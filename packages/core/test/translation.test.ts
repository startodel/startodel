import { expect, test } from "vite-plus/test";
import {
  applyLessonTranslation,
  assertOriginalLanguage,
  assertTranslationLanguage,
  blockShownLanguage,
  contentLanguageFromTitle,
  lessonAlternateLanguages,
  lessonSearchLanguages,
  publicReadingLanguage,
  publicBlock,
  overlayPublicBlocks,
  resolveAvailableLanguages,
  resolveReadingLanguage,
  shownLanguage,
  translationReport,
  translationStatus,
  untranslatedBlockIds,
  untranslatedTermIds,
  applyTermTranslation,
  validateTermTranslation,
  validateBlockTranslation,
  validateLessonTranslation,
  visibleLanguages,
  type LessonBlocks,
} from "@startodel/core";

const code = {
  type: "code" as const,
  id: "sample",
  title: "Loop",
  language: "js",
  code: "for (;;) {}",
  explanation: "Runs until stopped.",
};
const quiz = {
  type: "quiz" as const,
  id: "check",
  title: "Check",
  questions: [
    {
      prompt: "Which stops?",
      options: ["break", "continue"],
      correctIndex: 0,
      explanation: "break leaves the loop.",
    },
  ],
};
const blocks = [code, quiz] satisfies LessonBlocks;

test("the Reading Language is the remembered choice, then the UI language, then the Primary Language", () => {
  const track = { language: "en", availableLanguages: ["en", "ru"], readingLanguage: null };
  expect(resolveReadingLanguage(track, "ru")).toBe("ru");
  expect(resolveReadingLanguage(track, "en")).toBe("en");
  expect(resolveReadingLanguage({ ...track, readingLanguage: "en" }, "ru")).toBe("en");
  expect(resolveReadingLanguage({ ...track, availableLanguages: ["en"] }, "ru")).toBe("en");
  expect(resolveReadingLanguage({ ...track, readingLanguage: "pt-br" }, "ru")).toBe("ru");
  expect(shownLanguage("en", "ru", "missing")).toBe("en");
  expect(shownLanguage("en", "ru", "stale")).toBe("ru");
  expect(shownLanguage("en", "ru", "up_to_date")).toBe("ru");
  expect(shownLanguage("en", "en", "original")).toBe("en");
  expect(blockShownLanguage("en", "ru", "up_to_date", false)).toBe("en");
  expect(blockShownLanguage("en", "ru", "up_to_date", true)).toBe("ru");
  expect(blockShownLanguage("en", "ru", "missing", false)).toBe("en");
});

test("the title rule matches ADR 0016 and staleness follows the recorded revision", () => {
  expect(contentLanguageFromTitle("SQL")).toBe("en");
  expect(contentLanguageFromTitle("SQL • Ї")).toBe("ru");
  expect(contentLanguageFromTitle("SQL • ҂")).toBe("en");
  expect(translationStatus("ru", undefined, null, 2)).toBe("original");
  expect(translationStatus("ru", "ru", 1, 4)).toBe("original");
  expect(translationStatus("ru", "en", null, 1)).toBe("missing");
  expect(translationStatus("ru", "en", 3, 3)).toBe("up_to_date");
  expect(translationStatus("ru", "en", 2, 3)).toBe("stale");
});

test("Available Languages keep the Primary Language and only ru or en beside it", () => {
  expect(resolveAvailableLanguages("pt-br", undefined, ["pt-br"])).toEqual(["pt-br"]);
  expect(resolveAvailableLanguages("en", ["en", "ru", "en"], ["en"])).toEqual(["en", "ru"]);
  expect(resolveAvailableLanguages("de", undefined, ["pt-br", "ru"])).toEqual(["ru", "de"]);
  expect(() => resolveAvailableLanguages("en", ["ru"], ["en"])).toThrow(/Primary Language/);
  expect(() => resolveAvailableLanguages("en", ["en", "de"], ["en"])).toThrow(/ru or en/);
  expect(() => assertTranslationLanguage("ru", "ru")).toThrow(/original language ru/);
  expect(() => assertTranslationLanguage("ru", "de")).toThrow(/ru or en/);
  expect(assertTranslationLanguage("ru", "en")).toBe("en");
  expect(() => assertOriginalLanguage("ru", "en")).toThrow(/original language ru/);
  expect(assertOriginalLanguage("ru", "ru")).toBeUndefined();
});

test("a Block translation keeps code, structure and Quiz order and falls back per Block", () => {
  const stored = validateLessonTranslation(blocks, [
    { ...code, title: "Цикл", explanation: "Крутится, пока не остановят." },
    {
      ...quiz,
      title: "Проверка",
      questions: [
        {
          prompt: "Что останавливает?",
          options: ["break", "continue"],
          correctIndex: 0,
          explanation: "break выходит из цикла.",
        },
      ],
    },
  ]);
  expect(stored.sample).toEqual({
    type: "code",
    title: "Цикл",
    explanation: "Крутится, пока не остановят.",
  });
  expect(stored.check?.questions?.[0]).toEqual({
    prompt: "Что останавливает?",
    options: ["break", "continue"],
    explanation: "break выходит из цикла.",
  });
  expect(stored.check).not.toHaveProperty("correctIndex");
  const [translatedCode, translatedQuiz] = applyLessonTranslation(blocks, {
    sample: stored.sample!,
  });
  expect(translatedCode).toMatchObject({
    title: "Цикл",
    language: "js",
    code: "for (;;) {}",
    explanation: "Крутится, пока не остановят.",
  });
  expect(translatedQuiz).toEqual(quiz);
  expect(
    applyLessonTranslation(blocks, { gone: { type: "code" }, sample: { type: "theory" } }),
  ).toEqual(blocks);
});

test("translated Quiz prose inherits the current original snippet in private and public reads", () => {
  const snippet = { language: "js", source: "console.log(42)" };
  const question = { ...quiz.questions[0]!, code: snippet };
  const original = { ...quiz, questions: [question] };
  const prompt = "Quel résultat ?";
  for (const fields of [{ prompt }, { ...question, prompt }]) {
    const stored = validateBlockTranslation(original, { questions: [fields] });
    expect(stored.questions?.[0]).not.toHaveProperty("code");
    const overlay = { check: stored };
    const updated = {
      ...original,
      questions: [{ ...question, code: { ...snippet, source: "console.log(43)" } }],
    };
    for (const result of [
      applyLessonTranslation([updated], overlay),
      overlayPublicBlocks([publicBlock(updated)], overlay),
    ])
      expect(result[0]).toMatchObject({
        questions: [{ prompt, code: { language: "js", source: "console.log(43)" } }],
      });
  }
  expect(() =>
    validateBlockTranslation(original, {
      questions: [{ prompt, code: { ...snippet, source: "changed" } }],
    }),
  ).toThrow(/cannot change code/i);
});

test("Exercise Translations inherit the original kind even when it changes", () => {
  const block = {
    type: "exercise" as const,
    id: "output",
    prompt: "Predict the output.",
    solution: "42",
  };
  const predict = { ...block, kind: "predict" as const };
  const input = { prompt: "What prints first?" };
  const overlay = validateBlockTranslation(predict, { ...input, kind: "predict" });
  expect(overlay).toEqual({ type: "exercise", ...input });
  expect(validateBlockTranslation(block, { ...input, kind: "write" })).toEqual(overlay);
  expect(() => validateBlockTranslation(predict, { ...input, kind: "write" })).toThrow(
    /cannot change kind/,
  );
  const updated = { ...block, kind: "explain" as const };
  expect(applyLessonTranslation([updated], { output: overlay })[0]).toMatchObject({
    ...input,
    kind: "explain",
  });
  expect(overlayPublicBlocks([publicBlock(updated)], { output: overlay })[0]).toMatchObject({
    ...input,
    kind: "explain",
  });
});

test("a Quiz translation with a different option count or an unknown Block id is rejected", () => {
  expect(() =>
    validateBlockTranslation(quiz, {
      ...quiz,
      questions: [{ ...quiz.questions[0], options: ["break"] }],
    }),
  ).toThrow(/must keep 2 options in question 1/);
  expect(() =>
    validateBlockTranslation(quiz, {
      ...quiz,
      questions: [quiz.questions[0], { prompt: "Extra", options: ["a", "b"], correctIndex: 0 }],
    }),
  ).toThrow(/must keep 1 question/);
  expect(() => validateLessonTranslation(blocks, [{ ...code, id: "missing" }])).toThrow(
    /Block id "missing" is not in the original Lesson/,
  );
  expect(() => validateBlockTranslation(code, { ...code, id: "other" })).toThrow(
    'Block id "other" does not match blockId "sample". Block ids are immutable on update.',
  );
  expect(() => validateBlockTranslation(code, { ...code, code: "while (true) {}" })).toThrow(
    /cannot change code/,
  );
  expect(() =>
    validateBlockTranslation(quiz, {
      ...quiz,
      questions: [{ ...quiz.questions[0], correctIndex: 1 }],
    }),
  ).toThrow(/cannot change correctIndex/);
});

test("prose comparisons and diagram labels translate, while code and the diagram type stay", () => {
  const prose = {
    type: "comparison" as const,
    id: "prose",
    before: "Poll",
    after: "Subscribe",
    language: "text",
    labels: "before-after" as const,
  };
  const snippet = { ...prose, id: "snippet", language: "js" };
  const diagram = {
    type: "diagram" as const,
    id: "flow",
    title: "Delivery",
    caption: "The queue delivers a job.",
    source: "flowchart LR\nQueue --> Worker",
  };
  expect(
    validateBlockTranslation(prose, { ...prose, before: "Опрос", after: "Подписка" }),
  ).toMatchObject({ before: "Опрос", after: "Подписка" });
  expect(() => validateBlockTranslation(snippet, { ...snippet, before: "while (true)" })).toThrow(
    /cannot change before/,
  );
  expect(
    validateBlockTranslation(diagram, {
      ...diagram,
      title: "Доставка",
      source: "flowchart LR\nОчередь --> Воркер",
    }),
  ).toMatchObject({ title: "Доставка", source: "flowchart LR\nОчередь --> Воркер" });
  expect(() =>
    validateBlockTranslation(diagram, { ...diagram, source: "sequenceDiagram\nA->>B: hi" }),
  ).toThrow(/diagram type/);
  const exercise = {
    type: "exercise" as const,
    id: "try",
    prompt: "Write a loop",
    solution: "for (;;) {}",
    starterCode: "function go() {}",
    language: "js",
  };
  expect(() => validateBlockTranslation(exercise, { ...exercise, starterCode: "" })).toThrow(
    /cannot change starterCode/,
  );
  const link = {
    type: "link" as const,
    id: "doc",
    url: "https://example.com/loops",
    title: "Loops",
  };
  expect(validateBlockTranslation(link, { ...link, title: "Циклы", note: "Справочник." })).toEqual({
    type: "link",
    title: "Циклы",
    note: "Справочник.",
  });
  expect(() =>
    validateBlockTranslation(link, { ...link, url: "https://example.com/other" }),
  ).toThrow(/cannot change url/);
});

test("a language is visible once the Track text and every Topic title are translated", () => {
  const topics = [
    { language: "ru", translations: [] },
    { language: "en", translations: [] },
  ];
  expect(
    visibleLanguages({
      primaryLanguage: "ru",
      availableLanguages: ["ru", "en", "ru"],
      trackTranslations: [],
      topics,
    }),
  ).toEqual(["ru"]);
  expect(
    visibleLanguages({
      primaryLanguage: "ru",
      availableLanguages: ["ru", "en"],
      trackTranslations: [{ language: "en", title: "Loops", description: null }],
      topics: [
        { language: "ru", translations: [{ language: "en", title: "Loops" }] },
        { language: "en", translations: [] },
      ],
    }),
  ).toEqual(["ru"]);
  expect(
    visibleLanguages({
      primaryLanguage: "ru",
      availableLanguages: ["ru", "en"],
      trackTranslations: [{ language: "en", title: "Loops", description: "How a loop stops." }],
      topics: [
        { language: "ru", translations: [{ language: "en", title: null }] },
        { language: "en", translations: [] },
      ],
    }),
  ).toEqual(["ru"]);
  expect(
    visibleLanguages({
      primaryLanguage: "ru",
      availableLanguages: ["en", "ru"],
      trackTranslations: [{ language: "en", title: "Loops", description: "How a loop stops." }],
      topics: [
        { language: "ru", translations: [{ language: "en", title: "Loops" }] },
        { language: "en", translations: [] },
      ],
    }),
  ).toEqual(["en", "ru"]);
});

test.each(["en", "ru", "pt-br"])(
  "public reads default to the %s original unless a language is requested",
  (primary) => {
    expect(publicReadingLanguage(undefined, primary)).toBe(primary);
    expect(publicReadingLanguage("en", primary)).toBe("en");
    expect(publicReadingLanguage("ru", primary)).toBe("ru");
  },
);

test("a Lesson is indexed in its original language and in Visible Languages that have a Translation", () => {
  expect(lessonAlternateLanguages("en", [], ["en", "ru"])).toEqual(["en"]);
  expect(lessonSearchLanguages("en", [], ["en", "ru"])).toEqual(["en"]);
  expect(lessonAlternateLanguages("en", ["ru"], ["en", "ru"])).toEqual(["en", "ru"]);
  expect(lessonSearchLanguages("en", ["ru"], ["en", "ru"])).toEqual(["en", "ru"]);
  expect(lessonAlternateLanguages("en", [], ["ru"])).toEqual([]);
  expect(lessonSearchLanguages("en", [], ["ru"])).toEqual(["en"]);
  expect(lessonSearchLanguages("ru", [], ["ru"])).toEqual(["ru"]);
});

test("a missing Translation lists every Block, and a partial one lists the rest", () => {
  expect(untranslatedBlockIds(blocks, undefined, "original")).toEqual([]);
  expect(untranslatedBlockIds(blocks, undefined, "missing")).toEqual(["sample", "check"]);
  expect(
    untranslatedBlockIds(
      blocks,
      { sample: { type: "code", explanation: "Keeps running." }, gone: { type: "code" } },
      "up_to_date",
    ),
  ).toEqual(["check"]);
  expect(
    untranslatedBlockIds(blocks, { sample: { type: "theory", markdown: "Wrong type." } }, "stale"),
  ).toEqual(["sample", "check"]);
  expect(untranslatedBlockIds([{ type: "theory" }, ...blocks], undefined, "missing")).toEqual([
    "sample",
    "check",
  ]);
});

test("translation status follows Available Languages and can be limited to one", () => {
  const topic = {
    id: "topic-1",
    slug: "loops",
    language: "ru",
    revision: 2,
    translations: [{ language: "en", sourceRevision: 1, title: "Loops" }],
    lessons: [
      {
        id: "lesson-1",
        language: "ru",
        revision: 1,
        blocks,
        translations: [] as { language: string; sourceRevision: number; blocks: never }[],
      },
    ],
  };
  const input = {
    primaryLanguage: "ru",
    availableLanguages: ["ru", "en"],
    revision: 1,
    trackTranslations: [
      { language: "en", sourceRevision: 1, title: "Loops", description: "How a loop stops." },
    ],
    topics: [topic],
  };
  expect(translationReport(input)).toMatchObject({
    visibleLanguages: ["ru", "en"],
    availableLanguages: ["ru", "en"],
    track: {
      languages: [
        { language: "ru", status: "original" },
        { language: "en", status: "up_to_date" },
      ],
    },
    topics: [
      {
        id: "topic-1",
        languages: [
          { language: "ru", status: "original" },
          { language: "en", status: "stale" },
        ],
      },
    ],
    lessons: [
      {
        id: "lesson-1",
        topicId: "topic-1",
        languages: [
          { language: "ru", status: "original", untranslatedBlockIds: [] },
          { language: "en", status: "missing", untranslatedBlockIds: ["sample", "check"] },
        ],
      },
    ],
  });
  expect(translationReport(input)).not.toHaveProperty("language");
  expect(translationReport({ ...input, requestedLanguage: "en" }).topics[0]?.languages).toEqual([
    { language: "en", status: "stale" },
  ]);
  expect(translationReport({ ...input, requestedLanguage: "en" }).visibleLanguages).toEqual([
    "ru",
    "en",
  ]);
  expect(() => translationReport({ ...input, requestedLanguage: "de" })).toThrow(
    /Available Language/,
  );
});

test("stale Quiz text falls back per question when its options change, or for all questions when their count changes", () => {
  const original = { ...quiz, questions: [...quiz.questions, ...quiz.questions] };
  const question = { prompt: "Translated", options: ["a", "b"], explanation: "Translated hint" };
  const changed = { ...question, options: ["a", "b", "c"] };
  for (const questions of [[changed, question], [question]]) {
    const translation = { check: { type: "quiz" as const, questions } };
    const expected =
      questions.length === 2
        ? [quiz.questions[0]!, { ...question, correctIndex: 0 }]
        : original.questions;
    expect(applyLessonTranslation([original], translation)[0]).toMatchObject({
      questions: expected,
    });
    expect(overlayPublicBlocks([publicBlock(original)], translation)[0]).toMatchObject({
      questions: expected.map(({ prompt, options }) => ({ prompt, options })),
    });
  }
});

test("Term Translations follow stable ids through reordering, additions and removals", () => {
  const a = { id: "constructor", term: "Queue", aliases: ["queues"], definition: "Pending items." };
  const b = { id: "next", term: "Task", definition: "Work to do." };
  const russian = { id: a.id, term: "Очередь", definition: "Ожидающие элементы." };
  const overlay = validateTermTranslation([a, b], [russian]);
  expect(applyTermTranslation([b, a], overlay)).toEqual([b, russian]);
  expect(applyTermTranslation([b], overlay)).toEqual([b]);
  expect(untranslatedTermIds([a, b], overlay, "stale")).toEqual([b.id]);
  expect(untranslatedTermIds([a, b], undefined, "original")).toEqual([]);
  expect(() => validateTermTranslation([a], [b])).toThrow(/not in the original/);
  expect(() => validateTermTranslation([a], [{ ...russian, id: undefined }])).toThrow();
});
