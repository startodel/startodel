import { expect, test } from "vite-plus/test";
import { checkTrack, type TrackCheckLesson } from "@startodel/core";

const theory = (id: string, markdown: string) => ({ id, type: "theory", markdown });
const lesson = (blocks: unknown[], id = "roles"): TrackCheckLesson => ({ id, title: id, blocks });
const topic = (slug: string, ...lessons: TrackCheckLesson[]) => ({ slug, topicId: slug, lessons });
const report = (...lessons: TrackCheckLesson[]) =>
  checkTrack({ topics: ["streams"], edges: [], topicsContent: [topic("streams", ...lessons)] });

test("all nine teaching, practice and resource findings keep the Track publishable", () => {
  const { ok, issues } = report(
    lesson([
      theory("intro", "Выбери `Readable`, `Writable` или `Duplex`."),
      {
        type: "code",
        id: "duplex",
        language: "js",
        code: "const upper = new Transform({\n  transform(chunk, encoding, callback) {\n    callback(null, chunk.toString('utf8').toUpperCase());\n  }\n});\nupper.end('hello');",
        explanation: "Устройство своего источника разберём следующим.",
      },
      theory("walkthrough", "Observe the output."),
      { type: "code", id: "flush", language: "js", code: "upper.end();" },
    ]),
  );
  expect(ok).toBe(true);
  expect(
    issues.filter((issue) => !["topic_lesson_count", "lesson_without_quiz"].includes(issue.code)),
  ).toEqual([
    expect.objectContaining({ code: "theory_too_short", blockId: "intro", patchPath: "markdown" }),
    expect.objectContaining({
      code: "code_explanation_too_short",
      blockId: "duplex",
      patchPath: "explanation",
    }),
    expect.objectContaining({
      code: "block_too_many_new_terms",
      blockId: "intro",
      patchPath: "markdown",
    }),
    expect.objectContaining({
      code: "teaching_forward_reference",
      blockId: "duplex",
      patchPath: "explanation",
    }),
    expect.objectContaining({ code: "code_without_trace", lessonId: "roles", blockId: "flush" }),
    expect.objectContaining({ code: "topic_without_exercise", topicId: "streams" }),
    expect.objectContaining({ code: "track_without_links", slugs: [] }),
    expect.objectContaining({ code: "topic_without_diagram", topicId: "streams" }),
    expect.objectContaining({ code: "lesson_too_short", lessonId: "roles" }),
  ]);
  expect(issues.every((i) => i.severity === "warning")).toBe(true);
});

test("the Theory prose floor skips the last Theory Block and bullet lists", () => {
  const { issues } = report(
    lesson([
      theory("intro", "Перед соединением потоков назови роль каждого звена."),
      theory("list", "- Readable выдаёт данные.\n- Writable принимает их."),
      theory("steps", "1. Open a stream.\n2. Close it."),
      theory("short", "word ".repeat(39)),
      theory("enough", "word ".repeat(40)),
      theory("recap", "Практический совет."),
    ]),
  );
  expect(
    issues.filter((i) => i.code === "theory_too_short").map((i) => [i.blockId, i.patchPath]),
  ).toEqual([
    ["intro", "markdown"],
    ["steps", "markdown"],
    ["short", "markdown"],
  ]);
});

test("walkthrough length counts only adjacent Theory, from six nonempty lines up to 110 words", () => {
  const sample = (id: string, lines: number, words = 0) => ({
    type: "code",
    id,
    language: "js",
    code: Array(lines).fill("read();").join("\n \n"),
    explanation: "word ".repeat(words),
  });
  const { issues } = report(
    lesson([
      sample("small", 5),
      theory("brief", "Read once."),
      sample("thin", 6, 8),
      theory("trace", "word ".repeat(27)),
      sample("covered", 6, 8),
      theory("covered-trace", "word ".repeat(28)),
      sample("below-cap", 50, 9),
      theory("short-trace", "word ".repeat(100)),
      sample("at-cap", 50, 10),
      theory("long-trace", "word ".repeat(100)),
      sample("untraced", 12),
    ]),
  );
  expect(issues.filter((i) => i.code === "code_explanation_too_short")).toMatchObject([
    { lessonId: "roles", blockId: "thin", patchPath: "explanation" },
    { lessonId: "roles", blockId: "below-cap", patchPath: "explanation" },
  ]);
  expect(issues.filter((i) => i.code === "code_without_trace")).toMatchObject([
    { blockId: "untraced" },
  ]);
});

