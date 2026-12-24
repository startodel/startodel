import { expect, test } from "vite-plus/test";
import { z } from "zod";
import {
  Block,
  BlockInput,
  BlockUpdatePayload,
  LessonBlockUpdates,
  LessonBlocks,
  lessonSizeMetrics,
  prepareLessonBlocks,
  ReadableBlock,
  prepareLessonTerms,
  QuizOptionsInput,
  publicLessonBlock,
  TopicSlug,
  TrackAudience,
  TopicObjectives,
  TrackLookup,
  TopicLookup,
  TrackSources,
  TrackLanguage,
  ProfileQuestionnaire,
} from "@startodel/core";

const question = {
  prompt: "Which?",
  options: [{ text: "first" }, { text: "second" }],
  correctIndex: 1,
};
test("a Quiz accepts one to ten questions with zero-based indices into their own options", () => {
  const accepts = (length: number, correctIndex: number) =>
    Block.safeParse({
      type: "quiz",
      id: "practice",
      questions: Array.from({ length }, () => ({ ...question, correctIndex })),
    }).success;
  for (let length = 1; length <= 10; length++) expect(accepts(length, 1)).toBe(true);
  expect(accepts(1, 0)).toBe(true);
  expect(accepts(0, 0)).toBe(false);
  expect(accepts(11, 0)).toBe(false);
  expect(accepts(1, -1)).toBe(false);
  expect(accepts(1, 2)).toBe(false);
});

test("a Quiz question carries a Code Block snippet separately from its inline prose", () => {
  const code = { language: "js", source: "const n = 2;\nconsole.log(n);" };
  const question = {
    prompt: "What will `n` print?",
    options: [{ text: "`2`" }, { text: "3" }],
    correctIndex: 0,
  };
  const quiz = (fields: object) => ({
    type: "quiz",
    id: "output",
    questions: [{ ...question, ...fields }],
  });
  const block = Block.parse(quiz({ code }));
  expect(publicLessonBlock(block)).toMatchObject({
    questions: [{ code, prompt: question.prompt }],
  });
  expect(lessonSizeMetrics([block])).toMatchObject({
    codeChars: code.source.length,
    textChars: 24,
    blocks: 1,
    codeBlocks: 0,
  });
  for (const invalid of [{ source: "x" }, { language: "", source: "x" }, { language: "js" }])
    expect(BlockInput.safeParse(quiz({ code: invalid })).success).toBe(false);
  for (const invalid of [
    { prompt: "```js" },
    { options: [{ text: "a```" }, { text: "b" }] },
    ...["\n", "\r", "\r\n", "\u2028", "\u2029"].map((eol) => ({
      options: [{ text: "a" + eol + "b" }, { text: "c" }],
    })),
  ])
    expect(BlockInput.safeParse(quiz(invalid)).success).toBe(false);
});

test("Quiz writes locate unsupported markup in prompts and individual options", () => {
  for (const text of [
    "[docs](https://example.org)",
    "[see `docs`](two words)",
    "[docs][guide]",
    "[guide]: https://example.org",
    "![alt](image.png)",
    "- first",
    "* first",
    "1. first",
    "  ## Heading",
    "> quote",
    "Use <b class='x'>bold</b>",
    "line\nbreak",
    "a\rb",
    "a\u2028b",
    "a\u2029b",
    "__bold__",
    "~~removed~~",
    "``code``",
    "```js",
  ]) {
    for (const [field, invalid] of [
      ["prompt", { ...question, prompt: text }],
      ["options[1].text", { ...question, options: [{ text: "first" }, { text }] }],
    ] as const) {
      const blocks = [{ type: "quiz", id: "output", questions: [question, invalid] }];
      let message = "";
      try {
        prepareLessonBlocks(blocks, "lesson-2");
      } catch (error) {
        message = String(error);
      }
      for (const location of [
        "lessonId lesson-2",
        "blockId output",
        "questionIndex 1",
        `patchPath questions[1].${field}`,
      ])
        expect(message, text).toContain(location);
      if (field === "prompt") expect(message).not.toContain("optionIndex");
      else expect(message).toContain("optionIndex 1");
    }
  }
  expect(
    BlockInput.safeParse({
      type: "quiz",
      questions: [
        {
          ...question,
          prompt: "Which **operation** is *fast* or _slow_?",
          options: [
            { text: "`<b>**literal**</b>`" },
            { text: "`[link](url)`" },
            { text: "a < b and my_snake_case" },
          ],
        },
      ],
    }).success,
  ).toBe(true);
});

