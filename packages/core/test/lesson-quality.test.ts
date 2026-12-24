import { expect, test } from "vite-plus/test";
import {
  applyLessonTranslation,
  checkTrack,
  LessonBlocks,
  lessonEffort,
  lessonWordCount,
  projectReviewLesson,
  translationReport,
  validateLessonTranslation,
  type TrackCheckLesson,
} from "@startodel/core";

const theory = (id: string, markdown: string) => ({ id, type: "theory", markdown });
const lesson = (blocks: unknown[], id = "roles"): TrackCheckLesson => ({ id, title: id, blocks });
const topic = (slug: string, ...lessons: TrackCheckLesson[]) => ({ slug, topicId: slug, lessons });
const report = (...lessons: TrackCheckLesson[]) =>
  checkTrack({ topics: ["streams"], edges: [], topicsContent: [topic("streams", ...lessons)] });

test("teaching, practice and resource findings keep the Track publishable", () => {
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
  expect(issues.filter((issue) => issue.code !== "topic_lesson_count")).toEqual([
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
    expect.objectContaining({
      code: "code_not_runnable_when_runtime_available",
      blockId: "duplex",
      message: expect.stringContaining("Language Intelligence"),
    }),
    expect.objectContaining({ code: "code_not_runnable_when_runtime_available", blockId: "flush" }),
    expect.objectContaining({ code: "topic_without_quiz", topicId: "streams" }),
    expect.objectContaining({ code: "track_without_links", slugs: [] }),
  ]);
  expect(issues.every((i) => i.severity === "warning")).toBe(true);
});

test("a concise Theory Block and a Code Note need no padding", () => {
  const intro =
    "A running total starts at zero. Each price changes that total once. To check your loop, write down the balance after each item and compare the final balance with the sum you worked out by hand before running it.";
  expect(lessonWordCount(intro)).toBe(39);
  const prices = {
    type: "code",
    id: "prices",
    notes: [{ from: 3, to: 5, text: "Each price increases the running total." }],
    runnable: true,
    runtime: "node-26",
    language: "js",
    code: `const prices = [3, 5];
let total = 0;
for (const price of prices) {
  total += price;
}
console.log(total);`,
  };
  const trace = theory(
    "trace",
    "Store prices 3 and 5. Start the total at zero. The loop adds each price in turn, giving 3 then 8. After the loop, the log prints 8.",
  );
  const { ok, issues } = report(lesson([theory("intro", intro), prices, trace]));
  expect(ok).toBe(true);
  expect(issues.filter((issue) => issue.blockId)).toEqual([]);
  expect(issues).not.toContainEqual(expect.objectContaining({ code: "lesson_too_short" }));
});

test("only runnable examples need Code Notes, with a patch path for each missing file", () => {
  const example = { type: "code", language: "js", runnable: true, runtime: "node-26" };
  const notes = [{ line: 1, text: "Print the value." }];
  const { ok, issues } = report(
    lesson([
      { ...example, id: "single", mode: "run-only", code: "1", notes: [] },
      theory("idea", "One number."),
      {
        ...example,
        id: "group",
        mode: "edit-code",
        entry: "a.js",
        files: [
          { path: "a.js", code: "1", notes },
          { path: "b.js", code: "2" },
          { path: "c.js", code: "3", notes: [] },
        ],
      },
      { ...example, id: "traced", code: "1", notes },
      { type: "code", id: "plain", language: "text", code: "text" },
    ]),
  );
  expect(ok).toBe(true);
  expect(issues.filter((i) => i.code === "code_without_trace")).toMatchObject([
    { blockId: "single", patchPath: "notes" },
    { blockId: "group", patchPath: "files[1].notes" },
    { blockId: "group", patchPath: "files[2].notes" },
  ]);
});