const deferred = [
  "Контракт подробно разберём через урок.",
  "Устройство своего источника разберём следующим.",
  "highWaterMark задаёт порог чтения, подробнее разберём его позже.",
  "Пример использует ASCII; многобайтовый текст разберём отдельно.",
  "Отмену ожидания разберём в следующем уроке.",
  "Вложенные добавления проверим в следующем уроке.",
  "Состояния, результаты и ошибки разберём в теме Promises.",
  "Разберём позже. Об этом в следующем уроке.",
  "Подробнее позже.",
  "Вернёмся к этому.",
  "Подробно разберём контракт.",
  "We'll cover this later.",
  "More on this later.",
  "It is explained in the next lesson.",
  "We will come back to this.",
];
const runtime = [
  "Пятый результат не обязан прийти ровно вдвое позже.",
  "Обработка новых таймеров будет позже.",
  "Обычное событие не сохраняется для тех, кто подпишется позже.",
  "Ошибка может прийти позже через error, даже после write(true).",
  "captureRejections позже передаёт ошибку заранее установленному error-слушателю.",
  "Колбэк выполнится позже.",
  "Источник позже вызовет обработчик.",
  "Когда будет готова следующая порция?",
  "Колбэк таймера закончил работу, но следующий таймер ещё не обязан начаться.",
  "При свободном пуле четыре получают исполнителя, следующая ждёт.",
  "Сейчас разберём именно этот временной разрыв.",
  "Сейчас подробно разберём вывод программы.",
  "The callback runs later.",
  "Read the next chunk.",
  "The next line logs the result.",
  "Print `we'll cover this later`.",
  "The log contains\n\n```txt\nразберём позже\n```",
];
test("forward references point to each teaching field once and skip runtime order, examples and the recap", () => {
  const blocks = [...deferred, ...runtime].map((s, i) => theory(String(i), s));
  const result = report(
    lesson([
      ...blocks,
      { type: "callout", id: "aside", markdown: deferred[0] },
      { type: "code", id: "promise", code: runtime[0], explanation: deferred[1] },
      { type: "code", id: "literal", code: deferred[0] },
      { type: "exercise", id: "task", prompt: deferred[0] },
      {
        type: "quiz",
        id: "check",
        questions: [
          { prompt: deferred[0], options: [{ text: "A" }, { text: "B" }], correctIndex: 0 },
        ],
      },
      theory("recap", "Об этом в следующем уроке."),
    ]),
  );
  const found = result.issues.filter((i) => i.code === "teaching_forward_reference");
  expect(found.map((i) => [i.blockId, i.patchPath])).toEqual([
    ...deferred.map((_, i) => [String(i), "markdown"]),
    ["aside", "markdown"],
    ["promise", "explanation"],
  ]);
});

const predict = {
  type: "exercise",
  id: "guess",
  kind: "predict",
  prompt: "What will print first?",
};
const sample = { type: "code", id: "sample", language: "js", code: "console.log(1);" };

test("a prediction before the first Code Block warns without blocking publication", () => {
  const { ok, issues } = report(lesson([{ ...predict, starterCode: "  " }, sample]));
  expect(ok).toBe(true);
  expect(issues.filter((i) => i.code === "predict_exercise_without_code")).toMatchObject([
    {
      severity: "warning",
      topicId: "streams",
      lessonId: "roles",
      blockId: "guess",
      patchPath: "starterCode",
    },
  ]);
});

