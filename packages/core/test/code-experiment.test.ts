import { expect, test } from "vite-plus/test";
import {
  Block,
  BlockUpdatePayload,
  ReadableBlock,
  applyLessonTranslation,
  blockHash,
  codeOutputVerificationHash,
  lessonCharCounts,
  lessonLanguageStatus,
  overlayPublicBlocks,
  projectReviewLesson,
  publicLessonBlock,
  validateBlockTranslation,
} from "@startodel/core";

const legacy = {
  type: "code",
  id: "sample",
  language: "js",
  runnable: true,
  runtime: "node-26",
  mode: "edit-code",
  code: "console.log(60)",
  expectedOutput: "60\n",
  explanation: "Observe.",
};
const experiment = {
  instructions: "Change **60** to 0.",
  interpretation: "The displayed value follows the argument.",
};
const ru = {
  instructions: "Замените **60** на 0.",
  interpretation: "Вывод повторяет значение аргумента.",
};
const rich = Block.parse({ ...legacy, experiment });
const lesson = {
  id: "lesson",
  topicId: "topic",
  position: 0,
  language: "en",
  title: "Values",
  revision: 1,
  summary: null,
  terms: [],
  blocks: [rich],
};

test("an experiment adds two bounded text fields without changing legacy content or Runner identity", () => {
  const plain = Block.parse(legacy);
  expect(plain).toStrictEqual(legacy);
  expect(ReadableBlock.parse(plain)).toStrictEqual(plain);
  // Pinned before adding the optional field.
  expect(blockHash(plain)).toBe("e8eff8b87271b2c8ebf9336382fdbeb646a3fb114a1f9634850e8bf411e6774e");
  if (plain.type !== "code" || rich.type !== "code") throw new Error("Expected Code Blocks");
  expect(codeOutputVerificationHash(rich)).toBe(codeOutputVerificationHash(plain));
  expect(lessonCharCounts([rich])).toEqual({
    codeChars: legacy.code.length,
    textChars:
      legacy.explanation.length + experiment.instructions.length + experiment.interpretation.length,
  });
  for (const field of ["instructions", "interpretation"]) {
    const changed = (text: string) => ({ ...rich, experiment: { ...experiment, [field]: text } });
    expect(blockHash(Block.parse(changed("a".repeat(1000))))).not.toBe(blockHash(rich));
    expect(blockHash(plain)).not.toBe(blockHash(rich));
    for (const bad of ["", " \n", "a".repeat(1001)])
      expect(Block.safeParse(changed(bad)).success).toBe(false);
  }
  for (const patch of [
    { experiment: null },
    { experiment: { instructions: "Try." } },
    { experiment: { ...experiment, score: 1 } },
    { mode: "run-only" },
    { mode: "predict-output" },
    { prediction: "What prints?" },
    { mode: undefined, runnable: false, runtime: undefined, expectedOutput: undefined },
  ])
    expect(Block.safeParse({ ...rich, ...patch }).success).toBe(false);
  const publicBlock = publicLessonBlock(rich);
  expect(publicBlock).toMatchObject({ experiment });
  expect(publicBlock).not.toHaveProperty("expectedOutput");
  expect(publicLessonBlock(plain)).not.toHaveProperty("experiment");
});

test("both experiment fields share the complete source hash in author, public and review reads", () => {
  const input = BlockUpdatePayload.parse({
    id: "sample",
    type: "code",
    language: "js",
    runtime: "node-26",
    experiment: ru,
    explanation: "Наблюдайте.",
  });
  expect(() => validateBlockTranslation(Block.parse(legacy), input)).toThrow(
    /cannot add an experiment/,
  );
  const translated = validateBlockTranslation(rich, input);
  expect(translated).toEqual({
    type: "code",
    experiment: ru,
    explanation: "Наблюдайте.",
    sourceHash: blockHash(rich),
  });
  const row = { language: "ru", sourceRevision: 1, title: "Числа", blocks: { sample: translated } };
  expect(lessonLanguageStatus(lesson, "ru", row).missingFields).toBeUndefined();
  const view = projectReviewLesson(lesson, "ru", row);
  expect(view.reading.blocks[0]?.fields).toMatchObject({
    "experiment.instructions": "Замените 60 на 0.",
  });
  expect(JSON.stringify(view)).not.toContain(ru.interpretation);
  if (rich.type !== "code") throw new Error("Expected Code Block");
  const available = overlayPublicBlocks([rich], row.blocks, true);
  expect(available[0]).toMatchObject({ experiment: ru });
  expect(available[0]).not.toHaveProperty("expectedOutput");
  for (const [block, overlay] of [
    [Block.parse({ ...rich, code: "console.log(30)" }), translated],
    [Block.parse({ ...rich, expectedOutput: "changed" }), translated],
    [
      Block.parse({ ...rich, experiment: { ...experiment, instructions: "New action." } }),
      translated,
    ],
    [rich, { ...translated, sourceHash: undefined }],
    [rich, { ...translated, experiment: undefined }],
    [rich, { ...translated, experiment: { ...ru, interpretation: " " } }],
  ] as const) {
    const blocks = { sample: overlay };
    const source = { ...lesson, blocks: [block] };
    if (block.type !== "code") throw new Error("Expected a Code Block");
    for (const read of [applyLessonTranslation, overlayPublicBlocks])
      expect(read([block], blocks, true)[0]).toMatchObject({
        experiment: block.experiment,
      });
    const missing = lessonLanguageStatus(source, "ru", { ...row, blocks }).missingFields;
    for (const field of ["instructions", "interpretation"])
      expect(missing).toContainEqual({ blockId: "sample", patchPath: "experiment." + field });
    const review = projectReviewLesson(source, "ru", { ...row, blocks });
    expect(review.source.fallbacks.some((key) => key.endsWith(".experiment.instructions"))).toBe(
      true,
    );
    expect(JSON.stringify(review)).not.toContain(ru.interpretation);
  }
});