test.each([
  ["theory", { markdown: "Text" }, { markdown: "" }],
  [
    "code",
    { language: "ts", code: "true", explanation: "A boolean" },
    { language: "", code: "true" },
  ],
  ["callout", { variant: "tip", markdown: "Try this" }, { variant: "warn", markdown: "Warning" }],
  ["link", { title: "Docs", url: "http://example.org" }, { title: "Docs", url: "file:///etc" }],
  [
    "video",
    { title: "Talk", url: "https://www.youtube.com/watch?v=abc" },
    { title: "Talk", url: "https://youtube.com.example/watch?v=abc" },
  ],
  ["quiz", { questions: [question] }, { questions: [{ ...question, correctIndex: 2 }] }],
])("validates %s Blocks", (type, valid, invalid) => {
  expect(Block.safeParse({ id: "one", type, ...valid }).success).toBe(true);
  const titled = Block.parse({ id: "one", type, ...valid, title: "Timer callbacks" });
  expect(publicLessonBlock(titled)).toMatchObject({ title: "Timer callbacks" });
  expect(Block.safeParse({ id: "one", type, ...invalid }).success).toBe(false);
});

test("recognizes only the supported YouTube video URLs", () => {
  const valid = [
    "https://youtu.be/abc",
    "https://youtube.com/shorts/abc",
    "https://youtube.com/watch?v=abc",
  ];
  const invalid = [
    "https://example.org/watch?v=abc",
    "https://youtube.com/watch?v=",
    "https://youtu.be/",
    "https://youtube.com/channel/abc",
    "invalid",
  ];
  const accepts = (url: string) =>
    Block.safeParse({ type: "video", id: "v", title: "Video", url }).success;
  expect(valid.every(accepts)).toBe(true);
  expect(invalid.some(accepts)).toBe(false);
});

test("bounds the ordered Lesson Blocks and requires unique stable ids", () => {
  const block = { type: "theory", id: "A_1-b", markdown: "Text" };
  expect(LessonBlocks.safeParse([block, block]).success).toBe(false);
  expect(LessonBlocks.safeParse([{ ...block, id: "x/y" }]).success).toBe(false);
  expect(LessonBlocks.safeParse([{ type: "theory", markdown: "Text" }]).success).toBe(false);
  expect(
    LessonBlocks.safeParse(Array.from({ length: 201 }, (_, i) => ({ ...block, id: String(i) })))
      .success,
  ).toBe(false);
});

test("a write keeps supplied Block ids and assigns ids that were omitted", () => {
  const kept = { type: "code" as const, id: "sample", language: "js", code: "1" };
  const prepared = prepareLessonBlocks([
    { type: "theory", markdown: "Hello" },
    kept,
    { type: "callout", variant: "tip", markdown: "Watch this" },
  ]);
  expect(prepared[1]).toEqual(kept);
  expect(prepared.map((block) => block.id)).toEqual([
    expect.stringMatching(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/),
    "sample",
    expect.stringMatching(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/),
  ]);
  expect(new Set(prepared.map((block) => block.id)).size).toBe(3);
  expect(BlockInput.safeParse({ type: "theory", markdown: "Hello" }).success).toBe(true);
  expect(Block.safeParse({ type: "theory", markdown: "Hello" }).success).toBe(false);
  expect(() => prepareLessonBlocks([kept, { ...kept }])).toThrow(/unique/i);
  expect(() =>
    prepareLessonBlocks(Array.from({ length: 201 }, () => ({ type: "theory", markdown: "X" }))),
  ).toThrow();
});

