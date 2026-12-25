import {
  BlockPayload,
  blockUnionError,
  BlockUpdatePayload,
  BlockPatchSet,
  BlockPatchReplace,
  MAX_LESSON_BLOCK_OPS,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  TrackLanguage,
} from "@startodel/core";
import { codeExperimentsWritable } from "@startodel/db";
import { z } from "zod";
import { expectedRevision, lessonLookup, type Register, type UserData } from "./register";
import { checkOutput, OUTPUT_CHECK_MS } from "./expected-output";

const blockId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
const language = TrackLanguage.optional();
const dryRun = z.boolean().optional();
const failOnWarning = z.boolean().optional();
type LessonRow = NonNullable<Awaited<ReturnType<UserData["getLesson"]>>> & {
  translation?: string;
  results?: { index: number; op: string; blockId: string }[];
};
type PublishLesson = (
  row: LessonRow,
  options: {
    includeBlocks?: boolean;
    blockIds?: boolean;
    dryRun?: boolean;
    results?: boolean;
  },
) => Promise<Record<string, unknown> | undefined>;

const limits = `${MAX_LESSON_BLOCKS} Blocks, ${MAX_LESSON_TEXT_LENGTH} characters of learner-facing text, ${MAX_LESSON_CODE_LENGTH} characters of code or ${MAX_LESSON_CODE_BLOCKS} Code Blocks`;
export const quizWriting =
  "Ask about the Lesson’s evidence, for example which claim a passage supports. Only for a question about code, put its snippet in questions[i].code. Options are { text, feedback? }. A plain string option is shorthand for { text }. Put each wrong option’s misconception in its feedback. Keep explanation as the short reason the correct answer is right. Lesson Quizzes keep authored order. Practice shuffles questions and options, and each Re-ask keeps its shuffled option order. Never refer to an option by letter, number or position anywhere in Quiz text. Prompts, option text and feedback are single-line inline text: `code`, **bold**, *italic* or _italic_. Links, images, leading list markers, headings, blockquotes, HTML tags, fences and line breaks are rejected. Translate the prompt, option text and feedback. If present, a snippet inherits the original language and source. Aim for one Question Variant per question. Put up to three in variants, each with a different prompt or code snippet presenting a new example of the same idea. Preserve the options, correct answer and explanation. Translate variant prompts in authored order. Each variant inherits its original snippet or, when omitted, the primary snippet. Rewrite affected Quiz Translations after reordering original options or questions.";
export const exerciseWriting =
  "The Lesson stands alone. Keep optional practice in a fresh context separate. Use create_track_exercise with prerequisite Lesson ids in unlockedBy and reading in relatedLessons. Keep requirements, hints, Checks and solutions in that Track Exercise.";
export const lessonDiagnostics =
  "Dry runs include diagnostics grouped by trackId (null for an unattached Topic). Read issues for the proposed Lesson with the same codes and patch paths as check_track. With expectedRevision, diagnosticComparison compares the saved and proposed issues per Track in one preview. Check introduced and blocking first. termEvidence shows the exact name or alias marked in original prose, if any. Read changedQuestions (pair.changedQuestions for paired edits) for affectedAnswers. Run check_track after saving for cross-Lesson and Track checks.";
export const lessonCodeFields =
  "Code Block source (including comments), Quiz questions[i].code.source and variant snippets, and Comparison before and after for recognized code languages";
const experimentWriting = codeExperimentsWritable()
  ? "A runnable edit-code Block can include experiment with instructions and interpretation, each 1–1000 nonblank Markdown characters. Translate both. Retain both on replacement. Revise instructions when changing the program or explicitly clear with a patch set {experiment:null}."
  : "Code Block experiment writes are disabled during the reader rollout. Omit this field on new Blocks. Preserve existing experiments and use patch for unrelated edits.";