test.each([
  ["**Line 1** starts it.\n\nLine 2 waits.", "Line 1 starts it."],
  ["Строка 1: запуск.\nСтрока 2: ответ.", "Строка 1: запуск."],
])(
  "only repeated prose markers in the immediately following Theory warn: %s",
  (retelling, once) => {
    const code = { type: "code", language: "text", code: "a\nb" };
    const { ok, issues } = report(
      lesson([
        theory("before", retelling),
        { ...code, id: "one" },
        theory("once", once),
        theory("later", retelling),
        { ...code, id: "two" },
        theory("sample", "```txt\n" + retelling + "\n```"),
        { ...code, id: "three" },
        theory("repeat", retelling),
      ]),
    );
    expect(ok).toBe(true);
    expect(issues.filter((i) => i.code === "code_retold_in_following_theory")).toMatchObject([
      { blockId: "repeat", patchPath: "markdown", severity: "warning", lessonId: "roles" },
    ]);
  },
);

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

const sample = { type: "code", id: "sample", language: "js", code: "console.log(1);" };
const runnableSample = { ...sample, runnable: true, runtime: "node-26" };

test("check_track warns only when an explicit mode and Prediction disagree", () => {
  const example = { ...runnableSample, notes: [{ line: 1, text: "Print one." }] };
  const prediction = "What prints?";
  const { ok, issues } = report(
    lesson([
      { ...example, id: "missing", mode: "predict-output" },
      { ...example, id: "fixed", mode: "run-only", prediction },
      { ...example, id: "editable", mode: "edit-code", prediction },
      { ...example, id: "predict", mode: "predict-output", prediction },
      { ...example, id: "old-predict", prediction },
      example,
    ]),
  );
  expect(ok).toBe(true);
  expect(issues.filter((issue) => issue.blockId)).toMatchObject([
    { blockId: "missing", code: "predict_output_without_prediction", patchPath: "prediction" },
    { blockId: "fixed", code: "prediction_mode_conflict", patchPath: "mode" },
    { blockId: "editable", code: "prediction_mode_conflict", patchPath: "mode" },
  ]);
});

test("a standalone output question only warns beside a runnable Code Block", () => {
  const prompt = "What will this print?";
  const { issues } = report(
    lesson([theory("question", prompt), sample], "plain"),
    lesson([theory("question", prompt), runnableSample], "runnable"),
  );
  expect(issues.filter((i) => i.code === "prediction_in_prose")).toMatchObject([
    { lessonId: "runnable", blockId: "question" },
  ]);
});

test.each([
  "Write down the expected order and compare it after running the code.",
  "Write the expected output. After running the program, compare it with your answer.",
  "Predict the output. After running, compare it with your prediction.",
  "Predict the output. Compare it with the result after running the code.",
  "Predict the output, then run it and compare.",
  "Запиши ожидаемый порядок двух строк. После запуска сравни его с фактическим выводом.",
  "Запиши ожидаемый вывод и сравни его после запуска.",
  "Перед запуском запиши ожидаемый вывод. После запуска сравни его с ответом.",
  "Предскажи вывод, затем запусти код и сравни.",
])(
  "prediction_in_prose catches a deferred output comparison beside a Node example: %s",
  (prompt) => {
    const question = theory("question", prompt);
    const { ok, issues } = report(
      lesson([question, sample], "plain"),
      lesson([{ ...sample, language: "ts" }, question], "typescript"),
      lesson([question, runnableSample], "runnable"),
      lesson([question, { ...runnableSample, prediction: "What prints?" }], "covered"),
      lesson([question, { ...sample, language: "rust" }], "unsupported"),
      lesson([question, theory("gap", "Read the code."), sample], "distant"),
      lesson([theory("literal", "`" + prompt + "`"), sample], "inline"),
    );
    expect(ok).toBe(true);
    expect(issues.filter((i) => i.code === "prediction_in_prose")).toMatchObject([
      { lessonId: "plain", blockId: "question", patchPath: "markdown" },
      { lessonId: "typescript", blockId: "question", patchPath: "markdown" },
      { lessonId: "runnable", blockId: "question", patchPath: "markdown" },
    ]);
  },
);