test("a starter, a prompt fence or any earlier Code Block makes code visible", () => {
  const { issues } = report(
    lesson([
      { ...predict, id: "starter", starterCode: sample.code },
      {
        ...predict,
        id: "explain",
        kind: "explain",
        prompt: "Explain this code.",
        starterCode: sample.code,
      },
      { ...predict, id: "fence", prompt: "What prints?\n\n```js\nconsole.log(1);\n```" },
      sample,
      theory("trace", "The first line prints 1."),
      { ...predict, prompt: "In the example, what prints?" },
      { ...sample, id: "later" },
    ]),
  );
  expect(issues.filter((i) => i.code === "predict_exercise_without_code")).toEqual([]);
});

test.each([
  "In the example, which message appears first?",
  "In the next example, what prints?",
  "What does the example below print?",
  "В примере какой вызов сработает первым?",
  "В следующем примере что выведется первым?",
  "Что напечатает программа ниже?",
  "Что появится в примере ниже?",
  "Что произойдёт в коде ниже?",
  "До запуска запиши порядок строк.",
])("a prediction referring to missing code warns without a later Code Block: %s", (prompt) => {
  const { issues } = report(lesson([{ ...predict, prompt }]));
  expect(issues.filter((i) => i.code === "predict_exercise_without_code")).toMatchObject([
    { blockId: "guess", patchPath: "starterCode" },
  ]);
});

test("only program-based explanations need code and conceptual predictions can stand alone", () => {
  const explain = { type: "exercise", kind: "explain" };
  const { issues } = report(
    lesson([{ ...predict, prompt: "What happens if demand exceeds supply?" }]),
    lesson(
      [
        { ...explain, id: "why", prompt: "Explain why the program prints twice." },
        { ...explain, id: "concept", prompt: "Why does demand change?" },
        { ...predict, id: "write", kind: "write", prompt: "Change the next example." },
        sample,
      ],
      "program",
    ),
    lesson([{ ...explain, id: "missing", prompt: "Объясни порядок в примере ниже." }], "order"),
  );
  expect(issues.filter((i) => i.code === "predict_exercise_without_code")).toMatchObject([
    { blockId: "why" },
    { blockId: "missing" },
  ]);
});

test("the first teaching Block introducing three distinctive spellings identifies the words to spread out", () => {
  const intro =
    "Перед соединением потоков назови роль каждого звена. `Readable` — источник, из него читают. `Writable` — приёмник, в него пишут. `Duplex` поддерживает обе стороны. `Transform` — особый Duplex.";
  const roles = {
    ...lesson([theory("intro", intro), theory("repeat", intro)]),
    terms: [{ id: "duplex", term: "Duplex", definition: "A two-way stream." }],
  };
  const found = report(roles).issues.filter((i) => i.code === "block_too_many_new_terms");
  expect(found).toMatchObject([
    {
      topicId: "streams",
      lessonId: "roles",
      blockId: "intro",
      patchPath: "markdown",
      message: expect.stringContaining("Readable, Writable, Duplex, Transform"),
    },
  ]);
});

test("code declarations, repeated spellings and file names do not crowd a teaching Block", () => {
  const block = {
    type: "callout",
    id: "module",
    markdown:
      "Сохрани rows.mjs. selectOrders принимает именно Database. Вызови closeStatement и yieldTurn. Затем вызови `dup`, `end` и снова `dup`.",
  };
  const source = {
    type: "code",
    id: "functions",
    language: "js",
    code: "function selectOrders() {}\nfunction closeStatement() {}\nconst yieldTurn = 1;",
  };
  expect(
    report(lesson([block, source])).issues.filter((i) => i.code === "block_too_many_new_terms"),
  ).toEqual([]);
});

test("code examples supply spellings to the next Block and a hidden solution cannot preteach them", () => {
  const { issues } = report(
    lesson([
      { type: "code", id: "sample", language: "js", code: "useStream(HTTP, TCP)" },
      {
        type: "exercise",
        id: "task",
        prompt: "Predict the output.",
        solution: "Try ExtraAPI, SecretAPI and LastAPI.",
      },
      theory("read", "HTTP TCP useStream() ExtraAPI SecretAPI LastAPI"),
    ]),
  );
  expect(issues.filter((i) => i.code === "block_too_many_new_terms")).toMatchObject([
    {
      blockId: "read",
      message: "Introduce these new terms across separate Blocks: ExtraAPI, SecretAPI, LastAPI.",
    },
  ]);
});