export const codeWriting =
  'For programming examples only, when the Runner supports the experiment, use runnable: true with runtime: "node-26" for JavaScript or TypeScript (javascript, typescript, js, mjs, cjs, ts, mts or cts) or "python-3.15" for Python (python or py, .py entry). Omit local instructions for runnable examples. If a Node comparison requires one libuv worker at startup, keep the group runnable: false and explain UV_THREADPOOL_SIZE, the exact launch command and the false to true edit in the next Callout and its Translations. See lessons-and-blocks. Set mode on each runnable Block or group. Use run-only for a fixed demonstration without input, edit-code for an editable copy with optional stdin, or predict-output for an unscored Prediction on read-only code with optional stdin. Only predict-output takes prediction, one plain-text output question (1 to 500 characters). In predict-output, Run reveals the lead and notes. Learners can skip the question. On runnable Blocks with fixed inputs, set expectedOutput to complete stdout including newlines (up to 65536 UTF-8 bytes). Omit it for nondeterministic output and in Translations. For an original, supply code or 2–8 ordered files {path, code, notes?} with unique relative paths and one matching entry. Limit each file to 12000 characters and the group to 50000. Use explanation for a one-sentence lead. Trace unfamiliar operations in ordered notes beside code, per file in groups. Each note is {line, text} or {from, to, text} with one-based inclusive lines ignoring a final newline and 1 to 500 characters of nonblank Markdown. Use at most 20 notes across the Block. Translate only title, prediction, explanation and note text. In Translations, repeat file paths and note anchors in order. Omit code (including files[i].code), language, entry, runnable, runtime and mode independently or copy each exactly from the proposed original. Keep the causal model visible in the Lesson feed. Code Notes support individual lines. ' +
  experimentWriting;
const preview = `For a teaching change, follow teaching-plan via read_guide and recheck the affected steps with check_teaching_plan. ${exerciseWriting} ${quizWriting} Pass expectedRevision from get_track_content to reject stale edits, including dry runs. Pass dryRun true to apply the edit and roll it back. For each insert, update or patch with expectedOutput, results include outputCheck with status match, mismatch (with diff) or not_verified. A nonzero exitCode is reported separately. Writes never run code. The preview reports charCount, textChars, codeChars, blockCount, codeBlockCount and any limit warnings, and the Lesson, its revision, updatedAt and Translations stay unchanged. charCount equals textChars. textChars counts learner-facing prose. codeChars counts ${lessonCodeFields}. A Code Block title, Prediction prompt, lead, notes and both experiment fields count once in textChars. Pass failOnWarning true to reject a dry run or write that crosses a size advisory threshold or increases a metric already above its limit. The limits are ${limits}. Other size warnings and Markdown warnings are advisory.`;