test("Track and Topic lookups require exactly one valid ID or slug", () => {
  const id = "7b11ba8d-c0ff-43ba-a02d-c6753fc22222";
  for (const lookup of [TrackLookup, TopicLookup]) {
    expect(lookup.parse({ id })).toEqual({ id });
    expect(lookup.parse({ slug: "runtime" })).toEqual({ slug: "runtime" });
    for (const input of [{}, { id: "runtime" }, { id, slug: "runtime" }, { id, ownerId: id }])
      expect(lookup.safeParse(input).success).toBe(false);
  }
  expect(TopicLookup.safeParse({ slug: "js/tasks" }).success).toBe(true);
  expect(TrackLookup.safeParse({ slug: "js/tasks" }).success).toBe(false);
});

test("validates catalog slugs, repository and documentation links, and experience", () => {
  expect(TopicSlug.parse("react/use-transition")).toBe("react/use-transition");
  for (const slug of ["React", "x//y", "x-", "x".repeat(121)])
    expect(TopicSlug.safeParse(slug).success).toBe(false);
  expect(
    TrackSources.parse({ repo: "https://github.com/startodel/startodel", docs: [] }),
  ).toBeDefined();
  for (const repo of [
    "http://github.com/o/r",
    "https://github.com/o/r/issues",
    "https://github.com.example/o/r",
  ])
    expect(TrackSources.safeParse({ repo }).success).toBe(false);
  expect(TrackSources.safeParse({ docs: Array(21).fill("https://example.org") }).success).toBe(
    false,
  );
  expect(ProfileQuestionnaire.shape.yearsOfExperience.safeParse(61).success).toBe(false);
});

test("Track language accepts lowercase language tags and rejects malformed or freeform input", () => {
  for (const tag of ["en", "ru", "pt-br", "zh-hant-tw", "fil"])
    expect(TrackLanguage.parse(tag)).toBe(tag);
  for (const tag of [
    "EN",
    "",
    "English",
    "english",
    "pt-BR",
    " en",
    "en_US",
    "en--us",
    "en/ru",
    "en-u",
    "en\n",
  ])
    expect(TrackLanguage.safeParse(tag).success, tag).toBe(false);
});

test("Comparison Blocks preserve each version and label mode in the public Lesson", () => {
  const comparison = {
    id: "change",
    type: "comparison",
    before: "  old()",
    after: "  new()",
    language: "js",
    labels: "before-after",
    explanation: "Use the new API.",
  };
  for (const labels of ["before-after", "bad-good"]) {
    const block = { ...comparison, labels };
    expect(publicLessonBlock(Block.parse(block))).toEqual(block);
  }
  for (const fields of [
    { before: " " },
    { after: "" },
    { before: "a".repeat(12001) },
    { after: Array(201).fill("x").join("\r") },
    { labels: "left-right" },
    { language: " " },
    { language: "a".repeat(101) },
    { explanation: "x".repeat(1001) },
    { extra: true },
  ])
    expect(Block.safeParse({ ...comparison, ...fields }).success).toBe(false);
});

test("parallel passages have optional bounded titles and need no revision labels", () => {
  const pair = {
    type: "comparison",
    id: "records",
    before: "Listed",
    after: "Deferred",
    language: "text",
  };
  for (const fields of [
    {},
    { beforeTitle: "Agenda" },
    { beforeTitle: "Agenda", afterTitle: "Minutes" },
  ]) {
    const block = { ...pair, ...fields };
    expect(publicLessonBlock(Block.parse(block))).toEqual(block);
  }
  for (const fields of [{ beforeTitle: " " }, { afterTitle: "x".repeat(121) }])
    expect(Block.safeParse({ ...pair, ...fields }).success).toBe(false);
});

test("Diagram Blocks require bounded Mermaid source, a title and a readable text alternative", () => {
  const diagram = {
    type: "diagram",
    id: "flow",
    title: "A job",
    caption: "The worker runs each queued job.",
    source: "flowchart LR\n  Queue --> Worker",
  };
  expect(publicLessonBlock(Block.parse(diagram))).toEqual(diagram);
  for (const fields of [
    { title: " " },
    { title: "t".repeat(121) },
    { caption: "\n" },
    { caption: "c".repeat(1001) },
    { source: "" },
    { source: "x".repeat(4001) },
    { source: "<svg/>" },
    { source: "---\nconfig: {}\n---\nflowchart LR" },
    { source: "%%{init: {}}%%\nflowchart LR" },
    { svg: "<svg/>" },
  ])
    expect(Block.safeParse({ ...diagram, ...fields }).success).toBe(false);
});