test("plain examples need both an output prediction and a comparison after running", () => {
  for (const prompt of [
    "Write down the expected output.",
    "Compare the expected output after running the program.",
    "Predict the cost, then run it and compare.",
    "Write down the expected order of installation and compare it after running the setup.",
    "Write the output to a file. After running the program, compare the files.",
    "After running the code, compare the results. Predict the output of the next example.",
    "Запиши порядок действий. После запуска сравни его с планом.",
    "Запиши ожидаемый порядок действий. После запуска сравни его с планом.",
    "Запиши вывод в файл и сравни его после запуска.",
    "Запиши ожидаемый вывод и сравни его с документацией.",
  ])
    expect(
      report(lesson([theory("question", prompt), sample])).issues.map((i) => i.code),
    ).not.toContain("prediction_in_prose");
});

test.each([
  "What will this print?",
  "What does the program log?",
  "What will be printed?",
  "What prints first: ready or sum?",
  "Before running it, **predict the output**.",
  "Guess the order of the messages.",
  "Write down the order.",
  "Write down the order before running the example.",
  "Что выведет программа?",
  "Что напечатает этот код?",
  "Угадай, что выведется первым.",
  "Предскажи что выведет код.",
  "Предскажите вывод.",
  "До запуска запиши порядок строк.",
])("an output question in prose points to the prose beside the example: %s", (prompt) => {
  const { ok, issues } = report(
    lesson([
      theory("before", prompt),
      runnableSample,
      { type: "callout", id: "after", markdown: prompt },
    ]),
  );
  expect(ok).toBe(true);
  expect(issues.filter((i) => i.code === "prediction_in_prose")).toMatchObject([
    { blockId: "before", patchPath: "markdown", severity: "warning", lessonId: "roles" },
    { blockId: "after", patchPath: "markdown", severity: "warning", lessonId: "roles" },
  ]);
});