export function registerLessonBlocks(
  register: Register,
  data: UserData,
  written: (row: LessonRow) => Record<string, unknown>,
  publish: PublishLesson,
) {
  function lessonIdOf(ref: { lessonId?: string; id?: string }) {
    return ref.lessonId ?? ref.id!;
  }
  async function edit(
    args: {
      id?: string;
      lessonId?: string;
      language?: string;
      dryRun?: boolean;
      checkOutput?: boolean;
      includeBlocks?: boolean;
    },
    ops: Parameters<UserData["editLessonBlocks"]>[1],
  ) {
    const row = await data.editLessonBlocks(lessonIdOf(args), ops, args.language, {
      ...args,
      diagnostics: "ops" in args,
    });
    if (!row) return;
    const hasChecks = row.results.some((result) => result.outputBlock);
    const options = {
      includeBlocks: args.includeBlocks,
      blockIds: true,
      dryRun: args.dryRun,
      results: "ops" in args || hasChecks,
    };
    if (!hasChecks) return publish(row, options);
    const deadline = AbortSignal.timeout(OUTPUT_CHECK_MS);
    const results = [];
    for (const { outputBlock, ...result } of row.results) {
      const outputCheck = outputBlock && (await checkOutput(data.userId, outputBlock, deadline));
      results.push({ ...result, ...(outputCheck && { outputCheck }) });
    }
    return publish({ ...row, results }, options);
  }
  async function respond(row: LessonRow | undefined, dryRun?: boolean) {
    if (!row) return;
    if (dryRun) return publish(row, { dryRun: true, blockIds: true });
    return written(row);
  }
  register(
    "update_lesson_block",
    `Replace one Block in a Lesson identified by lessonId or id. Pass blockId from get_lesson and one block using the same schema as a Block in update_lesson. Block ids are immutable on update: the stored id stays blockId, so Quiz Attempts for that id still apply. Omit id on the block, or send the same blockId. A payload id that differs from blockId is rejected and the error names both ids. Other Blocks keep their order and content. Lesson Progress is unchanged. Pass language to store a Translation of the text only; code, structure and Quiz option order stay with the original. Keep identifiers and technical terms as in the original. Key the Block by its original Block id. The app never translates. A Block id that is not in the original, or a Quiz whose question or option count differs, is rejected and nothing is written. The original language, or no language, writes the original and increments its revision. A dry run returns the Lesson summary with blockIds and no Block content. A write returns the Lesson with its Blocks, its url and any Markdown or size warnings. ${preview} ${codeWriting} Prefer this for a small fix.`,
    lessonLookup.safeExtend({
      blockId,
      block: BlockUpdatePayload,
      language,
      expectedRevision,
      dryRun,
      failOnWarning,
    }),
    async (args) => {
      if (args.dryRun && args.block.type === "code")
        return edit(args, [{ op: "update", blockId: args.blockId, block: args.block }]);
      const row = await data.updateLessonBlock(
        lessonIdOf(args),
        args.blockId,
        args.block,
        args.language,
        args,
      );
      return respond(row, args.dryRun);
    },
  );
  register(
    "insert_lesson_block",
    `Insert one Block into a Lesson identified by lessonId or id. The block uses the same schema as a Block in update_lesson. Pass afterBlockId to place it immediately after that Block, or omit afterBlockId to insert it at the start. Omit the block id to assign one; a supplied id must be unique in the Lesson and is kept. Other Blocks keep their order and content. language, when set, must be the Lesson's original language. Change structure only on the original. A dry run returns the Lesson summary with blockIds and no Block content. A write returns the Lesson with its Blocks, its url and any Markdown or size warnings. ${preview} ${codeWriting}`,
    lessonLookup.safeExtend({
      block: BlockPayload,
      afterBlockId: blockId.optional(),
      language,
      expectedRevision,
      dryRun,
      failOnWarning,
    }),
    async (args) => {
      if (args.dryRun && args.block.type === "code")
        return edit(args, [{ op: "insert", afterBlockId: args.afterBlockId, block: args.block }]);
      const row = await data.insertLessonBlock(
        lessonIdOf(args),
        args.block,
        args.afterBlockId,
        args.language,
        args,
      );
      return respond(row, args.dryRun);
    },
  );
  register(
    "delete_lesson_block",
    `Delete one Block from a Lesson identified by lessonId or id and blockId. Other Blocks keep their order and content. Lesson Progress, the read time for the whole Lesson, is unchanged. Quiz Attempts for that blockId remain stored. A deleted Quiz no longer counts toward Mastery, and Mastery is not lowered. language, when set, must be the Lesson's original language. Change structure only on the original. A dry run returns the Lesson summary with blockIds and no Block content. A write returns the Lesson with its Blocks, its url and any Markdown or size warnings. ${preview}`,
    lessonLookup.safeExtend({ blockId, language, expectedRevision, dryRun, failOnWarning }),
    async (args) => {
      const row = await data.deleteLessonBlock(lessonIdOf(args), args.blockId, args.language, args);
      return respond(row, args.dryRun);
    },
  );
  const lessonBlockOp = z.union(
    [
      z.strictObject({ op: z.literal("update"), blockId, block: BlockUpdatePayload }),
      z.strictObject({
        op: z.literal("insert"),
        block: BlockPayload,
        afterBlockId: blockId.optional(),
      }),
      z.strictObject({ op: z.literal("delete"), blockId }),
      z.strictObject({ op: z.literal("move"), blockId, afterBlockId: blockId.optional() }),
      z.strictObject({ op: z.literal("patch"), blockId, set: BlockPatchSet }),
      z.strictObject({ op: z.literal("patch"), blockId, replace: BlockPatchReplace }),
    ],
    { error: blockUnionError },
  );
  register(
    "edit_lesson_blocks",
    `Apply up to ${MAX_LESSON_BLOCK_OPS} Block edits to one Lesson in order, in one transaction. Identify the Lesson by lessonId or id. Each op is update, insert, delete, move or patch. update, insert, delete and move use the same fields as update_lesson_block, insert_lesson_block, delete_lesson_block or move_lesson_block. update passes blockId and block. Block ids are immutable on update: omit id on the block, or send the same blockId. A payload id that differs from blockId is rejected. insert passes block and an optional afterBlockId. delete passes blockId. move passes blockId and an optional afterBlockId. Omit afterBlockId to insert or move at the start. patch passes blockId and either set or replace. replace takes path, find, with and optional count (default 1). It replaces every non-overlapping literal match only when the occurrence count is exact, otherwise the whole batch fails with the index, path and actual count. For a Quiz option, replace at questions[i].options[j] edits its text and keeps its feedback. set maps each path to a JSON value. Paths run in key order on a copy of the current Block, then the Block is validated with the same schema and limits as update. A path is a dotted name with bracket indexes, such as markdown or questions[1].options[2].text. For a Code Block it can be prediction, files[0].code or files[0].notes[1].text. id and type cannot change. An array index must already exist. Use update to add or remove questions or options. The result reports that blockId. Every op is checked before anything is written. If one fails, the Lesson is unchanged and the error names the zero-based index, for example Op 1, and an id mismatch names both ids. language writes Translations of learner-facing text for update and patch ops. A patch changes the presented text, including a Translation already stored. Keep code, identifiers and technical terms as in the original, and keep Quiz option order. Key each translated Block by its original Block id. The app never translates. insert, delete and move reject a language other than the Lesson's original language. Change structure only on the original. Returns a summary with ordered blockIds, per-op results, charCount, textChars, codeChars, its url, and the same Markdown or size warnings as update_lesson. It does not include Block content. Pass includeBlocks true for the full Blocks. Each result has the zero-based index, op and blockId. An insert reports the id that was assigned. A patch reports the same blockId. A dry run adds, on each result, that Block's textChars and codeChars before, after and delta, plus the Lesson textChars and codeChars before and after. A move or an unchanged Block has a delta of 0. ${lessonDiagnostics} Set checkOutput false to skip the separate Expected Output runs and omit outputCheck. An insert counts from 0. A delete counts down to 0. ${preview} ${codeWriting} Prefer this when several Blocks change, or when one field of a Block changes. Prefer the single-Block Tools to replace, insert, delete or move one whole Block.`,
    lessonLookup.safeExtend({
      ops: z.array(lessonBlockOp).min(1).max(MAX_LESSON_BLOCK_OPS),
      checkOutput: z.boolean().optional(),
      language,
      includeBlocks: z.boolean().optional(),
      expectedRevision,
      dryRun,
      failOnWarning,
    }),
    (args) => edit(args, args.ops),
  );
  register(
    "move_lesson_block",
    `Move one Block within a Lesson identified by lessonId or id and blockId. Pass afterBlockId to place it immediately after that Block, or omit afterBlockId to move it to the start. Moving a Block after itself leaves the order unchanged. The Block id and content stay the same, so Quiz Attempts still apply. Other Blocks keep their relative order. Lesson Progress is unchanged. language, when set, must be the Lesson's original language. Change structure only on the original. A dry run returns the Lesson summary with blockIds and no Block content. A write returns the Lesson with its Blocks, its url and any Markdown or size warnings. ${preview}`,
    lessonLookup.safeExtend({
      blockId,
      afterBlockId: blockId.optional(),
      language,
      expectedRevision,
      dryRun,
      failOnWarning,
    }),
    async (args) => {
      const row = await data.moveLessonBlock(
        lessonIdOf(args),
        args.blockId,
        args.afterBlockId,
        args.language,
        args,
      );
      return respond(row, args.dryRun);
    },
  );
}