test("a Lesson assigns stable Term ids and validates the whole glossary", () => {
  const term = { term: "Колбэк", aliases: ["callback"], definition: "Функция обратного вызова." };
  const [stored] = prepareLessonTerms([term]);
  expect(stored?.id).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  expect(prepareLessonTerms([{ ...term, definition: "Updated" }], [stored!])[0]?.id).toBe(
    stored?.id,
  );
  expect(prepareLessonTerms([{ ...stored, term: "Callback", definition: "Renamed" }])[0]?.id).toBe(
    stored?.id,
  );
  for (const invalid of [
    [term, { ...term, term: "колбэк" }],
    [
      { ...term, id: "a" },
      { ...term, term: "Other", id: "a" },
    ],
    [{ ...term, id: "not valid" }],
    [{ ...term, term: "x".repeat(81) }],
    [{ ...term, definition: " " }],
    [{ ...term, definition: "x".repeat(401) }],
    [{ ...term, aliases: ["x".repeat(81)] }],
    [{ ...term, aliases: Array(9).fill("a") }],
    Array.from({ length: 21 }, (_, i) => ({ ...term, term: String(i) })),
  ])
    expect(() => prepareLessonTerms(invalid)).toThrow();
});

test("Question Variants are distinct wordings of the same options", () => {
  const code = { language: "js", source: "print(2)" };
  const question = {
    prompt: "What prints?",
    code,
    options: [{ text: "1" }, { text: "2" }],
    correctIndex: 1,
  };
  const quiz = (variants: unknown[]) => ({
    type: "quiz",
    id: "q",
    questions: [{ ...question, variants }],
  });
  expect(
    Block.parse(
      quiz([{ prompt: "Which value appears?" }, { code: { ...code, source: "print(1+1)" } }]),
    ).type,
  ).toBe("quiz");
  for (const variants of [
    [{}],
    [{ prompt: question.prompt }],
    [{ code }],
    [{ prompt: "X" }, { prompt: "X", code }],
    [{ prompt: "X", options: [{ text: "x" }] }],
    [{ prompt: "A\nB" }],
    [{ code: { source: "x" } }],
    ["A", "B", "C", "D"].map((prompt) => ({ prompt })),
  ])
    expect(Block.safeParse(quiz(variants)).success).toBe(false);
  expect(
    publicLessonBlock(Block.parse(quiz([{ prompt: "Which value appears?" }]))),
  ).not.toHaveProperty("questions.0.variants");
});

test("Quiz writes expand string options while stored and readable Blocks require objects", () => {
  const option = { text: "One", feedback: "A pair has two items." };
  const input = {
    type: "quiz",
    id: "count",
    questions: [{ ...question, options: [option, "Two"] }],
  };
  expect(prepareLessonBlocks([input])).toEqual([
    { ...input, questions: [{ ...question, options: [option, { text: "Two" }] }] },
  ]);
  expect(Block.safeParse(input).success).toBe(false);
  expect(ReadableBlock.safeParse(input).success).toBe(false);
  expect(QuizOptionsInput.toJSONSchema({ io: "input" }).items).toMatchObject({
    type: "object",
    properties: { text: { type: "string" }, feedback: { type: "string" } },
    required: ["text"],
  });
});

test("authored options keep their inline feedback and validate it at the option path", () => {
  const block = {
    type: "quiz",
    id: "q",
    questions: [
      {
        prompt: "Which value?",
        correctIndex: 1,
        options: [
          { text: "Old value", feedback: "The assignment **replaced** it." },
          { text: "New value" },
        ],
      },
    ],
  };
  expect(Block.parse(block)).toEqual(block);
  block.questions[0]!.options[0]!.feedback = "Two\nlines";
  expect(Block.safeParse(block).error?.issues[0]?.path).toEqual([
    "questions",
    0,
    "options",
    0,
    "feedback",
  ]);
});

