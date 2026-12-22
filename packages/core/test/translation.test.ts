import { expect, test } from "vite-plus/test";
import {
  applyLessonTranslation,
  quizQuestionHash,
  assertOriginalLanguage,
  assertTranslationLanguage,
  blockShownLanguage,
  contentLanguageFromTitle,
  lessonAlternateLanguages,
  lessonSearchLanguages,
  publicReadingLanguage,
  publicLessonBlock,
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
      options: [{ text: "break" }, { text: "continue" }],
      correctIndex: 0,
      explanation: "break leaves the loop.",
    },
  ],
};
const blocks = [code, quiz] satisfies LessonBlocks;

test("reordering 4 and 5 keeps the displayed answer to 2 + 2 aligned with its index", () => {
  const question = {
    prompt: "What is 2 + 2?",
    options: [{ text: "4" }, { text: "5" }],
    correctIndex: 0,
  };
  const original = { ...quiz, questions: [question] };
  const overlay = validateBlockTranslation(original, {
    questions: [{ prompt: "Сколько будет 2 + 2?", options: [{ text: "4" }, { text: "5" }] }],
  });
  const reordered = { ...question, options: [{ text: "5" }, { text: "4" }], correctIndex: 1 };
  const [presented] = applyLessonTranslation([{ ...original, questions: [reordered] }], {
    check: overlay,
  });
  expect(presented).toMatchObject({ questions: [reordered] });
});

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
          options: [{ text: "break" }, { text: "continue" }],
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
    sourceHash: quizQuestionHash(quiz.questions[0]!),
    prompt: "Что останавливает?",
    options: [{ text: "break" }, { text: "continue" }],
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
      overlayPublicBlocks([publicLessonBlock(updated)], overlay),
    ])
      expect(result[0]).toMatchObject({
        questions: [
          { prompt: question.prompt, code: { language: "js", source: "console.log(43)" } },
        ],
      });
  }
  expect(() =>
    validateBlockTranslation(original, {
      questions: [{ prompt, code: { ...snippet, source: "changed" } }],
    }),
  ).toThrow(/cannot change code/i);
});

test.each([
  { count: 1, options: [{ text: "break" }] },
  { count: 3, options: [{ text: "break" }, { text: "continue" }, { text: "return" }] },
])("a Quiz Translation must keep the two original options (received $count)", ({ options }) => {
  expect(() => validateBlockTranslation(quiz, { questions: [{ options }] })).toThrow(
    expect.objectContaining({
      name: "RangeError",
      message: "Quiz translation must keep 2 options in question 1",
    }),
  );
});

test("a Quiz Translation with the original option count reports missing feedback at its option", () => {
  const question = {
    ...quiz.questions[0]!,
    options: [
      { text: "break" },
      { text: "continue", feedback: "The loop starts its next iteration." },
    ],
  };
  expect(() =>
    validateBlockTranslation(
      { ...quiz, questions: [question] },
      {
        questions: [{ options: [{ text: "break" }, { text: "continue" }] }],
      },
    ),
  ).toThrow(
    expect.objectContaining({
      name: "RangeError",
      message:
        "Translate questions[0].options[1].feedback wherever the original supplies feedback.",
    }),
  );
});

