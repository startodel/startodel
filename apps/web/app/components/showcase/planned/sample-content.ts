/**
 * Sample content for the planned-component specimens, in Russian and English.
 * Nothing here is read from or written to the database.
 */
import type { TestCase } from "../../../ui-types/test-run";

const ru = {
  practice: {
    runtime: "JavaScript · Web Worker",
    sqlRuntime: "SQL · SQLite",
    actions: {
      run: "Запустить тесты",
      again: "Запустить снова",
      reset: "Сбросить к заготовке",
      save: "Сохранить попытку",
    },
    states: {
      label: "Состояние прогона",
      idle: "Нет прогона",
      running: "Идёт",
      passed: "Пройден",
      failed: "Не пройден",
      error: "Ошибка",
    },
    starter: `// Верните элементы без повторов по ключу. Из одинаковых остаётся первый.
export function uniqueBy(items, key) {
  return items;
}
`,
    attempt: `export function uniqueBy(items, key) {
  const seen = new Set();
  return items.filter((item) => !seen.has(item[key]) && seen.add(item[key]));
}
`,
    tests: [
      {
        id: "empty",
        name: "возвращает пустой массив для пустого входа",
        result: "passed",
        durationMs: 2,
      },
      {
        id: "first",
        name: "оставляет первый элемент из одинаковых по ключу",
        result: "failed",
        durationMs: 4,
        expected: `[
  { id: 1, name: "Ada" },
  { id: 2, name: "Lin" },
]`,
        received: `[
  { id: 1, name: "Ada" },
  { id: 2, name: "Lin" },
  { id: 1, name: "Ada L." },
]`,
      },
      { id: "order", name: "сохраняет исходный порядок", result: "passed", durationMs: 1 },
      { id: "pure", name: "не меняет исходный массив", result: "passed", durationMs: 1 },
      {
        id: "fn",
        name: "принимает функцию вместо имени поля",
        result: "failed",
        durationMs: 3,
        message: "AssertionError: expected [ …(4) ] to deeply equal [ …(2) ]",
        expected: `["ada@example.com", "lin@example.com"]`,
        received: `["ada@example.com", "ADA@example.com", "lin@example.com", "Lin@example.com"]`,
      },
    ] satisfies TestCase[],
    syntaxError: `SyntaxError: Unexpected token '}'
    at solution.js:4:1`,
    sqlTests: [
      { id: "owner", name: "возвращает уроки только одного владельца" },
      { id: "order", name: "сортирует уроки по позиции в теме" },
    ],
    timeout: "Запрос остановлен: он выполнялся дольше 5 секунд.",
  },
  media: {
    formats: "MP4, PNG, PDF, ZIP",
    videoFormats: "MP4, WebM",
    quotaFull: "Хранилище заполнено. Удалите ненужные файлы, чтобы загрузить новые.",
    kinds: { video: "Видео", files: "Файлы" },
    failed: "Соединение прервалось на 41%.",
    files: {
      uploading: "event-loop-phases.mp4",
      processing: "explain-analyze-walkthrough.mp4",
      image: "nested-loop-plan.png",
      document: "index-types-cheatsheet.pdf",
      failed: "exercise-fixtures.zip",
      overQuota: "conference-talk-full-recording.mp4",
    },
    video: {
      ready: "Читаем план запроса с EXPLAIN ANALYZE",
      processing: "Шесть фаз цикла событий Node.js",
      expired: "Покрывающие индексы на живой таблице",
      locked: "Разбор задачи про дедлок",
    },
  },
  versions: {
    list: [
      {
        number: 3,
        publishedAt: "2026-11-26T10:00:00Z",
        note: "Добавил тему про покрывающие индексы и переписал урок про EXPLAIN: теперь в нём планы из PostgreSQL 17.",
        changes: { lessonsAdded: 2, blocksChanged: 5 },
      },
      {
        number: 2,
        publishedAt: "2026-11-02T10:00:00Z",
        note: "Исправил примеры в теме про соединения и убрал устаревший урок про hash-индексы.",
        changes: { lessonsRemoved: 1, blocksChanged: 12 },
      },
      { number: 1, publishedAt: "2026-10-14T10:00:00Z", note: "Первая версия трека." },
    ],
    published: "Добавил задачу на чтение плана с Bitmap Heap Scan.",
    fileName: "postgres-query-planning.startodel.json",
    folderName: "postgres-query-planning.startodel.zip",
    title: "Планирование запросов в PostgreSQL",
    brokenName: "rust-ownership.startodel.zip",
    errors: [
      {
        path: "topics[3].lessons[0].blocks[2].type",
        message: "Неизвестный тип блока: diagram. Формат 1.0 такого не знает.",
      },
      {
        path: "topics[1].prerequisites[0]",
        message: "Тема ссылается на тему borrowing, которой нет в файле.",
      },
      {
        path: "topics[4].lessons[2].blocks[5].options",
        message: "В вопросе теста нет ни одного верного варианта.",
      },
    ],
  },
};

