import { expect, test } from "vite-plus/test";
import {
  applyLessonTranslation,
  assertOriginalLanguage,
  assertTranslationLanguage,
  contentLanguageFromTitle,
  resolveAvailableLanguages,
  translationStatus,
  validateBlockTranslation,
  validateLessonTranslation,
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