test("Translations reject question count, Block id, code and correct answer changes", () => {
  expect(() =>
    validateBlockTranslation(quiz, {
      ...quiz,
      questions: [
        quiz.questions[0],
        { prompt: "Extra", options: [{ text: "a" }, { text: "b" }], correctIndex: 0 },
      ],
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

test("both readers translate parallel headings and prose but never translate recognized source code", () => {
  const pair = {
    type: "comparison" as const,
    id: "pair",
    language: "Ancient Greek",
    before: "A",
    after: "B",
    beforeTitle: "Agenda",
    afterTitle: "Minutes",
  };
  const headings = { beforeTitle: "Повестка", afterTitle: "Протокол" };
  const text = { ...headings, before: "Предложение", after: "Решение" };
  for (const [original, fields] of [
    [pair, text],
    [{ ...pair, language: " TSX " }, headings],
  ] as const) {
    const overlay = { pair: validateBlockTranslation(original, fields) };
    const expected = [{ ...original, ...fields }];
    expect(applyLessonTranslation([original], overlay)).toEqual(expected);
    expect(overlayPublicBlocks([publicLessonBlock(original)], overlay)).toEqual(expected);
  }
  expect(() => validateBlockTranslation(pair, { labels: "before-after" })).toThrow(
    /cannot change labels/,
  );
  expect(() => validateBlockTranslation({ ...pair, language: " TSX " }, text)).toThrow(
    /cannot change before/,
  );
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
  const question = {
    prompt: "Translated",
    options: [{ text: "a" }, { text: "b" }],
    explanation: "Translated hint",
  };
  const changed = { ...question, options: [{ text: "a" }, { text: "b" }, { text: "c" }] };
  for (const questions of [[changed, question], [question]]) {
    const translation = { check: { type: "quiz" as const, questions } };
    const expected =
      questions.length === 2
        ? [quiz.questions[0]!, { ...question, correctIndex: 0 }]
        : original.questions;
    expect(applyLessonTranslation([original], translation, true)[0]).toMatchObject({
      questions: expected,
    });
    expect(overlayPublicBlocks([publicLessonBlock(original)], translation, true)[0]).toMatchObject({
      questions: expected.map(({ prompt, options }) => ({
        prompt,
        options: options.map((o) => o.text),
      })),
    });
  }
});

const first = {
  prompt: "Choose two.",
  options: [{ text: "One" }, { text: "Two" }, { text: "Three" }],
  correctIndex: 1,
  explanation: "Two is second.",
};
const second = { ...first, prompt: "Choose one.", correctIndex: 0 };
const firstText = {
  prompt: "Выберите два.",
  options: [{ text: "Один" }, { text: "Два" }, { text: "Три" }],
  explanation: "Два на втором месте.",
};
const secondText = { ...firstText, prompt: "Выберите один." };
const pair = { ...quiz, questions: [first, second] };
const pairOverlay = validateBlockTranslation(pair, { questions: [firstText, secondText] });

test.each([
  { ...first, options: [{ text: "Two" }, { text: "One" }, { text: "Three" }], correctIndex: 0 },
  { ...first, prompt: "Choose the middle number." },
  { ...first, options: [{ text: "One" }, { text: "Two" }, { text: "Four" }] },
  { ...first, correctIndex: 2 },
  { ...first, options: [{ text: "One" }, { text: "Two" }] },
  { ...first, options: [{ text: "One" }, { text: "Two" }, { text: "Three" }, { text: "Four" }] },
])("editing a graded field falls back for that question alone: %j", (edited) => {
  const block = { ...pair, questions: [edited, second] };
  const expected = [edited, { ...second, ...secondText }];
  expect(applyLessonTranslation([block], { check: pairOverlay })[0]).toEqual({
    ...pair,
    questions: expected,
  });
  const preview = {
    ...block,
    questions: block.questions.map((q) => ({
      ...q,
      options: q.options.map((o) => o.text),
      sourceHash: quizQuestionHash(q),
    })),
  };
  expect(
    overlayPublicBlocks([preview], { check: pairOverlay }, false, {
      original: "en",
      reading: "ru",
    }),
  ).toEqual([
    {
      ...block,
      questions: [
        { prompt: edited.prompt, options: edited.options.map((o) => o.text), lang: "en" },
        { prompt: secondText.prompt, options: secondText.options.map((o) => o.text), lang: "ru" },
      ],
    },
  ]);
});

test("reordering questions invalidates moved positions until the Quiz Translation is rewritten", () => {
  const moved = { ...pair, questions: [second, first] };
  expect(applyLessonTranslation([moved], { check: pairOverlay })).toEqual([moved]);
  const refreshed = validateBlockTranslation(moved, { questions: [secondText, firstText] });
  expect(applyLessonTranslation([moved], { check: refreshed })[0]).toMatchObject({
    questions: [secondText, firstText],
  });
});

test("appending or removing a question keeps signed translations at matching positions", () => {
  for (const questions of [[first], [first, second, { ...first, prompt: "Choose again." }]]) {
    const block = { ...pair, questions };
    const texts = [
      { ...first, ...firstText },
      { ...second, ...secondText },
    ];
    expect(applyLessonTranslation([block], { check: pairOverlay })[0]).toEqual({
      ...block,
      questions: questions.map((q, i) => texts[i] ?? q),
    });
  }
});

test("unsigned Quiz text requires the current Lesson revision, including in the public preview", () => {
  const overlay = { check: { type: "quiz" as const, questions: [firstText, secondText] } };
  for (const current of [true, false]) {
    const expected = current
      ? [
          { ...first, ...firstText },
          { ...second, ...secondText },
        ]
      : pair.questions;
    expect(applyLessonTranslation([pair], overlay, current)[0]).toEqual({
      ...pair,
      questions: expected,
    });
    expect(overlayPublicBlocks([publicLessonBlock(pair)], overlay, current)).toEqual([
      publicLessonBlock({ ...pair, questions: expected }),
    ]);
  }
});

test("variant Translations inherit effective original code and follow each variant's source wording", () => {
  const code = { language: "js", source: "1 + 1" };
  const ownCode = { ...code, source: "2 * 1" };
  const variants = [{ prompt: "Count shoes." }, { code: ownCode }, { prompt: "Count wheels." }];
  const question = { ...first, code, variants };
  const original = { ...quiz, questions: [question] };
  const translated = {
    ...firstText,
    variants: [
      { prompt: "Посчитайте туфли.", code },
      { prompt: "Вычислите.", code: ownCode },
      { prompt: "Посчитайте колёса." },
    ],
  };
  const stored = validateBlockTranslation(original, { questions: [translated] });
  expect(stored.questions![0]!.variants![1]).not.toHaveProperty("code");
  const overlay = { check: stored };
  expect(applyLessonTranslation([original], overlay)[0]).toMatchObject({
    questions: [
      {
        ...firstText,
        code,
        variants: [
          { prompt: translated.variants[0]!.prompt },
          { prompt: translated.variants[1]!.prompt, code: ownCode },
          { prompt: translated.variants[2]!.prompt },
        ],
      },
    ],
  });
  const reordered = [variants[1]!, variants[0]!, variants[2]!];
  expect(
    applyLessonTranslation(
      [{ ...original, questions: [{ ...question, variants: reordered }] }],
      overlay,
    )[0],
  ).toMatchObject({
    questions: [
      {
        ...firstText,
        variants: [
          { prompt: first.prompt, code: ownCode },
          variants[0],
          { prompt: translated.variants[2]!.prompt },
        ],
      },
    ],
  });
  for (const changed of [
    { ...code, source: "2 + 2" },
    { ...code, language: "text" },
  ]) {
    expect(() =>
      validateBlockTranslation(original, {
        questions: [{ ...translated, variants: [{ code: changed }] }],
      }),
    ).toThrow(/cannot change code/);
  }
  expect(() =>
    validateBlockTranslation(
      { ...original, questions: [{ ...first, variants }] },
      {
        questions: [{ ...translated, variants: [{ code }] }],
      },
    ),
  ).toThrow(/cannot change code/);
  const legacy = {
    ...translated,
    variants: [{ prompt: "Посчитайте туфли.", code: ownCode }, { code }],
  };
  expect(
    applyLessonTranslation([original], { check: { type: "quiz", questions: [legacy] } }, true)[0],
  ).toMatchObject({
    questions: [
      { code, variants: [{ prompt: "Посчитайте туфли." }, { code: ownCode }, variants[2]] },
    ],
  });
  const result = applyLessonTranslation(
    [original],
    { check: { type: "quiz", questions: [legacy] } },
    true,
  )[0];
  if (result?.type === "quiz") expect(result.questions[0]!.variants![0]).not.toHaveProperty("code");
});

test("an original variant that now reads like the translated prompt leaves other translations visible", () => {
  const withVariant = { ...first, variants: [{ prompt: "Count the pair." }] };
  const block = { ...pair, questions: [withVariant, second] };
  const translated = { ...firstText, variants: [{ prompt: "Посчитайте пару." }] };
  const stored = validateBlockTranslation(block, { questions: [translated, secondText] });
  const changed = { ...withVariant, variants: [{ prompt: firstText.prompt }] };
  expect(
    applyLessonTranslation([{ ...block, questions: [changed, second] }], { check: stored })[0],
  ).toMatchObject({
    questions: [{ ...firstText, variants: changed.variants }, secondText],
  });
});

test("a Translation cannot supply its own question or variant signature", () => {
  const original = { ...quiz, questions: [{ ...first, variants: [{ prompt: "Count shoes." }] }] };
  for (const fields of [
    { sourceHash: "forged" },
    { variants: [{ prompt: "Сколько туфель?", sourceHash: "forged" }] },
  ])
    expect(() =>
      validateBlockTranslation(original, { questions: [{ ...firstText, ...fields }] }),
    ).toThrow();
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

test("editing only option feedback preserves the Question Hash and stales its Translation", () => {
  const question = {
    ...first,
    options: [{ text: "One", feedback: "Count the pair." }, { text: "Two" }],
    correctIndex: 1,
  };
  const block = { ...pair, questions: [question] };
  const options = [{ text: "Один", feedback: "Сосчитайте оба предмета." }, { text: "Два" }];
  const overlay = validateBlockTranslation(block, {
    questions: [{ prompt: "Сколько?", options: [options[0], "Два"] }],
  });
  expect(overlay.questions?.[0]?.options).toEqual(options);
  expect(applyLessonTranslation([block], { check: overlay })[0]).toMatchObject({
    questions: [{ options }],
  });
  expect(() =>
    validateBlockTranslation(
      block,
      {
        questions: [
          { prompt: "Сколько?", options: [{ text: "Один", feedback: "Bad\nmarkup" }, options[1]] },
        ],
      },
      "lesson",
    ),
  ).toThrow(/questions\[0\]\.options\[0\]\.feedback/);
  const updated = {
    ...question,
    options: [{ text: "One", feedback: "Remember the partner." }, { text: "Two" }],
  };
  expect(quizQuestionHash(updated)).toBe(quizQuestionHash(question));
  const fallbacks: { blockId: string; questionIndex: number }[] = [];
  expect(
    applyLessonTranslation(
      [{ ...block, questions: [updated] }],
      { check: overlay },
      false,
      fallbacks,
    )[0],
  ).toMatchObject({ questions: [updated] });
  expect(fallbacks).toEqual([{ blockId: block.id, questionIndex: 0 }]);
});

test("coverage follows the reader for grouped Code Notes, Quiz fallbacks and shared snippets", () => {
  const group = {
    type: "code" as const,
    id: "program",
    language: "js",
    entry: "main.js",
    files: [
      { path: "main.js", code: "import './lib.js'" },
      { path: "lib.js", code: "console.log(1)", notes: [{ line: 1, text: "One" }] },
    ],
  };
  const shared = {
    type: "comparison" as const,
    id: "diff",
    language: "js",
    before: "a()",
    after: "b()",
  };
  const question = {
    ...quiz.questions[0]!,
    variants: [
      { prompt: "Which ends the loop?" },
      { code: { language: "js", source: "for (;;) {}" } },
    ],
    options: [{ text: "break" }, { text: "continue", feedback: "Try again." }],
  };
  const check = { ...quiz, questions: [question] };
  const originals = [group, shared, check];
  const localized = {
    ...question,
    prompt: "Что остановит цикл?",
    variants: [{ prompt: "Как выйти из цикла?" }],
    options: [{ text: "break" }, { text: "continue", feedback: "Ещё раз." }],
    explanation: "Оператор break.",
  };
  const overlay = validateLessonTranslation(originals, [
    { ...group, files: [group.files[0], { path: "lib.js", notes: [{ line: 1, text: "Один" }] }] },
    { ...check, title: "Проверка", questions: [localized] },
  ]);
  const status = (blocks: LessonBlocks, translation = overlay) =>
    translationReport({
      primaryLanguage: "en",
      availableLanguages: ["en", "ru"],
      requestedLanguage: "ru",
      revision: 1,
      trackTranslations: [],
      topics: [
        {
          id: "t",
          slug: "topic",
          language: "en",
          revision: 1,
          translations: [],
          lessons: [
            {
              id: "l",
              language: "en",
              revision: 2,
              blocks,
              translations: [{ language: "ru", sourceRevision: 2, blocks: translation }],
            },
          ],
        },
      ],
    }).lessons[0]!.languages[0]!;
  expect(status(originals)).toEqual({
    language: "ru",
    status: "up_to_date",
    untranslatedBlockIds: [],
  });
  const partial = validateLessonTranslation(originals, [
    {
      ...check,
      title: "Проверка",
      questions: [{ ...localized, variants: undefined, explanation: undefined }],
    },
  ]);
  expect(status(originals, partial).missingFields).toEqual([
    { blockId: "program", patchPath: "files[1].notes[0].text" },
    { blockId: "check", patchPath: "questions[0].variants[0].prompt" },
    { blockId: "check", patchPath: "questions[0].explanation" },
  ]);
  const edited = structuredClone(group);
  edited.files[0]!.code = "import './lib.js';";
  const updated = { ...check, questions: [{ ...question, prompt: "Which exits?" }] };
  const changed = status([edited, updated]);
  expect(changed.untranslatedBlockIds).toEqual(["program"]);
  expect(changed.missingFields).toContainEqual({
    blockId: "check",
    patchPath: "questions[0].options[1].feedback",
  });
  expect(changed.missingFields).toContainEqual({
    blockId: "program",
    patchPath: "files[1].notes[0].text",
  });
});