test("prediction_in_prose skips unrelated prose, quoted code and examples with a Prediction", () => {
  const prompt = "What will this print?";
  const { issues } = report(
    lesson([
      theory("distant", prompt),
      theory("concept", "Predict the cost. Guess the type. Write down the order of installation."),
      runnableSample,
      theory("literal", "`What will this print?`\n\n```txt\nПредскажи вывод.\n```"),
      { ...runnableSample, id: "other" },
      theory("explain", "This explains what will print. Угадай число. Запиши порядок действий."),
      { ...runnableSample, id: "statement" },
      theory("statement-text", "Уже известно, что выведет программа. What outputs are supported?"),
      theory("covered", prompt),
      { ...runnableSample, id: "covered-code", prediction: prompt },
    ]),
  );
  expect(issues.filter((i) => i.code === "prediction_in_prose")).toEqual([]);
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

test("code examples supply spellings to the next Block", () => {
  const { issues } = report(
    lesson([
      { type: "code", id: "sample", language: "js", code: "useStream(HTTP, TCP)" },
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

test("inline source labels are vocabulary in Theory but not string literals in JS explanations", () => {
  const words = '`"Demos"`, `popular vote` and `Council`.';
  const code = { id: "js", type: "code", language: "js", code: "count();", explanation: words };
  const { issues } = report(lesson([theory("terms", words)]), lesson([code], "js"));
  expect(issues.filter((i) => i.code === "block_too_many_new_terms")).toMatchObject([
    { blockId: "terms", message: expect.stringContaining("Demos, popular, vote, Council") },
  ]);
  expect(report(lesson([code])).issues.some((i) => i.code === "block_too_many_new_terms")).toBe(
    false,
  );
});

test("a source document covers a prose Track and no Topic requires a Diagram", () => {
  const docs = ["https://classics.mit.edu/Aristotle/athenian_const.3.3.html"];
  const warnings = (blocks: unknown[], sources = { docs }) =>
    checkTrack({
      topics: ["athens"],
      edges: [],
      topicsContent: [topic("athens", lesson(blocks))],
      track: { slug: "evidence", audience: "Readers", sources },
    })
      .issues.filter((i) => ["topic_without_diagram", "track_without_links"].includes(i.code))
      .map(({ code }) => code);
  const steps = theory(
    "steps",
    "1. Read the proposal on the agenda.\n2. Look for its vote in the minutes.",
  );
  const pair = {
    id: "records",
    type: "comparison",
    language: "text",
    before: "A repair was proposed.",
    after: "The vote was delayed.",
    explanation: "Only the minutes establish the delay.",
  };
  const video = {
    type: "video",
    id: "example",
    url: "https://youtu.be/abcdef12345",
    title: "Agenda",
    note: "Watch the clerk record the decision.",
  };
  for (const example of [steps, pair, video]) expect(warnings([example])).toEqual([]);
  for (const block of [
    theory("intro", "The meeting begins."),
    theory("list", "1. A list with one item"),
    theory("same", "1. Read it.\n2. Read it."),
    theory("fence", "~~~\n1. first\n2. second\n~~~"),
    { ...pair, explanation: undefined },
    { ...pair, after: pair.before },
    { ...video, note: undefined },
    { ...video, url: "placeholder" },
  ])
    expect(warnings([block])).toEqual([]);
  for (const sources of [
    { docs: [] },
    { docs: ["TBD", "mailto:test@example.org"] },
    { docs: [], repo: "https://github.com/history/athens" },
  ])
    expect(warnings([steps], sources)).toEqual(["track_without_links"]);
  const snippet = { language: "js", source: "read();" };
  for (const example of [
    { type: "code", id: "example", language: "python", code: "read()" },
    { ...pair, language: "SQL" },
    { type: "quiz", questions: [{ code: snippet }] },
    { type: "quiz", questions: [{ variants: [{ code: snippet }] }] },
  ])
    expect(warnings([steps, example])).toEqual(["track_without_links"]);
});

test("practice and resources can be in separate Lessons from a runnable example", () => {
  const example = { type: "code", language: "js", code: "upper.end('hello')" };
  const result = report(
    lesson([
      { ...example, id: "traced" },
      theory("walk", "Read the input, then write the output."),
      { type: "comparison", id: "pair", before: "a", after: "b" },
    ]),
    lesson(
      [
        { type: "diagram", id: "flow-diagram", caption: "Путь чтения файла" },
        { type: "link", id: "reference", note: "Find which event closes the stream." },
        { ...example, id: "last", runnable: true, runtime: "node-26" },
      ],
      "read",
    ),
  );
  expect(result.issues.filter((i) => i.code === "code_without_trace")).toMatchObject([
    { lessonId: "read", blockId: "last" },
  ]);
  expect(
    result.issues.filter((i) => ["topic_without_diagram", "track_without_links"].includes(i.code)),
  ).toEqual([]);
});

test("Lesson time includes practice and counts authored Quiz option text exactly as the reader does", () => {
  const practice = { type: "code", id: "read", code: "send()", language: "js" };
  const check = {
    type: "quiz",
    id: "check",
    questions: [
      {
        prompt: "The first write returns false. What should the producer do next?",
        options: [
          { text: "Pause until the writer emits drain." },
          { text: "Send the same chunk again." },
        ],
        correctIndex: 0,
      },
      {
        prompt: "What happened to the chunk that triggered the pause?",
        options: [{ text: "The writer discarded it." }, { text: "The writer accepted it." }],
        correctIndex: 1,
      },
      {
        prompt: "How can the client detect a duplicated row?",
        options: [
          { text: "Compare row IDs with the source." },
          { text: "Count the number of pauses." },
        ],
        correctIndex: 0,
      },
    ],
  };
  // Reading the options takes the Lesson over one minute of prose, plus three Quiz questions.
  const explanation = theory(
    "export",
    `A client downloads a large table over a slow connection. The database can produce rows faster than the connection can carry them. If you keep reading, those rows accumulate in memory while they wait for the client.
Write one row at a time and check the result of each write. A false result tells you that the queue has reached its threshold. The writer already has that row. Stop reading from the database and wait for the drain event before sending the next row.
To check your export, record the row IDs in the order you send them. Compare the downloaded IDs with the source. Every ID should appear exactly once, in the same order. Repeat the download with a slower client. The pauses may move, but the rows should stay the same. A repeated ID at the boundary of a pause tells you exactly where to look for a retry.`,
  );
  const { issues } = report(
    lesson([check]),
    lesson([practice, practice, check], "on-target"),
    lesson([explanation, check], "five-minutes"),
  );
  expect(lessonEffort([check]).minutes).toBe(4);
  expect(lessonEffort([explanation, check]).minutes).toBe(5);
  expect(issues.filter((i) => i.code === "lesson_too_short")).toEqual([]);
});

test("Run is recommended for JavaScript, erasable TypeScript and Python", () => {
  const { ok, issues } = report(
    lesson(
      ["JS", "javascript", "ts", "TypeScript", "tsx", "jsx", "shell", "python", "js"].map(
        (language, i) => ({
          type: "code",
          id: String(i),
          language,
          code: "console.log(42)",
          ...(i === 8 && { runnable: true, runtime: "node-26" }),
        }),
      ),
    ),
  );
  expect(ok).toBe(true);
  expect(
    issues
      .filter((i) => i.code === "code_not_runnable_when_runtime_available")
      .map((i) => [i.blockId, i.patchPath]),
  ).toEqual(["0", "1", "2", "3", "7"].map((id) => [id, "runnable"]));
  expect(issues.find((i) => i.blockId === "7")?.message).toContain("python-3.15");
});

const work = `import { pbkdf2 } from "node:crypto";
import { readFile } from "node:fs";
const busy = false;
if (busy) {
  pbkdf2("test", "salt", 500000, 32, "sha256", console.log);
}
readFile("input.txt", "utf8", console.log);`;
const group = (code: string) => ({
  type: "code",
  id: "jobs",
  language: "mjs",
  runnable: false,
  entry: "jobs.mjs",
  files: [
    { path: "input.txt", code: "hello" },
    { path: "jobs.mjs", code },
  ],
});
const launch = "UV_THREADPOOL_SIZE=1 node jobs.mjs";
const explain = "Set `UV_THREADPOOL_SIZE` before startup so the two jobs share one worker.";
const contrast = "In `const busy = false;`, change `false` to `true` and repeat.";
const setup = (command = launch, why = explain, change = contrast) => ({
  type: "callout",
  id: "setup",
  variant: "tip",
  markdown: why + "\n\n~~~sh\n" + command + "\n~~~\n\n" + change,
});
const runHints = (blocks: unknown[]) =>
  report(lesson(blocks)).issues.filter(
    (i) => i.code === "code_not_runnable_when_runtime_available",
  );

const translatedSetup = (command = launch) =>
  setup(
    command,
    "Задай `UV_THREADPOOL_SIZE` до запуска, чтобы обе задачи делили один поток.",
    "Замени `false` на `true` в строке `const busy = false;` и повтори опыт.",
  );

test("a guided one-worker comparison stays read-only with the same setup in translation", () => {
  const original = LessonBlocks.parse([group(work), setup()]);
  const translated = validateLessonTranslation(original, [translatedSetup()]);
  expect(runHints(original)).toEqual([]);
  expect(runHints(applyLessonTranslation(original, translated, true))).toEqual([]);
  const { reading } = projectReviewLesson(
    {
      id: "l",
      title: "Jobs",
      topicId: "t",
      revision: 1,
      position: 0,
      language: "en",
      terms: [],
      blocks: original,
    },
    "ru",
    { language: "ru", sourceRevision: 1, title: "Задачи", blocks: translated },
  );
  expect(reading.blocks[0]!.fields).toMatchObject({ entry: "jobs.mjs", "files[1].code": work });
  expect(reading.blocks[0]!.fields).not.toHaveProperty("mode");
  expect(reading.blocks[1]!.fields.markdown).toContain("Задай UV_THREADPOOL_SIZE");
  expect(reading.blocks[1]!.fields.markdown).toContain(launch);
});

test.each([
  [
    "synchronised reads",
    `import { readFile } from "node:fs";
let done;
const completed = new Promise(resolve => { done = resolve; });
readFile("input.txt", () => done());
await completed;
readFile("input.txt", console.log);`,
  ],
  [
    "literal callbacks",
    `import { readFile } from "node:fs";
readFile("input.txt", "utf8");
readFile("input.txt", "utf8");`,
  ],
  ["await after guard", work.replace("}\nreadFile", "}\nawait completed;\nreadFile")],
  ["exit in setup", work.replace("const busy", "const stopped = process.exit(0);\nconst busy")],
  ["abrupt exit", work.replace("}\nreadFile", "}\nprocess.exit(0);\nreadFile")],
  ["early throw", work.replace("}\nreadFile", "}\nthrow Error();\nreadFile")],
  ["constant guard", work.replace("if (busy)", "if (false)")],
  ["other guard", work.replace("if (busy)", "if (other)")],
  ["unused switch", work.replace("if (busy) {", "").replace("}\nreadFile", "readFile")],
  ["wrong order", work.replace(/(if \(busy\) [^}]+})(\nreadFile.*)/, "$2\n$1")],
  ["literal callback in pair", work.replace('"utf8", console.log', '"utf8"')],
  ["missing crypto callback", work.replace('"sha256", console.log', '"sha256",')],
  ["extra crypto argument", work.replace('"sha256"', '"sha256", 1')],
  ["nonfunction crypto callback", work.replace('"sha256", console.log', '"sha256", false')],
  ["type-only module", work.replace("import {", "import type {")],
  ["type-only specifier", work.replace("{ readFile }", "{ type readFile }")],
  ["alias", work.replace("{ pbkdf2 }", "{ other as /* alias */ pbkdf2 }")],
])("keeps Run advice for %s", (label, code) => {
  const example = group(code);
  if (label.startsWith("type-only")) {
    example.language = "mts";
    example.entry = "jobs.mts";
    example.files[1]!.path = example.entry;
  }
  expect(runHints([example, setup(launch.replace("jobs.mjs", example.entry))])).toHaveLength(1);
});

test("the comparison needs a matching false to true edit", () => {
  for (const change of ["", contrast.replace("busy", "slow"), contrast.replace("true", "false")])
    expect(runHints([group(work), setup(launch, explain, change)])).toHaveLength(1);
});

test("literal data, a timestamp and a named timer preserve the one-worker comparison", () => {
  const observed = work.replace(
    "const busy",
    `const item = { name: "ready", count: 1 };
const start = performance.now();
function log(value) {
  console.log(Math.round(performance.now() - start), value);
}
function status() { log(item.name); }
setTimeout(status, 10);
log("starting");
const busy`,
  );
  expect(runHints([group(observed), setup()])).toEqual([]);
});

test.each([
  "const stop = globalThis.process.exit(0);",
  "const pre = (() => { throw new Error('early'); })();",
  "const item = { name: stop() };",
  "const item = { [stop()]: true };",
  "const item = { ...stop() };",
  "const item = false, pre = stop();",
  "const start = performance.now(stop());",
  "setTimeout(stop(), 10);",
  "function setTimeout() { throw Error('early'); } function show() {} setTimeout(show, 10);",
  "function log() { console.log(stop()); } log('starting');",
  "import { pre } from './startup.mjs';",
])("keeps the warning for unsupported setup %s", (line) => {
  const code = work.replace("const busy", line + "\nconst busy");
  expect(runHints([group(code), setup()])).toHaveLength(1);
});

test.each([
  ["correct", launch, true, false],
  ["different command", "node jobs.mjs", true, true],
  ["missing command", "", true, true],
  ["hidden language", "node jobs.mjs", false, false],
  ["original fallback", null, true, false],
] as const)("checks the visible Callout in the Track (%s)", (_label, command, visible, warns) => {
  const blocks = LessonBlocks.parse([group(work), setup()]);
  const overlay = {
    language: "ru",
    sourceRevision: 1,
    title: "Задачи",
    blocks: validateLessonTranslation(blocks, command === null ? [] : [translatedSetup(command)]),
  };
  const sample = {
    id: "jobs",
    topicId: "t",
    position: 0,
    title: "Jobs",
    language: "en",
    revision: 1,
    terms: [],
    blocks,
    translations: [overlay],
  };
  const translated = { language: "ru", sourceRevision: 1, title: "Очередь", summary: null };
  const subject = {
    id: "t",
    topicId: "t",
    slug: "queue",
    language: "en",
    revision: 1,
    translations: [translated],
    lessons: [sample],
  };
  const languages = { primaryLanguage: "en", availableLanguages: ["en", "ru"], revision: 1 };
  const translations = [{ ...translated, description: visible ? "Один поток" : null }];
  const coverage = translationReport({
    ...languages,
    topics: [subject],
    trackTranslations: translations,
  });
  expect(coverage.visibleLanguages.includes("ru")).toBe(visible);
  const { reading } = projectReviewLesson(sample, visible ? "ru" : "en", overlay);
  expect(reading.blocks[1]!.fields.markdown!.includes(launch)).toBe(!warns);
  const { issues } = checkTrack({
    topics: ["queue"],
    edges: [],
    topicsContent: [subject],
    translations: { ...languages, translations, report: coverage },
  });
  expect(issues.filter((i) => i.code === "guided_local_setup_mismatch")).toMatchObject(
    warns ? [{ language: "ru", blockId: "setup", severity: "warning", patchPath: "markdown" }] : [],
  );
  expect(issues.some((i) => i.code === "code_not_runnable_when_runtime_available")).toBe(false);
});

test("a setup command cannot excuse unrelated, sequential or undocumented code", () => {
  const sequential = `import { readFile } from "node:fs";
readFile("input.txt", () => {
  readFile("input.txt", console.log);
});`;
  for (const blocks of [
    [group(work)],
    [group(work), setup("node jobs.mjs")],
    [group(work), setup(launch.replace("jobs", "other"))],
    [group(work), setup(launch.replace("=1", "=2"))],
    [group(work), setup(launch + " && echo done")],
    [group(work), setup(launch, "")],
    [group(work), theory("other", explain), setup()],
    [group("console.log(42);"), setup()],
    [group(sequential), setup()],
    [group(work.replace('pbkdf2("test"', "pbkdf2(")), setup()],
    [group(work.replace(/pbkdf2\(.*\);/, "pbkdf2();")), setup()],
    [group(work.replace("  pbkdf2(", "  // pbkdf2(")), setup()],
    [group(work.replace("node:crypto", "./custom.js")), setup()],
    [group(work.replace("if (busy)", "function later()")), setup()],
    [group(work.replace('readFile("input.txt", "utf8", console.log);', "")), setup()],
    [group("process.env.UV_THREADPOOL_SIZE = '1';\n" + work), setup("node jobs.mjs")],
    [{ ...group(work), language: "py" }, setup()],
  ]) {
    expect(runHints(blocks), JSON.stringify(blocks)).toMatchObject([
      { blockId: "jobs", patchPath: "runnable" },
    ]);
  }
});

test("the setup applies to its own entry only, including another supported pool job", () => {
  const alternate = work.replaceAll("pbkdf2", "scrypt").replace('500000, 32, "sha256"', "32");
  const other = { ...group(alternate), id: "other" };
  expect(runHints([other, group(alternate), setup()])).toMatchObject([{ blockId: "other" }]);
});

test.each([
  ["en", "Copy this example into a notebook.", "Run the code locally.", "Run `node timer.mjs`."],
  ["ru", "Скопируй пример в тетрадь.", "Запусти код локально.", "Запусти `node timer.mjs`."],
])(
  "B04 (%s): local directions require a runnable example or explicit code",
  (_language, prose, code, command) => {
    const finding = {
      code: "run_instruction_in_prose",
      severity: "warning",
      blockId: "directions",
      patchPath: "markdown",
      message: "Remove local setup and run instructions. Use Run in the Code Block.",
    };
    const directions = theory("directions", prose);
    const example = { type: "code", id: "timer", language: "js", code: "console.log(0)" };
    const localRuns = (...blocks: unknown[]) =>
      report(lesson(blocks)).issues.filter((i) => i.code === "run_instruction_in_prose");
    expect(localRuns(directions)).toEqual([]);
    expect(
      localRuns(theory("legal", "Copy this example of the code of Hammurabi into a notebook.")),
    ).toEqual([]);
    expect(localRuns(directions, example)).toEqual([]);
    expect(localRuns(directions, { ...example, runnable: true, runtime: "node-26" })).toEqual([
      expect.objectContaining(finding),
    ]);
    for (const wording of [code, command]) {
      expect(localRuns(theory("directions", wording))).toEqual([expect.objectContaining(finding)]);
    }
  },
);

test("local directions warn once per Theory or explanation and skip code and ordinary teaching prose", () => {
  const directions = [
    "Save to a file and run locally.",
    "Save the computation in a separate file.",
    "After that, run it locally.",
    "Copy this example.",
    "Copy this into your Node.js REPL.",
    "Copy this to a file.",
    "Run worker-main.mjs from the folder.",
    "Save as `worker.ts`.",
    "Run `python3 main.py`.",
    "Save as `main.py`.",
    "Сохрани код в файл.",
    "Сохрани вычисление в отдельном файле calc-worker.mjs.",
    "Сохрани модуль как csv.mjs рядом с seed.mjs.",
    "Запусти у себя.",
    "Запусти worker-main.mjs из папки с calc-worker.mjs.",
    "Запусти `worker-main.mjs`.",
    "Запусти node closed-sink.mjs после предсказания.",
    "Скопируй этот пример.",
    "Сохрани в отдельный файл.",
    "Copy this.",
    "Скопируй!",
    "Сохрани.",
    "Save as `queue.mjs` and run `node queue.mjs`.",
    "Run `node read.mjs` to check your prediction.",
  ];
  const prose = [
    "Processes run locally by default.",
    "Save time by caching.",
    "This program can save to a file.",
    "The browser will copy this code for you.",
    "Copy this value into the buffer.",
    "Copy this into the buffer.",
    "Workers run worker-main.mjs in isolation.",
    "Workers run `worker-main.mjs` in isolation.",
    "Run the tests for worker-main.mjs.",
    "Run worker-main.mjs.map through the source map decoder.",
    "Сохрани порядок событий.",
    "Сохрани отчёт в отдельном файле.",
    "Скопируй ссылку.",
    "Запусти таймер.",
    "Запусти таймер в worker-main.mjs.",
    "Данные сохранились в файле.",
    "`Run locally`",
    "```js\n// copy this\n```",
  ];
  const { issues } = report(
    lesson([
      ...directions.map((text, i) => theory("d" + i, text)),
      ...prose.map((text, i) => theory("p" + i, text)),
      {
        type: "code",
        id: "run",
        language: "js",
        runnable: true,
        runtime: "node-26",
        code: "// copy this",
        explanation: "**Save** this to a file.",
      },
      { type: "callout", id: "tip", markdown: "Run locally." },
    ]),
  );
  expect(
    issues
      .filter((i) => i.code === "run_instruction_in_prose")
      .map((i) => [i.blockId, i.patchPath]),
  ).toEqual([...directions.map((_, i) => ["d" + i, "markdown"]), ["run", "explanation"]]);
});
