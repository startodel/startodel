import { exerciseV2 } from "./exercise-v2";
import { exerciseMarkdown } from "../shared/exercise";
import { blockOutlineTitle } from "../app/utils/lesson";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import { classHighlighter, highlightTree } from "@lezer/highlight";
import { editorLanguage } from "../app/utils/exercise-editor";
import { lessonTermOccurrences, publicLessonBlock } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { practiceQuizProps, practiceSubmissions } from "../app/utils/practice-quiz";
import {
  renderExercisePrompt,
  inlineTextNodes,
  renderTermProse,
  renderMarkdown,
} from "../app/utils/markdown";
import { quizScore, lessonQuizPassed } from "../app/ui-types/quiz";
import { httpUrl, trackSourceLink, youtubeEmbed } from "../app/utils/links";

test("Lesson Markdown escapes HTML and admits only HTTP(S) links", () => {
  const html = renderMarkdown(
    "<b>example</b> [bad](javascript:alert) [relative](/here) https://example.org/path",
    "Image:",
  );
  expect(html).toContain("&lt;b&gt;example&lt;/b&gt;");
  expect(html).not.toContain('href="javascript:');
  expect(html).not.toContain('href="/here"');
  expect(html).toContain('href="https://example.org/path"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).toContain('target="_blank"');
  for (const url of [
    "data:text/html,hello",
    "//example.org",
    "mailto:a@example.org",
    "javascript:alert",
  ])
    expect(httpUrl(url)).toBeUndefined();
});
test("the Lesson Quiz label and pass state use the recorded score even with question detail", () => {
  const result = { correct: 1, total: 1, perQuestion: [false] };
  expect(quizScore(result)).toEqual({ correct: 1, total: 1 });
  expect(lessonQuizPassed(result)).toBe(true);
});

test("Quiz inline text renders emphasis and code while escaping author HTML", async () => {
  const render = (text: string) => renderToString(h("span", inlineTextNodes(text)));
  expect(await render("Emphasize **not**, *first* and _last_.")).toBe(
    "<span>Emphasize <strong>not</strong>, <em>first</em> and <em>last</em>.</span>",
  );
  expect(await render("**Use `<b>*name*</b>`** <img src=x>")).toBe(
    "<span><strong>Use <code>&lt;b&gt;*name*&lt;/b&gt;</code></strong> &lt;img src=x&gt;</span>",
  );
  expect(await render("__word__ or ``word``")).toBe("<span>__word__ or ``word``</span>");
  expect(await render("my_snake_case [docs](url)")).toBe("<span>my_snake_case [docs](url)</span>");
});

test("an Exercise lifts its first fenced starter into the editor and keeps the surrounding Markdown", () => {
  const prompt = [
    "Edit the [handler][docs].",
    "~~~~tsx",
    "const view = <button>Save</button>;",
    "~~~~",
    "Expected output:",
    "```text",
    "Saved",
    "```",
    "[docs]: https://example.org/",
  ].join("\r\n");
  const result = renderExercisePrompt(prompt, "Image:");
  expect(result.language).toBe("tsx");
  expect(result.code).toBe("const view = <button>Save</button>;");
  expect(result.before).toContain('href="https://example.org/"');
  expect(result.before).not.toContain("<pre");
  expect(result.after).toContain("Expected output:");
  expect(result.after).toContain('<code class="language-text">Saved');
});

test("structured Exercise fields override the fenced starter and language independently", () => {
  const source = "Read this example.\n\n```py\nprint(1)\n```";
  const task = (fields: { starterCode?: string; language?: string }) =>
    renderExercisePrompt(source, "Image:", fields);
  expect(task({ starterCode: "select 1", language: "sql" })).toMatchObject({
    code: "select 1",
    language: "sql",
    before: expect.stringContaining("print(1)"),
  });
  expect(task({ starterCode: "" })).toMatchObject({ code: "", language: "python" });
  expect(task({ language: "ts" })).toMatchObject({ code: "print(1)", language: "typescript" });
});

test("Exercise starters preserve explicit Node module extensions", () => {
  for (const language of ["mjs", "cjs", "mts", "cts"]) {
    expect(renderExercisePrompt("Edit the file.", "Image:", { language }).language).toBe(language);
  }
  expect(renderExercisePrompt("Edit the file.", "Image:", { language: "node" }).language).toBe(
    "javascript",
  );
});

test("an Exercise without a fence starts with an empty JavaScript editor", () => {
  expect(renderExercisePrompt("Try `answer()`.", "Image:")).toEqual({
    before: "<p>Try <code>answer()</code>.</p>\n",
    after: "",
    code: "",
    language: "javascript",
  });
});

test("an Exercise keeps a nested starter's list intact and unknown languages editable as text", () => {
  const result = renderExercisePrompt(
    "- Edit this:\n\n  ```rust\n  fn main() {}\n  ```\n\nThen explain.",
    "Image:",
  );
  expect(result.before).toContain("</li>\n</ul>");
  expect(result.before).not.toContain("<pre");
  expect(result.after).toContain("Then explain.");
  expect(result.code).toBe("fn main() {}");
  expect(result.language).toBe("text");
});

test("an unlabelled JSX starter and a TypeScript fence containing JSX select the JSX grammars", () => {
  const view = "return <Counter />;";
  for (const [info, language] of [
    ["", "jsx"],
    ["TS", "tsx"],
  ]) {
    expect(renderExercisePrompt("```" + info + "\n" + view + "\n```", "Image:").language).toBe(
      language,
    );
  }
});

test("the editor highlights its supported fence languages and opens other fences as plain text", async () => {
  const examples = {
    js: "const x = 1;",
    ts: "let x: number = 1;",
    jsx: "<Counter />",
    tsx: "const x: View = <Counter />;",
    html: "<b>count</b>",
    css: "b { color: red; }",
    py: "def count(): return 1",
    sql: "SELECT 1;",
    json: '{"count": 1}',
  };
  for (const [info, code] of Object.entries(examples)) {
    const prompt = renderExercisePrompt("```" + info + "\n" + code + "\n```", "Image:");
    const state = EditorState.create({
      doc: prompt.code,
      extensions: await editorLanguage(prompt.language),
    });
    const highlights: string[] = [];
    highlightTree(syntaxTree(state), classHighlighter, (from, to) =>
      highlights.push(state.sliceDoc(from, to)),
    );
    expect(highlights.length, info).toBeGreaterThan(0);
  }
  for (const info of ["go", "rust", "bash", "unknown"]) {
    const prompt = renderExercisePrompt("```" + info + "\nexample\n```", "Image:");
    expect(prompt.language).toBe("text");
    expect(await editorLanguage(prompt.language)).toEqual([]);
  }
});

test("Track Source labels show host and path while the link keeps its query and fragment", () => {
  const href = "https://www.react.dev/blog/react-v19/?lang=en#changes";
  expect(trackSourceLink(href)).toEqual({ label: "react.dev/blog/react-v19", href });
  expect(trackSourceLink("http://docs.example:8080/")).toEqual({
    label: "docs.example:8080",
    href: "http://docs.example:8080/",
  });
  for (const invalid of ["not a URL", "/relative", "ftp://docs.example/file"])
    expect(trackSourceLink(invalid)).toBeUndefined();
});

test("Video Blocks embed only exact YouTube video IDs on the privacy-enhanced host", () => {
  for (const url of [
    "https://youtu.be/8aGhZQkoFbQ",
    "https://youtube.com/shorts/8aGhZQkoFbQ",
    "https://www.youtube.com/watch?v=8aGhZQkoFbQ&t=20",
  ])
    expect(youtubeEmbed(url)).toBe("https://www.youtube-nocookie.com/embed/8aGhZQkoFbQ");
  for (const url of [
    "https://youtube.com.example/watch?v=8aGhZQkoFbQ",
    "https://youtu.be/short",
    "https://youtu.be/8aGhZQkoFbQ/extra",
    "https://youtube.com/watch?v=8aGhZQkoFbQx",
    "ftp://youtu.be/8aGhZQkoFbQ",
  ])
    expect(youtubeEmbed(url)).toBeUndefined();
});
test("Markdown images show escaped alt text as a safe outbound link", () => {
  const html = renderMarkdown(
    "![<diagram>](https://example.org/p.png) ![x](data:image/png;base64,AA) ![x](javascript:alert)",
    "Изображение:",
  );
  expect(html).toContain('href="https://example.org/p.png"');
  expect(html).toContain("Изображение: &lt;diagram&gt;");
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).toContain('target="_blank"');
  expect(html).not.toMatch(/<img|href="(?:javascript|data):/i);
});

test("Practice restores shuffled questions and options for grading and reveals feedback in display order", () => {
  const questions = [
    {
      lessonId: "b",
      blockId: "quiz",
      index: 0,
      prompt: "Second Lesson",
      code: { language: "js", source: "console.log(42)" },
      options: ["x", "y", "z"],
      optionOrder: [2, 0, 1],
      correctIndex: 0,
      explanation: "private",
    },
    {
      lessonId: "a",
      blockId: "quiz",
      index: 1,
      prompt: "Second question",
      options: ["x", "y", "z"],
      optionOrder: [2, 0, 1],
      correctIndex: 1,
      explanation: "private",
    },
    {
      lessonId: "a",
      blockId: "quiz",
      index: 0,
      prompt: "First question",
      options: ["x", "y", "z"],
      optionOrder: [2, 0, 1],
      correctIndex: 1,
      explanation: "private",
    },
  ];
  const before = practiceQuizProps(questions);
  expect(before).toEqual({
    questions: [
      {
        prompt: "Second Lesson",
        code: { language: "js", source: "console.log(42)" },
        options: ["z", "x", "y"],
      },
      { prompt: "Second question", options: ["z", "x", "y"] },
      { prompt: "First question", options: ["z", "x", "y"] },
    ],
    result: undefined,
  });
  expect(
    practiceSubmissions(
      questions,
      [{ choice: 1, confidence: "unsure" }, { unknown: true }, { choice: 2, confidence: "sure" }],
      [{ index: 0, variant: null, response: { choice: 0, confidence: "sure" } }],
    ),
  ).toEqual([
    {
      lessonId: "b",
      blockId: "quiz",
      answers: [{ choice: 0, confidence: "unsure" }],
      reasks: [{ questionIndex: 0, variant: null, response: { choice: 2, confidence: "sure" } }],
    },
    {
      lessonId: "a",
      blockId: "quiz",
      answers: [{ choice: 1, confidence: "sure" }, { unknown: true }],
    },
  ]);
  const submitted = practiceQuizProps(questions, [
    {
      lessonId: "a",
      blockId: "quiz",
      perQuestion: [true, null],
      questionResults: [{ confidence: "sure" }, {}],
      feedback: [
        { correctIndex: 1, explanation: "first on a" },
        { correctIndex: 1, explanation: "second on a" },
      ],
    },
    {
      lessonId: "b",
      blockId: "quiz",
      perQuestion: [true],
      questionResults: [{ confidence: "unsure" }],
      feedback: [
        { correctIndex: 0, explanation: "only b", optionFeedback: "Matching option on b" },
      ],
    },
  ]);
  expect(submitted.result).toEqual({
    perQuestion: [true, null, true],
    questionResults: [{ confidence: "unsure" }, {}, { confidence: "sure" }],
    feedback: [
      { correctIndex: 1, explanation: "only b", optionFeedback: "Matching option on b" },
      { correctIndex: 2, explanation: "second on a" },
      { correctIndex: 2, explanation: "first on a" },
    ],
  });
  expect(JSON.stringify(submitted.questions)).not.toMatch(/correctIndex|explanation|private/);
});

test("the Lesson Block projection drops keys, explanations and solutions from enriched Blocks", () => {
  const quiz = {
    id: "q",
    type: "quiz" as const,
    questions: [
      {
        prompt: "Choose",
        options: [{ text: "a" }, { text: "b" }],
        correctIndex: 1,
        explanation: "private",
      },
    ],
  };
  const exercise = {
    id: "e",
    type: "exercise" as const,
    prompt: "Build",
    hints: ["Start here"],
    solution: "private",
  };
  expect(publicLessonBlock(quiz)).toEqual({
    id: "q",
    type: "quiz",
    questions: [{ prompt: "Choose", options: ["a", "b"] }],
  });
  expect(publicLessonBlock(exercise)).toEqual({
    id: "e",
    type: "exercise",
    prompt: "Build",
    hints: ["Start here"],
  });
});

test("only the first eligible spelling in Lesson reading order opens each definition", () => {
  const terms = [
    { id: "call", term: "колбэк", aliases: ["колбэка", "callback"], definition: "Функция." },
    { id: "queue", term: "queue", definition: "An ordered collection." },
    { id: "task", term: "task queue", definition: "Pending tasks." },
  ];
  const blocks = [
    { type: "exercise", id: "work", prompt: "queue", solution: "callback" },
    {
      type: "quiz",
      id: "quiz",
      questions: [{ prompt: "Task queue?", options: ["queue", "callback"] }],
    },
    {
      type: "theory",
      id: "first",
      markdown: [
        "# колбэк",
        "[`callback`](https://example.org) ![колбэк](https://example.org/img)",
        "```js\nqueue\n```",
        "Колбэками **КОЛБЭКА**. Callback. TASK QUEUE. <i>x</i>",
      ].join("\n\n"),
    },
    { type: "code", id: "example", code: "queue", explanation: "Queue. queue. Колбэк." },
    { type: "callout", id: "again", markdown: "Callback. Queue." },
  ];
  const plan = lessonTermOccurrences(blocks, terms);
  expect([...plan.byBlock.keys()]).toEqual(["first", "example"]);
  const html = (id: string) =>
    renderTermProse(plan.byBlock.get(id)!, "Image", "entry-", (s) => "Define " + s);
  expect(html("first")).toContain("<strong><a ");
  expect(html("first")).toContain(">КОЛБЭКА</a>");
  expect(html("first")).toContain(">TASK QUEUE</a>");
  expect(html("first")).toContain("&lt;i&gt;x&lt;/i&gt;");
  expect(html("first").match(/data-term-id=/g)).toHaveLength(2);
  expect(html("example").match(/data-term-id=/g)).toHaveLength(1);
  expect(html("example")).toContain(">Queue</a>. queue.");
});

test("the first Term in inline code links to its definition inside one escaped code span", () => {
  const terms = ["AbortSignal", "queueMicrotask"].map((term) => ({
    id: term,
    term,
    definition: term,
  }));
  const markdown =
    "Use AbortSignal with `queueMicrotask(fn) /* <b> & AbortSignal */`. Then `queueMicrotask(fn)`.";
  const { byBlock } = lessonTermOccurrences([{ id: "intro", type: "theory", markdown }], terms);
  const html = renderTermProse(byBlock.get("intro")!, "Image", "entry-", (s) => "Define " + s);
  expect(html).toContain(
    '>AbortSignal</a> with <code><a href="#entry-queueMicrotask" data-term-id="queueMicrotask" role="button"',
  );
  expect(html).toContain(
    ">queueMicrotask</a>(fn) /* &lt;b&gt; &amp; AbortSignal */</code>. Then <code>queueMicrotask(fn)</code>",
  );
});

test("a definition inside angle brackets preserves the literal code around it", () => {
  const markdown = '`Cafe\u0301<Timer>("de\u0301lai")`';
  const terms = [
    { id: "cafe", term: "Café", definition: "A type." },
    { id: "timer", term: "Timer", definition: "A clock." },
  ];
  const { byBlock } = lessonTermOccurrences([{ id: "intro", type: "theory", markdown }], terms);
  const html = renderTermProse(byBlock.get("intro")!, "Image", "entry-", (s) => s);
  expect(html).toContain(">Cafe\u0301</a>&lt;<a ");
  expect(html).toContain(">Timer</a>&gt;(&quot;de\u0301lai&quot;)</code>");
});

test("visible word boundaries cross emphasis and literal markup never consumes a Term", () => {
  const terms = [{ id: "cb", term: "колбэк", aliases: ["callback"], definition: "A function." }];
  const blocks = [
    {
      id: "excluded",
      type: "theory",
      markdown: 'до**колбэк**ами и <span title="callback">текст</span>.',
    },
    {
      id: "diagram",
      type: "diagram",
      caption: "`callback` [callback](https://example.org) *CALLBACK*",
    },
  ];
  const plan = lessonTermOccurrences(blocks, terms);
  expect([...plan.byBlock.keys()]).toEqual(["diagram"]);
  const html = renderTermProse(plan.byBlock.get("diagram")!, "Image", "entry-", (s) => s);
  expect(html).toContain("`callback` [callback](https://example.org) *<a ");
  expect(html).toContain(">CALLBACK</a>*");
});

test("the longer Term wins even when the shorter phrase starts earlier", () => {
  const terms = ["event loop", "loop delay threshold"].map((term, i) => ({
    id: String(i),
    term,
    definition: "Measurement.",
  }));
  const { byBlock } = lessonTermOccurrences(
    [{ type: "theory", id: "a", markdown: "Event loop delay threshold. Event loop." }],
    terms,
  );
  const html = renderTermProse(byBlock.get("a")!, "", "entry-", (s) => s);
  expect(html).toMatch(/Event <a [^>]+>loop delay threshold<\/a>\. <a [^>]+>Event loop<\/a>/);
});

test("hyphenated Terms and regex punctuation are literal Unicode spellings", () => {
  const terms = ["min-heap", "C++", "O(n)"].map((term, i) => ({
    id: String(i),
    term,
    definition: "Definition.",
  }));
  const { seen } = lessonTermOccurrences(
    [{ type: "theory", id: "a", markdown: "A min-heap in C++ takes O(n) space." }],
    terms,
  );
  expect([...seen]).toEqual(["0", "1", "2"]);
});

test("the Exercise v2 reader renders a read-only Statement, escaped learner files and the goal in the outline", () => {
  const block = publicLessonBlock(exerciseV2);
  if (block.type !== "exercise" || !("statement" in block)) throw new Error("Missing Statement");
  const html = renderMarkdown(exerciseMarkdown(block), "Image:");
  for (const text of [
    "Practice addition.",
    "Increment a number.",
    "Return the result.",
    "2 → 3",
    "Use a pure function.",
    "Correct the increment.",
    "inc.js",
    "inc.test.js",
    "fixture.js",
    "export const inc = n =&gt; n",
  ])
    expect(html).toContain(text);
  expect(html).not.toContain("private-");
  expect(blockOutlineTitle(block, (_, args) => String(args?.title))).toBe("Increment a number.");
});

test("the .py Exercise file extension selects Python syntax highlighting", async () => {
  const state = EditorState.create({
    doc: "def answer(): return 42",
    extensions: await editorLanguage("py"),
  });
  expect(syntaxTree(state).topNode.firstChild?.name).toBe("FunctionDefinition");
});