test("terms become available in Block, Lesson and prerequisite order, including aliases at first use", () => {
  const terms = [
    { id: "api", term: "source", aliases: ["SourceAPI"], definition: "API entry." },
    { id: "unused", term: "AbsentAPI", definition: "Never introduced." },
  ];
  const root = { ...lesson([theory("idea", "Use the source.")]), terms };
  const reader = lesson(
    [
      {
        type: "callout",
        id: "first",
        markdown: "SourceAPI DirectAPI EarlierAPI LocalAPI AbsentAPI SiblingAPI LaterAPI",
      },
      theory("repeat", "AbsentAPI SiblingAPI LaterAPI"),
    ],
    "reader",
  );
  const topics = [
    topic(
      "target",
      lesson([theory("local", "LocalAPI")]),
      reader,
      lesson([theory("late", "LaterAPI")]),
    ),
    topic("sibling", lesson([theory("s", "SiblingAPI")])),
    topic("mid", lesson([theory("api", "DirectAPI EarlierAPI")])),
    topic("root", root),
  ];
  const result = checkTrack({
    topics: topics.map((t) => t.slug),
    topicsContent: topics,
    edges: [{ from: "root", to: "mid" }],
    proposedEdges: [{ from: "mid", to: "target" }],
  });
  expect(result.issues.filter((i) => i.code === "block_too_many_new_terms")).toMatchObject([
    {
      lessonId: "reader",
      blockId: "first",
      message: expect.stringContaining("AbsentAPI, SiblingAPI, LaterAPI"),
    },
  ]);
  const here = report({
    ...lesson([
      { type: "code", id: "early", explanation: "SourceAPI OtherAPI ExtraAPI" },
      theory("use", "Use the source."),
      theory("again", "SourceAPI OtherAPI ExtraAPI"),
    ]),
    terms,
  });
  expect(here.issues.filter((i) => i.code === "block_too_many_new_terms")).toMatchObject([
    {
      blockId: "early",
      patchPath: "explanation",
      message: expect.stringContaining("SourceAPI, OtherAPI, ExtraAPI"),
    },
  ]);
});

test("practice and resources can be in separate Lessons, and a walkthrough must be adjacent", () => {
  const example = { type: "code", language: "js", code: "upper.end('hello')" };
  const result = report(
    lesson([
      { ...example, id: "traced" },
      theory("walk", "Read the input, then write the output."),
      { type: "comparison", id: "pair", before: "a", after: "b" },
      { type: "exercise", id: "practice", prompt: "Predict which side closes first." },
    ]),
    lesson(
      [
        { type: "diagram", id: "flow-diagram", caption: "Путь чтения файла" },
        { type: "link", id: "reference", note: "Find which event closes the stream." },
        { ...example, id: "last" },
      ],
      "read",
    ),
  );
  expect(result.issues.filter((i) => i.code === "code_without_trace")).toMatchObject([
    { lessonId: "read", blockId: "last" },
  ]);
  expect(
    result.issues.filter((i) =>
      ["topic_without_exercise", "topic_without_diagram", "track_without_links"].includes(i.code),
    ),
  ).toEqual([]);
});

test("Lesson time includes practice and counts authored Quiz option text exactly as the reader does", () => {
  const practice = { type: "exercise", id: "read", prompt: "Observe both ends." };
  const check = (words: number) => ({
    type: "quiz",
    id: "check",
    questions: [
      {
        prompt: "What happens?",
        options: [{ text: "word ".repeat(words) }, { text: "ok" }],
        correctIndex: 0,
      },
    ],
  });
  const { issues } = report(
    lesson([practice]),
    lesson([practice, check(1)], "on-target"),
    lesson([check(599)], "five-minutes"),
  );
  expect(issues.filter((i) => i.code === "lesson_too_short")).toMatchObject([
    { lessonId: "roles", message: expect.stringContaining("4 min") },
  ]);
});