const en: typeof ru = {
  practice: {
    runtime: "JavaScript · Web Worker",
    sqlRuntime: "SQL · SQLite",
    actions: {
      run: "Run tests",
      again: "Run again",
      reset: "Reset to starter",
      save: "Save attempt",
    },
    states: {
      label: "State of the run",
      idle: "Idle",
      running: "Running",
      passed: "Passed",
      failed: "Failed",
      error: "Error",
    },
    starter: `// Return the items without repeats by key. The first of each stays.
export function uniqueBy(items, key) {
  return items;
}
`,
    attempt: `export function uniqueBy(items, key) {
  const seen = new Set();
  return items.filter((item) => !seen.has(item[key]) && seen.add(item[key]));
}
`,
    tests: [
      {
        id: "empty",
        name: "returns an empty array for an empty input",
        result: "passed",
        durationMs: 2,
      },
      {
        id: "first",
        name: "keeps the first of the items that share a key",
        result: "failed",
        durationMs: 4,
        expected: `[
  { id: 1, name: "Ada" },
  { id: 2, name: "Lin" },
]`,
        received: `[
  { id: 1, name: "Ada" },
  { id: 2, name: "Lin" },
  { id: 1, name: "Ada L." },
]`,
      },
      { id: "order", name: "keeps the original order", result: "passed", durationMs: 1 },
      { id: "pure", name: "does not change the input array", result: "passed", durationMs: 1 },
      {
        id: "fn",
        name: "takes a function in place of a field name",
        result: "failed",
        durationMs: 3,
        message: "AssertionError: expected [ …(4) ] to deeply equal [ …(2) ]",
        expected: `["ada@example.com", "lin@example.com"]`,
        received: `["ada@example.com", "ADA@example.com", "lin@example.com", "Lin@example.com"]`,
      },
    ] satisfies TestCase[],
    syntaxError: `SyntaxError: Unexpected token '}'
    at solution.js:4:1`,
    sqlTests: [
      { id: "owner", name: "returns the Lessons of one Owner only" },
      { id: "order", name: "sorts the Lessons by their position in the Topic" },
    ],
    timeout: "The query was stopped: it ran longer than 5 seconds.",
  },
  media: {
    formats: "MP4, PNG, PDF, ZIP",
    videoFormats: "MP4, WebM",
    quotaFull: "The storage is full. Remove the files you no longer need to upload new ones.",
    kinds: { video: "Video", files: "Files" },
    failed: "The connection dropped at 41%.",
    files: {
      uploading: "event-loop-phases.mp4",
      processing: "explain-analyze-walkthrough.mp4",
      image: "nested-loop-plan.png",
      document: "index-types-cheatsheet.pdf",
      failed: "exercise-fixtures.zip",
      overQuota: "conference-talk-full-recording.mp4",
    },
    video: {
      ready: "Reading a query plan with EXPLAIN ANALYZE",
      processing: "The six phases of the Node.js event loop",
      expired: "Covering indexes on a live table",
      locked: "A deadlock, taken apart",
    },
  },
  versions: {
    list: [
      {
        number: 3,
        publishedAt: "2026-11-26T10:00:00Z",
        note: "Added a Topic on covering indexes and rewrote the EXPLAIN Lesson: it now shows plans from PostgreSQL 17.",
        changes: { lessonsAdded: 2, blocksChanged: 5 },
      },
      {
        number: 2,
        publishedAt: "2026-11-02T10:00:00Z",
        note: "Fixed the examples in the Topic on joins and removed the dated Lesson on hash indexes.",
        changes: { lessonsRemoved: 1, blocksChanged: 12 },
      },
      { number: 1, publishedAt: "2026-10-14T10:00:00Z", note: "The first version of the Track." },
    ],
    published: "Added an Exercise on reading a plan with a Bitmap Heap Scan.",
    fileName: "postgres-query-planning.startodel.json",
    folderName: "postgres-query-planning.startodel.zip",
    title: "Query planning in PostgreSQL",
    brokenName: "rust-ownership.startodel.zip",
    errors: [
      {
        path: "topics[3].lessons[0].blocks[2].type",
        message: "Unknown Block type: diagram. Format 1.0 does not know it.",
      },
      {
        path: "topics[1].prerequisites[0]",
        message: "The Topic refers to the Topic borrowing, which is not in the file.",
      },
      {
        path: "topics[4].lessons[2].blocks[5].options",
        message: "The Quiz question has no correct option.",
      },
    ],
  },
};

export function usePlannedSample() {
  const { locale } = useI18n();
  return computed(() => (locale.value === "ru" ? ru : en));
}