test("a Lesson Translation names omitted immutable Block fields", () => {
  const opening = Array.from({ length: 9 }, (_, index) => ({
    type: "theory",
    id: "t" + index,
    markdown: "Idea " + index + ".",
  }));
  const link = {
    id: "docs",
    type: "link",
    url: "https://example.com/docs",
    title: "Документация",
  };
  const callout = {
    id: "careful",
    type: "callout",
    variant: "tip",
    markdown: "Проверьте край.",
  };
  const shape = z.object({
    blocks: LessonBlockUpdates,
    language: z.string(),
    dryRun: z.boolean(),
  });
  const paths = (blocks: unknown[]) => {
    const result = shape.safeParse({ language: "en", dryRun: true, blocks });
    expect(result.success).toBe(false);
    if (result.success) return "";
    return result.error.issues.map((issue) => issue.path.join(".")).join(", ");
  };
  const translated = [...opening, link, callout];
  const without = (blocks: Record<string, unknown>[], index: number, field: string) =>
    blocks.map((block, i) => {
      if (i !== index) return block;
      const copy = { ...block };
      delete copy[field];
      return copy;
    });
  expect(paths(without(translated, 9, "url"))).toBe("blocks.9.url");
  expect(paths(without(translated, 10, "variant"))).toBe("blocks.10.variant");
  expect(paths(without(without(translated, 9, "url"), 10, "variant"))).toBe(
    "blocks.9.url, blocks.10.variant",
  );
  expect(shape.safeParse({ language: "en", dryRun: true, blocks: translated }).success).toBe(true);
  expect(BlockUpdatePayload.safeParse({ type: "code", title: "Two files" }).success).toBe(true);
  const notes = LessonBlockUpdates.safeParse([
    {
      type: "code",
      id: "demo",
      language: "js",
      code: "const a = 1\n",
      notes: [{ line: 2, text: "Missing" }],
    },
  ]);
  expect(notes.success).toBe(false);
  if (!notes.success) expect(notes.error.issues[0]?.message).toContain("notes[0].line");
});

test("Track Audience and Topic Objectives validate single lines and preserve authored markers", () => {
  expect(TrackAudience.parse("  For beginners. ")).toBe("For beginners.");
  for (const empty of ["", "  ", null]) expect(TrackAudience.parse(empty)).toBeNull();
  expect(TrackAudience.parse(undefined)).toBeUndefined();
  for (const bad of ["line\nbreak", "\rleading", "trailing\n", "a".repeat(301)])
    expect(TrackAudience.safeParse(bad).success).toBe(false);
  expect(TopicObjectives.parse(["  - Keep the marker  "])).toEqual(["- Keep the marker"]);
  expect(TopicObjectives.parse([])).toEqual([]);
  expect(TopicObjectives.parse(Array(8).fill("a".repeat(160)))).toHaveLength(8);
  for (const bad of [[""], [" "], ["a".repeat(161)], ["x\r"], ["\ny"], Array(9).fill("x")])
    expect(TopicObjectives.safeParse(bad).success).toBe(false);
});

test("a Board Block takes just the public version ID and inline teaching text", () => {
  const block = {
    type: "board" as const,
    id: "setup",
    versionId: "77feb3a7-bc76-458a-91f7-f2d77f562676",
    title: "Check the runtime",
    caption: "Compare the selected runtime with the terminal output.",
  };
  expect(Block.parse({ ...block, versionId: block.versionId.toUpperCase() })).toEqual(block);
  for (const patch of [
    { versionId: undefined },
    { versionId: "/b/" + block.versionId },
    { versionId: "77feb3a7-bc76-758a-91f7-f2d77f562676" },
    { title: " " },
    { caption: " " },
    { caption: "x".repeat(1001) },
    { boardId: block.versionId },
    { revision: 1 },
    { url: "https://example.com" },
    { snapshot: {} },
  ]) {
    expect(BlockInput.safeParse({ ...block, ...patch }).success).toBe(false);
    expect(BlockUpdatePayload.safeParse({ ...block, ...patch }).success).toBe(false);
  }
  expect(lessonSizeMetrics([block])).toMatchObject({
    blocks: 1,
    codeBlocks: 0,
    textChars: block.title.length + block.caption.length,
    codeChars: 0,
  });
  const untrusted = { ...block, presenterNote: "private", evidence: { source: "hidden" } };
  expect(publicLessonBlock(untrusted)).toEqual(block);
});
