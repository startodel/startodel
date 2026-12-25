import {
  guardCodeExperiments,
  guardTranslatedExperiments,
  guardExperimentDeletion,
} from "./code-experiments.ts";
import { validateBoardPins } from "./board-publications.ts";
import { assertProgressDeletion, type DeleteProgressOptions } from "./delete-progress.ts";
import { linkedExerciseList } from "./linked-exercises.ts";
import { loadLessonPreview, type PreviousOverlay } from "./lesson-preview.ts";
import {
  readableLesson,
  readableTopic,
  learnerTopic,
  anchorIdForSlug,
  enrolledTrack,
  readableTrack,
} from "./enrollment.ts";
import {
  effectiveReadAt,
  topicCompletedSql,
  trackStudyTopics,
  unmetLessonSources,
} from "./catalog.ts";
import { enrollLevelOneReviews } from "./mastery.ts";
import { questionsAtRisk, countQuestionAnswers } from "./question-answers.ts";
import { firstReadExerciseCandidate } from "./track-exercise-practice.ts";
import { rankedTrackTopics } from "./track-order.ts";
import {
  applyBlockPatch,
  parsePatchPath,
  applyBlockReplacement,
  applyLessonTranslation,
  assertOriginalLanguage,
  assertTranslationLanguage,
  canonicalHash,
  blockCharChange,
  immutableBlockIdError,
  Block,
  BlockInput,
  LessonBlocks,
  AnswerSource,
  QuizAnswers,
  QuizReasks,
  checkQuizResponse,
  quizAnswerFeedback,
  StaleLessonQuiz,
  resolveReadingLanguage,
  type QuizResponse,
  quizAnswersMessage,
  MAX_LESSON_BLOCK_OPS,
  lessonCharCounts,
  lessonLanguageStatus,
  lessonMastery,
  quizAttemptPassed,
  trackNextAction,
  lessonSizeMetrics,
  lessonSizeWarnings,
  prepareLessonBlocks,
  prepareLessonTerms,
  validateTermTranslation,
  type LessonTermInputs,
  parseLessonWrite,
  TrackLanguage,
  validateBlockTranslation,
  validateLessonTranslation,
  withoutExpectedOutput,
  type BlockPatchSet,
  type BlockPatchReplace,
  type LessonCharChange,
  type LessonTranslationBlocks,
  type TranslatedBlock,
} from "@startodel/core";
import {
  checkRevision,
  contentWrite,
  previewVersion,
  type ContentWriteOptions,
} from "./content-write.ts";
import { readingForUser } from "./reading.ts";
import {
  lessonReading,
  lessonTranslationHash,
  presentLessons,
  saveLessonTranslation,
} from "./translations.ts";
import { and, desc, eq, inArray, max, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  lockSubmission,
  ownedId,
  quizAttemptColumns,
  visibleTo,
  referencedRow,
  type Transaction,
} from "./owned.ts";
import {
  lessons,
  lessonProgress,
  lessonTranslations,
  quizAttempts,
  quizReasks,
  topicEdges,
  topicMastery,
  topicOpens,
  topics,
  trackTopics,
  tracks,
} from "./schema.ts";

type LessonInput = {
  title: string;
  summary?: string | null;
  position?: number;
  blocks?: unknown;
  terms?: LessonTermInputs;
  language?: string;
  revision?: number;
};

type PairedTranslation = {
  language: string;
  title: string;
  summary?: string | null;
  blocks: unknown[];
  terms?: LessonTermInputs;
  expectedHash?: string;
};

function originalHash({ title, summary, blocks, terms }: typeof lessons.$inferSelect) {
  return canonicalHash({ title, summary, blocks, terms });
}

function preparePair(
  current: typeof lessons.$inferSelect,
  patch: Partial<LessonInput>,
  translation: PairedTranslation,
) {
  // Generated ids would differ between preview and apply, even for shared code.
  if (
    (Array.isArray(patch.blocks) && patch.blocks.some((block) => !block?.id)) ||
    patch.terms?.some((term) => !term.id)
  )
    throw new RangeError("Supply stable original Block and Term ids for a paired Lesson edit.");
  const fields = lessonFields(patch, current);
  const proposed = {
    ...current,
    title: fields.title ?? current.title,
    summary: fields.summary === undefined ? current.summary : fields.summary,
    blocks: fields.blocks ?? current.blocks,
    terms: fields.terms ?? current.terms,
  };
  const sourceHash = originalHash(proposed);
  if (sourceHash !== originalHash(current)) proposed.revision++;
  const language = assertTranslationLanguage(current.language, translation.language);
  const overlay = {
    language,
    sourceRevision: proposed.revision,
    title: translation.title,
    summary: translation.summary ?? null,
    blocks: validateLessonTranslation(proposed.blocks, translation.blocks, current.id),
    terms: validateTermTranslation(proposed.terms, translation.terms ?? []),
  };
  const coverage = lessonLanguageStatus(proposed, language, overlay);
  const field = coverage.missingFields?.[0];
  if (field)
    throw new RangeError(
      `Missing Translation for ${field.blockId ? field.blockId + "." : ""}${field.patchPath}`,
    );
  if (coverage.untranslatedTermIds?.length)
    throw new RangeError(`Missing Translation for Term ${coverage.untranslatedTermIds[0]}`);
  return { proposed, sourceHash, overlay, status: coverage.status };
}

// The forward comparison identifies old answers at risk. The reverse one also
// includes newly added questions, including those in a newly inserted Quiz.
function questionChanges(
  before: ReturnType<typeof questionsAtRisk>,
  after: ReturnType<typeof questionsAtRisk>,
  counts: Awaited<ReturnType<typeof countQuestionAnswers>>,
) {
  const key = (q: { blockId: string; questionIndex: number }) => q.blockId + ":" + q.questionIndex;
  const previous = new Map(before.map((q) => [key(q), q.hash]));
  const next = new Map(after.map((q) => [key(q), q.hash]));
  const answers = new Map(counts.map((q) => [key(q), q.count]));
  const positions = new Map([...before, ...after].map((q) => [key(q), q]));
  return [...positions].map(([id, { blockId, questionIndex }]) => ({
    blockId,
    questionIndex,
    beforeHash: previous.get(id) ?? null,
    afterHash: next.get(id) ?? null,
    affectedAnswers: answers.get(id) ?? 0,
  }));
}

const moveContextChanged = new Error("Move context changed");

async function stableLessonMove<T>(
  db: Connection,
  dryRun: boolean | undefined,
  write: (tx: Transaction) => Promise<T>,
): Promise<T> {
  // Start a new transaction (even for dry runs) to release the entire old lock set.
  for (let tries = 0; ; tries++) {
    try {
      return await contentWrite(db, dryRun, write);
    } catch (error) {
      if (error !== moveContextChanged) throw error;
      if (tries >= 2)
        throw new RangeError("The Lesson or its Track memberships changed. Retry move_lesson.");
    }
  }
}

async function assertLessonUnlinked(tx: Transaction, userId: string, lessonId: string) {
  // The Lesson is already locked FOR UPDATE. Link writers take FOR SHARE on it.
  const list = await linkedExerciseList(tx, userId, { lessonId });
  if (!list) return;
  throw new RangeError(
    `Cannot delete Lesson ${lessonId}. Linked Track Exercises: ${list}. ` +
      "Use update_track_exercise to relink each listed field to other Lessons on its Track " +
      "(unlockedBy needs at least one Lesson), or use delete_track_exercise only if you intend to delete the Exercises. Then retry delete_lesson.",
  );
}

async function orderedLessonIds(tx: Transaction, userId: string, topicId: string) {
  return tx
    .select({ id: lessons.id })
    .from(lessons)
    .where(and(eq(lessons.userId, userId), eq(lessons.topicId, topicId)))
    .orderBy(lessons.position, lessons.id)
    .for("update");
}

async function writeLessonPositions(tx: Transaction, userId: string, ids: readonly string[]) {
  for (const [position, lessonId] of ids.entries()) {
    await tx
      .update(lessons)
      .set({ position, updatedAt: new Date() })
      .where(and(ownedId(lessons, userId, lessonId), sql`${lessons.position} <> ${position}`));
  }
}

function lessonFields(
  { title, summary, position, blocks, terms }: Partial<LessonInput>,
  previous?: typeof lessons.$inferSelect,
) {
  const prepared = blocks === undefined ? undefined : prepareLessonBlocks(blocks, previous?.id);
  if (prepared) guardCodeExperiments(previous?.blocks ?? [], prepared);
  return {
    title,
    summary,
    position,
    terms: terms === undefined ? undefined : prepareLessonTerms(terms, previous?.terms),
    blocks: prepared,
  };
}
// Serialize evidence for every Lesson of the Topic, including its first Mastery update.
export async function lockLessonTopic(tx: Transaction, userId: string, lessonId: string) {
  const [lesson] = await tx
    .select({ topicId: lessons.topicId })
    .from(lessons)
    .where(readableLesson(userId, lessonId))
    .for("share");
  if (!lesson) return;
  const anchorId = await learnerTopic(tx, userId, lesson.topicId);
  return anchorId ? { anchorId, topicId: lesson.topicId } : undefined;
}

export async function earnedLessonMastery(
  tx: Transaction,
  userId: string,
  topicId: string,
  readingLessonId?: string,
) {
  const inTopic = and(
    eq(lessons.topicId, topicId),
    readableTopic(userId, lessons.userId, lessons.topicId),
  );
  const rows = await tx
    .select({
      id: lessons.id,
      readAt: effectiveReadAt(readingLessonId),
      quizIds: sql<
        string[]
      >`array(select block->>'id' from jsonb_array_elements(${lessons.blocks}) block where block->>'type' = 'quiz')`,
    })
    .from(lessons)
    .leftJoin(
      lessonProgress,
      and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
    )
    .where(inTopic);
  const latest = await tx
    .selectDistinctOn([quizAttempts.lessonId, quizAttempts.blockId], {
      lessonId: quizAttempts.lessonId,
      blockId: quizAttempts.blockId,
      correct: quizAttempts.correct,
      total: quizAttempts.total,
    })
    .from(quizAttempts)
    .innerJoin(lessons, and(inTopic, eq(lessons.id, quizAttempts.lessonId)))
    .where(eq(quizAttempts.userId, userId))
    .orderBy(
      quizAttempts.lessonId,
      quizAttempts.blockId,
      desc(quizAttempts.createdAt),
      desc(quizAttempts.id),
    );
  const passed = new Set(
    latest
      .filter((a) => quizAttemptPassed(a.correct, a.total))
      .map((a) => a.lessonId + "/" + a.blockId),
  );
  const quizzes = rows.flatMap((row) => row.quizIds.map((id) => row.id + "/" + id));
  const level = lessonMastery(
    rows.length,
    rows.filter((r) => r.readAt).length,
    quizzes.length,
    quizzes.filter((id) => passed.has(id)).length,
  );
  return { level, hasQuiz: quizzes.length > 0 } as const;
}

export async function raiseMastery(
  tx: Transaction,
  userId: string,
  topicId: string,
  sourceTopicId = topicId,
) {
  const { level, hasQuiz } = await earnedLessonMastery(tx, userId, sourceTopicId);
  if (level > 0) {
    await tx
      .insert(topicMastery)
      .values({ userId, topicId, level })
      .onConflictDoUpdate({
        target: [topicMastery.userId, topicMastery.topicId],
        set: { level, evidence: null, updatedAt: new Date() },
        setWhere: and(eq(topicMastery.userId, userId), sql`${topicMastery.level} < ${level}`),
      });
  }
  const [assessment] = await tx
    .select({ level: topicMastery.level })
    .from(topicMastery)
    .where(and(eq(topicMastery.userId, userId), eq(topicMastery.topicId, topicId)));
  if (level === 1 && assessment?.level === 1 && hasQuiz)
    await enrollLevelOneReviews(tx, userId, new Date(), topicId);
  return assessment?.level ?? 0;
}

export async function recordQuizAttempt(
  tx: Transaction,
  userId: string,
  lessonId: string,
  quiz: Extract<Block, { type: "quiz" }>,
  answers: QuizAnswers,
  source: AnswerSource,
  context: "lesson" | "practice" = "lesson",
  reasks: QuizReasks = [],
) {
  const parsed = QuizAnswers.safeParse(answers);
  if (!parsed.success) throw new RangeError(quizAnswersMessage);
  const responses = parsed.data.map((answer) =>
    typeof answer === "number" ? { choice: answer } : answer,
  );
  const choices = responses.map((answer) => ("choice" in answer ? answer.choice : null));
  const total = quiz.questions.length;
  if (
    choices.length !== total ||
    choices.some((index, i) => index !== null && index >= quiz.questions[i]!.options.length)
  )
    throw new RangeError("Expected one valid option index or unknown: true per Quiz question");
  const perQuestion = choices.map((choice, i) =>
    choice === null ? null : choice === quiz.questions[i]!.correctIndex,
  );
  const parsedReasks = QuizReasks.safeParse(reasks);
  if (!parsedReasks.success) throw new RangeError("Invalid Quiz Re-ask response");
  const used = new Set<number>();
  const scored = parsedReasks.data.map(({ questionIndex, variant, response }) => {
    const question = quiz.questions[questionIndex];
    if (!question || perQuestion[questionIndex] || used.has(questionIndex))
      throw new RangeError("Each missed Quiz question accepts one Re-ask");
    if (variant !== null && !question.variants?.[variant])
      throw new RangeError("Unknown Question Variant");
    if ("choice" in response && response.choice >= question.options.length)
      throw new RangeError("Invalid Re-ask option");
    used.add(questionIndex);
    return {
      questionIndex,
      variant,
      response,
      correct: "choice" in response && response.choice === question.correctIndex,
    };
  });
  const correct = perQuestion.filter(Boolean).length;
  const [attempt] = await tx
    .insert(quizAttempts)
    .values({
      userId,
      lessonId,
      lessonOwnerId: sql`(${tx.select({ owner: lessons.userId }).from(lessons).where(readableLesson(userId, lessonId))})`,
      blockId: quiz.id,
      answers: choices,
      context,
      questionResults: sql`quiz_question_results(${JSON.stringify(quiz.questions)}::jsonb, ${JSON.stringify(responses)}::jsonb)`,
      source: AnswerSource.parse(source),
      createdAt: sql`clock_timestamp()`,
      correct,
      total,
    })
    .returning(quizAttemptColumns);
  if (scored.length)
    await tx.insert(quizReasks).values(
      scored.map(({ questionIndex, variant, response, correct }, position) => ({
        userId,
        attemptId: attempt!.id,
        position,
        questionIndex,
        variant,
        correct,
        choice: "choice" in response ? response.choice : null,
        confidence: "confidence" in response ? response.confidence : null,
      })),
    );
  return {
    ...attempt!,
    reasks: scored,
    perQuestion,
    feedback: quiz.questions.map((q, i) => quizAnswerFeedback(q, choices[i]!)),
  };
}

async function topicOpened(db: Connection, userId: string, topicId: string) {
  const [row] = await db
    .select({ id: topicOpens.id })
    .from(topicOpens)
    .where(
      and(
        eq(topicOpens.userId, userId),
        sql`${topicOpens.topicId} in (select a.id from topics a join topics s on s.slug=a.slug where s.id=${topicId} and a.user_id=${userId})`,
      ),
    )
    .limit(1);
  return !!row;
}

/** Topics, Mastery and TopicEdges of every Track that contains this Topic. */
async function lessonTrackGraphs(db: Connection, userId: string, topicId: string) {
  const memberships = await db
    .select({ id: trackTopics.trackId })
    .from(trackTopics)
    .where(
      and(
        sql`(${trackTopics.userId}=${userId} or ${enrolledTrack(userId, trackTopics.trackId)})`,
        eq(trackTopics.topicId, topicId),
      ),
    );
  const trackIds = memberships.map((row) => row.id);
  if (!trackIds.length) return [];
  const members = await trackStudyTopics(db, userId, trackIds);
  const topicIds = [...new Set(members.map((row) => row.topic.id))];
  const [edgeRows, unmet] = await Promise.all([
    db
      .select({ from: topicEdges.fromTopicId, to: topicEdges.toTopicId })
      .from(topicEdges)
      .where(
        and(
          readableTopic(userId, topicEdges.userId, topicEdges.fromTopicId),
          inArray(topicEdges.fromTopicId, topicIds),
          inArray(topicEdges.toTopicId, topicIds),
        ),
      ),
    unmetLessonSources(db, userId, topicId),
  ]);
  const byTrack = new Map<string, typeof members>();
  for (const row of members) {
    const list = byTrack.get(row.trackId) ?? [];
    list.push(row);
    byTrack.set(row.trackId, list);
  }
  return trackIds.flatMap((trackId) => {
    const rows = byTrack.get(trackId);
    if (!rows) return [];
    const ids = new Set(rows.map((row) => row.topic.id));
    return [
      {
        trackId,
        nextAction: trackNextAction(rows),
        externalPrerequisites: unmet.filter((source) => !ids.has(source.id)),
        topics: rows.map(({ topic, level, lessonCount, readCount, blocked, firstUnreadId }) => ({
          id: topic.id,
          title: topic.title,
          level,
          lessonCount,
          readCount,
          blocked,
          lessonId: firstUnreadId,
        })),
        edges: edgeRows
          .filter((edge) => ids.has(edge.from) && ids.has(edge.to))
          .map((edge) => ({ from: edge.from, to: edge.to })),
      },
    ];
  });
}

type LessonBlockEdit =
  | { op: "update"; blockId: string; block: unknown }
  | { op: "insert"; block: unknown; afterBlockId?: string }
  | { op: "delete"; blockId: string }
  | { op: "move"; blockId: string; afterBlockId?: string }
  | { op: "patch"; blockId: string; set: BlockPatchSet }
  | { op: "patch"; blockId: string; replace: BlockPatchReplace };

function patchBlock(block: unknown, edit: Extract<LessonBlockEdit, { op: "patch" }>) {
  return "set" in edit
    ? applyBlockPatch(block, edit.set)
    : applyBlockReplacement(block, edit.replace);
}

// A patch starts from the reader's presentation, which may contain original-language
// fallbacks. Only a patch to that wording can replace its stored Translation.
function keepUnpatchedText(
  next: TranslatedBlock,
  previous: TranslatedBlock | undefined,
  op: Extract<LessonBlockEdit, { op: "patch" }>,
) {
  const edits = ("set" in op ? Object.keys(op.set) : [op.replace.path]).map(parsePatchPath);
  if (next.type === "code" && (next.experiment || previous?.experiment)) {
    const touched = edits.filter(([field]) => field === "experiment");
    if (!touched.length && edits.every(([field]) => field === "title"))
      return { ...previous, type: next.type, title: next.title };
    if (!touched.length && !previous?.experiment) {
      // Never promote the original-language fallback to a Translation.
      delete next.experiment;
    } else if (
      (!previous?.experiment || previous.sourceHash !== next.sourceHash) &&
      !touched.some((path) => path.length === 1)
    ) {
      throw new RangeError(
        "Refresh both experiment fields together before patching a missing or stale Translation.",
      );
    }
  }
  if (!next.questions) return next;
  const paths = edits.filter(([field]) => field === "questions");
  if (!paths.length) return { ...next, questions: previous?.questions };
  const questions = next.questions.map((question, index) => {
    const old = previous?.questions?.[index];
    if (!old) return question;
    const edits = paths.filter(([, i]) => i === undefined || i === index);
    if (!edits.length) return old;
    if (
      edits.some((path) => path.length <= 2) ||
      !old.variants ||
      old.sourceHash !== question.sourceHash
    )
      return question;
    return {
      ...question,
      variants: question.variants?.map((variant, i) =>
        edits.some(([, , field, v]) => field === "variants" && (v === undefined || v === i))
          ? variant
          : (old.variants?.[i] ?? variant),
      ),
    };
  });
  return { ...next, questions };
}

type LessonWriteOptions = ContentWriteOptions & { failOnWarning?: boolean; diagnostics?: boolean };

type LessonEditResult = {
  index: number;
  op: LessonBlockEdit["op"];
  blockId: string;
  /** Snapshot for the server to check after rollback, even if a later op edits it again. */
  outputBlock?: Extract<Block, { type: "code" }>;
} & Partial<LessonCharChange>;

function editResult(
  index: number,
  op: LessonBlockEdit["op"],
  blockId: string,
  before: unknown,
  after: Block | undefined,
  dryRun: boolean | undefined,
): LessonEditResult {
  const result: LessonEditResult = { index, op, blockId };
  if (!dryRun) return result;
  return { ...result, ...blockCharChange(before, after) };
}

function previewCounts(blocks: unknown, dryRun: boolean | undefined) {
  if (!dryRun) return {};
  const counts = lessonCharCounts(blocks);
  return { textCharsBefore: counts.textChars, codeCharsBefore: counts.codeChars };
}

function editedBlockId(op: LessonBlockEdit, before: LessonBlocks, after: LessonBlocks) {
  if (op.op !== "insert") return op.blockId;
  const known = new Set(before.map((block) => block.id));
  const added = after.find((block) => !known.has(block.id));
  if (!added) throw new RangeError("Insert did not add a Block");
  return added.id;
}

function settleLesson<T extends { blocks: unknown; revision: number; updatedAt: Date }>(
  row: T,
  options: LessonWriteOptions | undefined,
  original: { blocks: LessonBlocks; revision: number; updatedAt: Date },
  previousTranslation?: { blocks: LessonTranslationBlocks; sourceRevision: number },
): T {
  if (options?.failOnWarning) {
    const before = applyLessonTranslation(
      original.blocks,
      previousTranslation?.blocks,
      previousTranslation?.sourceRevision === original.revision,
    );
    const warnings = lessonSizeWarnings(row.blocks, lessonSizeMetrics(before));
    if (warnings.length > 0) throw new RangeError(warnings.join(" "));
  }
  return { ...row, ...previewVersion(original, options?.dryRun) };
}

function placeLessonId(
  ids: readonly string[],
  lessonId: string,
  afterLessonId: string | undefined,
) {
  const without = ids.filter((item) => item !== lessonId);
  if (afterLessonId === undefined) return [lessonId, ...without];
  if (afterLessonId === lessonId) return ids.includes(lessonId) ? [...ids] : undefined;
  const after = without.indexOf(afterLessonId);
  if (after < 0) return undefined;
  const next = [...without];
  next.splice(after + 1, 0, lessonId);
  return next;
}

function applyLessonBlockEdit(
  lessonId: string,
  blocks: LessonBlocks,
  edit: LessonBlockEdit,
): LessonBlocks | undefined {
  const next = editBlocks(lessonId, blocks, edit);
  if (next && next !== blocks && edit.op !== "move") {
    const removing =
      edit.op === "delete" ||
      (edit.op === "patch" && "set" in edit && edit.set.experiment === null);
    guardCodeExperiments(blocks, next, removing ? edit.blockId : undefined);
  }
  return next;
}

function editBlocks(
  lessonId: string,
  blocks: LessonBlocks,
  edit: LessonBlockEdit,
): LessonBlocks | undefined {
  switch (edit.op) {
    case "update": {
      const input = parseLessonWrite(BlockInput, edit.block, lessonId, edit.blockId);
      if (input.id !== undefined && input.id !== edit.blockId)
        throw new RangeError(immutableBlockIdError(input.id, edit.blockId));
      const index = blocks.findIndex((item) => item.id === edit.blockId);
      if (index < 0) return undefined;
      const replacement = Block.parse({ ...input, id: edit.blockId });
      const next = blocks.slice();
      next[index] = replacement;
      return next;
    }
    case "insert": {
      if (blocks.length >= 200) throw new RangeError("A Lesson accepts at most 200 Blocks");
      const [prepared] = prepareLessonBlocks([edit.block], lessonId);
      if (!prepared) throw new RangeError("Expected a Block");
      if (blocks.some((item) => item.id === prepared.id))
        throw new RangeError("Block ids must be unique within a Lesson");
      if (edit.afterBlockId === undefined) return [prepared, ...blocks];
      const index = blocks.findIndex((item) => item.id === edit.afterBlockId);
      if (index < 0) return undefined;
      const next = blocks.slice();
      next.splice(index + 1, 0, prepared);
      return next;
    }
    case "delete": {
      if (!blocks.some((item) => item.id === edit.blockId)) return undefined;
      return blocks.filter((item) => item.id !== edit.blockId);
    }
    case "move": {
      const from = blocks.findIndex((item) => item.id === edit.blockId);
      if (from < 0) return undefined;
      if (edit.afterBlockId === edit.blockId) return blocks;
      const next = blocks.slice();
      const [item] = next.splice(from, 1);
      if (!item) return undefined;
      if (edit.afterBlockId === undefined) {
        next.unshift(item);
        return next;
      }
      const after = next.findIndex((entry) => entry.id === edit.afterBlockId);
      if (after < 0) return undefined;
      next.splice(after + 1, 0, item);
      return next;
    }
    case "patch": {
      const index = blocks.findIndex((item) => item.id === edit.blockId);
      if (index < 0) return undefined;
      const current = blocks[index];
      const patched = patchBlock(current, edit);
      // A null patch is an explicit removal, never a stored Block value.
      if (
        "set" in edit &&
        edit.set.experiment === null &&
        current?.type === "code" &&
        patched &&
        typeof patched === "object" &&
        "experiment" in patched
      )
        delete patched.experiment;
      const input = parseLessonWrite(BlockInput, patched, lessonId, edit.blockId);
      if (input.id !== undefined && input.id !== edit.blockId)
        throw new RangeError(immutableBlockIdError(input.id, edit.blockId));
      if (!current || input.type !== current.type) {
        throw new RangeError(
          `Block ${edit.blockId} is a ${current?.type} Block, not ${input.type}`,
        );
      }
      const next = blocks.slice();
      next[index] = { ...input, id: edit.blockId };
      return next;
    }
  }
}

type QuizReading = { uiLocale: string; trackRef?: string; revision?: string };

async function presentedQuiz(
  tx: Transaction,
  userId: string,
  lesson: typeof lessons.$inferSelect,
  blockId: string,
  reading: QuizReading,
) {
  const track = await readingForUser(tx, userId).trackForTopic(lesson.topicId, reading.trackRef);
  const language = track ? resolveReadingLanguage(track, reading.uiLocale) : lesson.language;
  const shown = await lessonReading(tx, userId, lesson, language, track?.id);
  if (reading.revision !== undefined && reading.revision !== shown.quizRevision)
    throw new StaleLessonQuiz();
  const quiz = shown.lesson.blocks.find((block) => block.id === blockId);
  return quiz?.type === "quiz" ? quiz : undefined;
}

export function latestQuizAttempts(db: Connection, userId: string, lessonIds: string[]) {
  return db
    .selectDistinctOn([quizAttempts.lessonId, quizAttempts.blockId], {
      lessonId: quizAttempts.lessonId,
      blockId: quizAttempts.blockId,
      answers: quizAttempts.answers,
      questionResults: quizAttempts.questionResults,
      correct: quizAttempts.correct,
      total: quizAttempts.total,
    })
    .from(quizAttempts)
    .where(and(eq(quizAttempts.userId, userId), inArray(quizAttempts.lessonId, lessonIds)))
    .orderBy(
      quizAttempts.lessonId,
      quizAttempts.blockId,
      desc(quizAttempts.createdAt),
      desc(quizAttempts.id),
    );
}

export function lessonsForUser(db: Connection, userId: string) {
  async function lessonWrite<T extends { id: string }>(
    id: string,
    options: LessonWriteOptions | undefined,
    write: (
      tx: Transaction,
      original: typeof lessons.$inferSelect,
      saveTranslation: typeof saveLessonTranslation,
    ) => Promise<T | undefined>,
  ) {
    const result = await contentWrite(db, options?.dryRun, async (tx) => {
      const original = await lockLesson(tx, id, options?.expectedRevision);
      if (!original) return;
      // A write can replace one overlay. Its locked predecessor is already
      // returned by the save, including when the proposed edit deletes it.
      let overlay: PreviousOverlay | undefined;
      const row = await write(tx, original, async (db, owner, lessonId, language, ...rest) => {
        const previous = await saveLessonTranslation(db, owner, lessonId, language, ...rest);
        overlay = { language, previous };
        return previous;
      });
      if (!row) return;
      const preview =
        options?.dryRun && options.diagnostics
          ? await loadLessonPreview(
              tx,
              userId,
              id,
              options.expectedRevision === undefined ? undefined : { original, overlay },
            )
          : undefined;
      return { row, preview };
    });
    if (!result) return;
    return result.preview ? { ...result.row, ...result.preview() } : result.row;
  }

  async function lockLesson(tx: Transaction, id: string, expectedRevision?: number) {
    const [row] = await tx
      .select()
      .from(lessons)
      .where(ownedId(lessons, userId, id))
      .for("update");
    if (row) checkRevision("Lesson", row, expectedRevision);
    return row;
  }
  async function settleOriginal<
    T extends { blocks: LessonBlocks; revision: number; updatedAt: Date },
  >(
    tx: Transaction,
    stored: T,
    options: LessonWriteOptions | undefined,
    original: typeof lessons.$inferSelect,
    pair?: ReturnType<typeof preparePair> & { previousHash: string },
  ) {
    await validateBoardPins(tx, stored.blocks, original.blocks);
    const changed = questionsAtRisk(original.id, original.blocks, stored.blocks);
    const counts = await countQuestionAnswers(tx, userId, changed);
    const warnings = counts.map(
      ({ blockId, questionIndex, count }) =>
        `Block ${blockId}, question ${questionIndex + 1}: ${count} ${count === 1 ? "answer" : "answers"} will become outdated`,
    );
    const row = settleLesson(
      { ...stored, ...(warnings.length > 0 && { warnings }) },
      options,
      original,
    );
    if (
      !pair &&
      !(options?.dryRun && options.diagnostics && options.expectedRevision !== undefined)
    )
      return row;
    const changedQuestions = questionChanges(
      changed,
      questionsAtRisk(original.id, stored.blocks, original.blocks),
      counts,
    );
    if (!pair) return { ...row, changedQuestions };
    const { sourceHash, overlay, status, previousHash } = pair;
    return {
      ...row,
      pair: {
        revision: stored.revision,
        sourceHash,
        language: overlay.language,
        sourceRevision: overlay.sourceRevision,
        status,
        previousHash,
        translationHash: lessonTranslationHash(overlay),
        changedQuestions,
      },
    };
  }
  // One locked read-modify-write so a Block edit cannot drop a concurrent edit.
  async function rewriteLesson(
    id: string,
    change: (blocks: LessonBlocks) => LessonBlocks | undefined,
    language?: string,
    options?: LessonWriteOptions,
  ) {
    return contentWrite(db, options?.dryRun, async (tx) => {
      const row = await lockLesson(tx, id, options?.expectedRevision);
      if (!row) return undefined;
      assertOriginalLanguage(row.language, language);
      const blocks = change(row.blocks);
      if (!blocks) return undefined;
      if (blocks === row.blocks) return settleLesson(row, options, row);
      const [stored] = await tx
        .update(lessons)
        .set({
          blocks: parseLessonWrite(LessonBlocks, blocks, id),
          revision: sql`${lessons.revision} + 1`,
          updatedAt: new Date(),
        })
        .where(ownedId(lessons, userId, id))
        .returning();
      if (!stored) return undefined;
      return settleOriginal(tx, stored, options, row);
    });
  }
  function lessonLanguage(explicit: string | undefined, topicLanguage: string) {
    return explicit === undefined ? topicLanguage : TrackLanguage.parse(explicit);
  }
  return {
    async createLesson(
      input: LessonInput & { topicId: string; afterLessonId?: string | null },
      dryRun?: boolean,
    ) {
      const { title, topicId, afterLessonId } = input;
      return contentWrite(db, dryRun, async (tx) => {
        const [topic] = await tx
          .select({ language: topics.language })
          .from(topics)
          .where(ownedId(topics, userId, topicId))
          .for("update");
        if (!topic) return undefined;
        const fields = lessonFields(input);
        let position = input.position;
        let order: string[] | undefined;
        if (afterLessonId) {
          order = (await orderedLessonIds(tx, userId, topicId)).map((row) => row.id);
          const after = order.indexOf(afterLessonId);
          if (after < 0) return undefined;
          position = after + 1;
        } else if (position === undefined) {
          const [last] = await tx
            .select({ position: max(lessons.position) })
            .from(lessons)
            .where(and(eq(lessons.userId, userId), eq(lessons.topicId, topicId)));
          position = (last?.position ?? -1) + 1;
        }
        const [created] = await tx
          .insert(lessons)
          .values({
            ...fields,
            userId,
            topicId,
            title,
            position,
            language: lessonLanguage(input.language, topic.language),
            revision: input.revision ?? 1,
          })
          .returning();
        if (created) await validateBoardPins(tx, created.blocks);
        if (created && order) {
          order.splice(position, 0, created.id);
          await writeLessonPositions(tx, userId, order);
        }
        return created;
      });
    },
    async updateLesson(
      id: string,
      patch: Partial<LessonInput>,
      language?: string,
      options?: LessonWriteOptions & { translation?: PairedTranslation },
    ) {
      return lessonWrite(id, options, async (tx, current, saveTranslation) => {
        if (options?.translation) {
          assertOriginalLanguage(current.language, language);
          if (options.expectedRevision === undefined)
            throw new RangeError("A paired Lesson edit requires expectedRevision.");
          const pair = preparePair(current, patch, options.translation);
          const { proposed, overlay } = pair;
          let stored = proposed;
          // Stage both versions for loadLessonPreview. contentWrite rolls back a dry run.
          if (proposed.revision !== current.revision) {
            const { title, summary, blocks, terms, revision } = proposed;
            const [updated] = await tx
              .update(lessons)
              .set({ title, summary, blocks, terms, revision, updatedAt: new Date() })
              .where(ownedId(lessons, userId, id))
              .returning();
            if (!updated) throw new Error("Missing locked Lesson");
            stored = updated;
          }
          const previous = await saveTranslation(
            tx,
            userId,
            id,
            overlay.language,
            stored.revision,
            stored.blocks,
            overlay,
            { expectedHash: options.translation.expectedHash, requireHash: !options.dryRun },
          );
          return settleOriginal(tx, stored, options, current, {
            ...pair,
            previousHash: lessonTranslationHash(previous),
          });
        }
        if (language && language !== current.language) {
          assertTranslationLanguage(current.language, language);
          const blocks =
            patch.blocks === undefined
              ? undefined
              : validateLessonTranslation(current.blocks, patch.blocks, id);
          const previous = await saveTranslation(
            tx,
            userId,
            current.id,
            language,
            current.revision,
            current.blocks,
            {
              title: patch.title,
              summary: patch.summary,
              terms:
                patch.terms === undefined
                  ? undefined
                  : validateTermTranslation(current.terms, patch.terms),
              blocks,
            },
          );
          const row = (await presentLessons(tx, userId, [current], language))[0];
          return row && settleLesson(row, options, current, previous);
        }
        const [stored] = await tx
          .update(lessons)
          .set({
            ...lessonFields(patch, current),
            revision: sql`${lessons.revision} + 1`,
            updatedAt: new Date(),
          })
          .where(ownedId(lessons, userId, id))
          .returning();
        return stored && settleOriginal(tx, stored, options, current);
      });
    },
    updateLessonBlock(
      id: string,
      blockId: string,
      block: unknown,
      language?: string,
      options?: LessonWriteOptions,
    ) {
      if (!language) {
        return rewriteLesson(
          id,
          (blocks) => applyLessonBlockEdit(id, blocks, { op: "update", blockId, block }),
          undefined,
          options,
        );
      }
      return contentWrite(db, options?.dryRun, async (tx) => {
        const current = await lockLesson(tx, id, options?.expectedRevision);
        if (!current) return undefined;
        if (language === current.language) {
          const next = applyLessonBlockEdit(id, current.blocks, { op: "update", blockId, block });
          if (!next) return undefined;
          if (next === current.blocks) return settleLesson(current, options, current);
          const [stored] = await tx
            .update(lessons)
            .set({
              blocks: parseLessonWrite(LessonBlocks, next, id),
              revision: sql`${lessons.revision} + 1`,
              updatedAt: new Date(),
            })
            .where(ownedId(lessons, userId, id))
            .returning();
          if (!stored) return undefined;
          return settleOriginal(tx, stored, options, current);
        }
        assertTranslationLanguage(current.language, language);
        const original = current.blocks.find((item) => item.id === blockId);
        if (!original) throw new RangeError(`Block id "${blockId}" is not in the original Lesson`);
        const translated = validateBlockTranslation(original, block, id);
        const previous = await saveLessonTranslation(
          tx,
          userId,
          current.id,
          language,
          current.revision,
          current.blocks,
          {
            block: { id: blockId, value: translated },
          },
        );
        const presented = (await presentLessons(tx, userId, [current], language))[0];
        if (!presented) return undefined;
        return settleLesson(presented, options, current, previous);
      });
    },
    insertLessonBlock(
      id: string,
      block: unknown,
      afterBlockId?: string,
      language?: string,
      options?: LessonWriteOptions,
    ) {
      return rewriteLesson(
        id,
        (blocks) => applyLessonBlockEdit(id, blocks, { op: "insert", block, afterBlockId }),
        language,
        options,
      );
    },
    deleteLessonBlock(
      id: string,
      blockId: string,
      language?: string,
      options?: LessonWriteOptions,
    ) {
      return rewriteLesson(
        id,
        (blocks) => applyLessonBlockEdit(id, blocks, { op: "delete", blockId }),
        language,
        options,
      );
    },
    moveLessonBlock(
      id: string,
      blockId: string,
      afterBlockId?: string,
      language?: string,
      options?: LessonWriteOptions,
    ) {
      return rewriteLesson(
        id,
        (blocks) => applyLessonBlockEdit(id, blocks, { op: "move", blockId, afterBlockId }),
        language,
        options,
      );
    },
    async editLessonBlocks(
      id: string,
      ops: readonly LessonBlockEdit[],
      language?: string,
      options?: LessonWriteOptions & { checkOutput?: boolean },
    ) {
      if (ops.length > MAX_LESSON_BLOCK_OPS)
        throw new RangeError(`A Lesson accepts at most ${MAX_LESSON_BLOCK_OPS} Block edits`);
      return lessonWrite(id, options, async (tx, row, saveTranslation) => {
        if (language && language !== row.language) {
          const tag = assertTranslationLanguage(row.language, language);
          const [existing] = await tx
            .select({
              blocks: lessonTranslations.blocks,
              sourceRevision: lessonTranslations.sourceRevision,
            })
            .from(lessonTranslations)
            .where(
              and(
                eq(lessonTranslations.userId, userId),
                eq(lessonTranslations.lessonId, row.id),
                eq(lessonTranslations.language, tag),
              ),
            )
            .for("update");
          let stored: LessonTranslationBlocks = { ...existing?.blocks };
          let presentedBlocks = applyLessonTranslation(
            row.blocks,
            stored,
            existing?.sourceRevision === row.revision,
          );
          const counts = previewCounts(presentedBlocks, options?.dryRun);
          const results: LessonEditResult[] = [];
          for (const [index, op] of ops.entries()) {
            if (op.op !== "update" && op.op !== "patch") {
              throw new RangeError(
                `Op ${index}: Lesson structure can only change in the original language ${row.language}`,
              );
            }
            try {
              const original = row.blocks.find((item) => item.id === op.blockId);
              if (!original) {
                throw new RangeError(`Block id "${op.blockId}" is not in the original Lesson`);
              }
              const before = presentedBlocks.find((item) => item.id === op.blockId);
              const input =
                op.op === "patch" ? patchBlock(withoutExpectedOutput(before!), op) : op.block;
              const translated = validateBlockTranslation(original, input, id);
              const next =
                op.op === "patch"
                  ? keepUnpatchedText(translated, stored[op.blockId], op)
                  : translated;
              const updated = { ...stored, [op.blockId]: next };
              guardTranslatedExperiments(stored, updated, row.blocks);
              stored = updated;
              presentedBlocks = applyLessonTranslation(
                row.blocks,
                stored,
                existing?.sourceRevision === row.revision,
              );
              const after = presentedBlocks.find((item) => item.id === op.blockId);
              results.push(editResult(index, op.op, op.blockId, before, after, options?.dryRun));
            } catch (error) {
              const detail = error instanceof Error ? error.message : "Invalid lesson block edit";
              throw new RangeError(detail.startsWith("Op ") ? detail : `Op ${index}: ${detail}`);
            }
          }
          const previous = await saveTranslation(
            tx,
            userId,
            row.id,
            language,
            row.revision,
            row.blocks,
            {
              blocks: stored,
            },
          );
          const presented = (await presentLessons(tx, userId, [row], language))[0];
          if (!presented) return undefined;
          return settleLesson({ ...presented, results, ...counts }, options, row, previous);
        }
        const counts = previewCounts(row.blocks, options?.dryRun);
        let blocks = row.blocks;
        const results: LessonEditResult[] = [];
        for (const [index, op] of ops.entries()) {
          let next: LessonBlocks | undefined;
          try {
            next = applyLessonBlockEdit(id, blocks, op);
            if (!next) throw new RangeError("Not found");
            const blockId = editedBlockId(op, blocks, next);
            const before =
              op.op === "insert" ? undefined : blocks.find((item) => item.id === blockId);
            const after = op.op === "delete" ? undefined : next.find((item) => item.id === blockId);
            const result = editResult(index, op.op, blockId, before, after, options?.dryRun);
            if (
              options?.dryRun &&
              options.checkOutput !== false &&
              op.op !== "move" &&
              after?.type === "code" &&
              after.expectedOutput !== undefined
            )
              result.outputBlock = after;
            results.push(result);
          } catch (error) {
            const detail = error instanceof Error ? error.message : "Invalid lesson block edit";
            throw new RangeError(detail.startsWith("Op ") ? detail : `Op ${index}: ${detail}`);
          }
          blocks = next;
        }
        if (blocks === row.blocks)
          return settleLesson({ ...row, results, ...counts }, options, row);
        const [stored] = await tx
          .update(lessons)
          .set({
            blocks: parseLessonWrite(LessonBlocks, blocks, id),
            revision: sql`${lessons.revision} + 1`,
            updatedAt: new Date(),
          })
          .where(ownedId(lessons, userId, id))
          .returning();
        if (!stored) return undefined;
        return settleOriginal(tx, { ...stored, results, ...counts }, options, row);
      });
    },
    async moveLesson(
      id: string,
      afterLessonId?: string,
      language?: string,
      targetTopicId?: string,
      options?: ContentWriteOptions,
    ) {
      return stableLessonMove(db, options?.dryRun, async (tx) => {
        const readSource = async () =>
          (
            await tx
              .select({ topicId: lessons.topicId })
              .from(lessons)
              .where(ownedId(lessons, userId, id))
          )[0]?.topicId;
        const sourceId = await readSource();
        if (!sourceId) return undefined;
        const destinationId = targetTopicId ?? sourceId;
        const topicIds = [...new Set([sourceId, destinationId])];
        // Exercise writers and membership changes take the Track first. Never acquire
        // another Track after taking Topic locks: release everything and retry instead.
        const members = tx
          .select({ id: trackTopics.trackId })
          .from(trackTopics)
          .where(and(eq(trackTopics.userId, userId), inArray(trackTopics.topicId, topicIds)));
        const memberTracks = () =>
          tx
            .select({ id: tracks.id })
            .from(tracks)
            .where(and(eq(tracks.userId, userId), inArray(tracks.id, members)))
            .orderBy(tracks.id);
        const lockedTracks =
          sourceId === destinationId ? undefined : await memberTracks().for("update");
        const lockedTopics = await tx
          .select({ id: topics.id, slug: topics.slug, language: topics.language })
          .from(topics)
          .where(and(eq(topics.userId, userId), inArray(topics.id, topicIds)))
          .orderBy(topics.id)
          .for("update");
        const sourceRows = await tx
          .select()
          .from(lessons)
          .where(and(eq(lessons.userId, userId), eq(lessons.topicId, sourceId)))
          .orderBy(lessons.position, lessons.id)
          .for("update");
        const lesson = sourceRows.find((row) => row.id === id);
        if (!lesson) {
          // The old Topic may already have been deleted after a concurrent move.
          if (await readSource()) throw moveContextChanged;
          return undefined;
        }
        const destination = lockedTopics.find((row) => row.id === destinationId);
        if (!destination) return undefined;
        if (lockedTracks) {
          const current = await memberTracks();
          if (
            current.length !== lockedTracks.length ||
            current.some((row, i) => row.id !== lockedTracks[i]?.id)
          )
            throw moveContextChanged;
        }
        checkRevision("Lesson", lesson, options?.expectedRevision);
        assertOriginalLanguage(lesson.language, language);
        const sourceIds = sourceRows.map((row) => row.id);
        if (destinationId === lesson.topicId) {
          const next = placeLessonId(sourceIds, id, afterLessonId);
          if (!next) return undefined;
          if (next.every((lessonId, index) => lessonId === sourceIds[index])) return lesson;
          await writeLessonPositions(tx, userId, next);
          const [stored] = await tx
            .select()
            .from(lessons)
            .where(ownedId(lessons, userId, id));
          return stored && { ...stored, ...previewVersion(lesson, options?.dryRun) };
        }
        if (destination.language !== lesson.language) {
          throw new RangeError(
            `Lesson original language ${lesson.language} does not match Topic original language ${destination.language}`,
          );
        }
        const targetRows = await tx
          .select({ id: lessons.id })
          .from(lessons)
          .where(and(eq(lessons.userId, userId), eq(lessons.topicId, destinationId)))
          .orderBy(lessons.position, lessons.id)
          .for("update");
        const placed = placeLessonId(
          targetRows.map((row) => row.id),
          id,
          afterLessonId,
        );
        if (!placed) return undefined;
        const list = await linkedExerciseList(tx, userId, {
          lessonId: id,
          destinationTopicId: destinationId,
        });
        if (list) {
          throw new RangeError(
            `Cannot move Lesson ${id} to Topic ${destination.slug}. Linked Track Exercises: ${list}. ` +
              "Use update_track_exercise to relink each listed field to other Lessons that stay on its Track " +
              "(unlockedBy needs at least one Lesson), or use delete_track_exercise only if you intend to delete the Exercises. Then retry move_lesson.",
          );
        }
        const position = placed.indexOf(id);
        await tx
          .update(lessons)
          .set({ topicId: destinationId, position, updatedAt: new Date() })
          .where(ownedId(lessons, userId, id));
        await writeLessonPositions(
          tx,
          userId,
          sourceIds.filter((lessonId) => lessonId !== id),
        );
        await writeLessonPositions(tx, userId, placed);
        await raiseMastery(tx, userId, lesson.topicId);
        await raiseMastery(tx, userId, destinationId);
        const [stored] = await tx
          .select()
          .from(lessons)
          .where(ownedId(lessons, userId, id));
        return stored && { ...stored, ...previewVersion(lesson, options?.dryRun) };
      });
    },
    async deleteLesson(id: string, options?: DeleteProgressOptions) {
      return db.transaction(async (tx) => {
        const [preview] = await tx
          .select({ topicId: lessons.topicId })
          .from(lessons)
          .where(ownedId(lessons, userId, id));
        if (!preview) return undefined;
        const [topic] = await tx
          .select({ id: topics.id, slug: topics.slug })
          .from(topics)
          .where(ownedId(topics, userId, preview.topicId))
          .for("update");
        if (!topic) return undefined;
        const [lesson] = await tx
          .select()
          .from(lessons)
          .where(ownedId(lessons, userId, id))
          .for("update");
        if (!lesson || lesson.topicId !== topic.id) return undefined;
        await assertLessonUnlinked(tx, userId, lesson.id);
        await guardExperimentDeletion(tx, userId, { lessonId: lesson.id });
        await assertProgressDeletion(tx, userId, "Lesson", lesson, options);
        await tx.delete(lessons).where(ownedId(lessons, userId, id));
        const remaining = await orderedLessonIds(tx, userId, topic.id);
        await writeLessonPositions(
          tx,
          userId,
          remaining.map((row) => row.id),
        );
        await raiseMastery(tx, userId, topic.id);
        return { ...lesson, topicSlug: topic.slug };
      });
    },
    latestQuizAttempts(lessonId: string) {
      return latestQuizAttempts(db, userId, [lessonId]);
    },
    async canReadLesson(id: string) {
      const [row] = await db
        .select({ id: lessons.id })
        .from(lessons)
        .where(readableLesson(userId, id));
      return !!row;
    },
    async getLesson(id: string) {
      const [row] = await db.select().from(lessons).where(readableLesson(userId, id));
      return row && visibleTo(userId, row);
    },
    async getLessonDetails(id: string) {
      const [row] = await db
        .select({
          lesson: lessons,
          topic: { id: topics.id, title: topics.title },
          topicComplete: sql<boolean>`${topicCompletedSql(db, userId, topics.id)}`,
          readAt: lessonProgress.readAt,
          mastery: sql<number>`coalesce(${topicMastery.level},0)`,
        })
        .from(lessons)
        .innerJoin(topics, and(eq(topics.userId, lessons.userId), eq(topics.id, lessons.topicId)))
        .leftJoin(
          lessonProgress,
          and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
        )
        .leftJoin(
          topicMastery,
          and(
            eq(topicMastery.userId, userId),
            eq(topicMastery.topicId, anchorIdForSlug(userId, topics.slug)),
          ),
        )
        .where(readableLesson(userId, id));
      if (!row) return;
      const ranked = rankedTrackTopics(db, userId).as("ranked");
      const [memberships, siblings, graphs, opened] = await Promise.all([
        db
          .select({
            id: tracks.id,
            slug: tracks.slug,
            title: tracks.title,
            topicOrdinal: ranked.ordinal,
          })
          .from(tracks)
          .innerJoin(ranked, eq(ranked.trackId, tracks.id))
          .where(and(readableTrack(userId), eq(ranked.topicId, row.topic.id)))
          .orderBy(tracks.createdAt, tracks.id),
        db
          .select({ id: lessons.id, title: lessons.title })
          .from(lessons)
          .where(
            and(
              readableTopic(userId, lessons.userId, lessons.topicId),
              eq(lessons.topicId, row.topic.id),
            ),
          )
          .orderBy(lessons.position, lessons.id),
        lessonTrackGraphs(db, userId, row.topic.id),
        topicOpened(db, userId, row.topic.id),
      ]);
      const index = siblings.findIndex((lesson) => lesson.id === row.lesson.id);
      if (index < 0) return;
      return {
        ...row,
        lesson: visibleTo(userId, row.lesson),
        tracks: memberships,
        graphs,
        opened,
        lessonOrdinal: index + 1,
        previous: siblings[index - 1],
        next: siblings[index + 1],
      };
    },
    listLessonContent(topicIds: readonly string[]) {
      if (topicIds.length === 0) return Promise.resolve([]);
      return db
        .select({
          id: lessons.id,
          topicId: lessons.topicId,
          title: lessons.title,
          language: lessons.language,
          summary: lessons.summary,
          position: lessons.position,
          revision: lessons.revision,
          updatedAt: lessons.updatedAt,
          blocks: lessons.blocks,
          terms: lessons.terms,
        })
        .from(lessons)
        .where(
          and(
            readableTopic(userId, lessons.userId, lessons.topicId),
            inArray(lessons.topicId, [...topicIds]),
          ),
        )
        .orderBy(lessons.position, lessons.id);
    },
    listLessonRows(topicId: string) {
      return db
        .select({
          lesson: lessons,
          readAt: lessonProgress.readAt,
        })
        .from(lessons)
        .leftJoin(
          lessonProgress,
          and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
        )
        .where(
          and(readableTopic(userId, lessons.userId, lessons.topicId), eq(lessons.topicId, topicId)),
        )
        .orderBy(lessons.position, lessons.id);
    },
    listLessonSummaries(topics: string | readonly string[]) {
      const ids = typeof topics === "string" ? [topics] : [...topics];
      if (!ids.length) return Promise.resolve([]);
      return db
        .select({
          id: lessons.id,
          topicId: lessons.topicId,
          title: lessons.title,
          summary: lessons.summary,
          position: lessons.position,
          language: lessons.language,
          revision: lessons.revision,
          readAt: lessonProgress.readAt,
        })
        .from(lessons)
        .leftJoin(
          lessonProgress,
          and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessons.id)),
        )
        .where(
          and(
            readableTopic(userId, lessons.userId, lessons.topicId),
            inArray(lessons.topicId, ids),
          ),
        )
        .orderBy(lessons.position, lessons.id);
    },
    async listLessonsForTopic(topicId: string) {
      const rows = await db
        .select({ lesson: lessons })
        .from(topics)
        .leftJoin(
          lessons,
          and(
            eq(lessons.topicId, topics.id),
            readableTopic(userId, lessons.userId, lessons.topicId),
          ),
        )
        .where(and(eq(topics.id, topicId), readableTopic(userId, topics.userId, topics.id)))
        .orderBy(lessons.position, lessons.id);
      if (!rows.length) return undefined;
      return rows.flatMap(({ lesson }) => (lesson ? [lesson] : []));
    },
    openTopic(topicId: string) {
      return db.transaction(async (tx) => {
        const id = await learnerTopic(tx, userId, topicId);
        if (!id) return;
        return referencedRow(
          tx
            .insert(topicOpens)
            .values({ userId, topicId: id })
            .onConflictDoUpdate({
              target: [topicOpens.userId, topicOpens.topicId],
              set: { updatedAt: new Date() },
            })
            .returning(),
        );
      });
    },
    markLessonRead(lessonId: string, completion?: { trackId?: string }) {
      return db.transaction(async (tx) => {
        const topic = await lockLessonTopic(tx, userId, lessonId);
        if (!topic) return undefined;
        // The learner's Topic anchor already serializes Lesson evidence writes.
        // An existing row with no readAt does not count as a prior read.
        const previous = completion
          ? (
              await tx
                .select({ readAt: lessonProgress.readAt })
                .from(lessonProgress)
                .where(
                  and(eq(lessonProgress.userId, userId), eq(lessonProgress.lessonId, lessonId)),
                )
            )[0]
          : undefined;
        const firstRead = !!completion && !previous?.readAt;
        const trackId = completion?.trackId;
        // This lookup is optional. A savepoint lets a failed reward lookup
        // fall back to just reading without aborting progress or Mastery.
        const candidate =
          firstRead && trackId
            ? await tx
                .transaction((scope) =>
                  firstReadExerciseCandidate(scope, userId, trackId, lessonId),
                )
                .catch(() => undefined)
            : undefined;
        const now = new Date();
        const [progress] = await tx
          .insert(lessonProgress)
          .values({
            userId,
            lessonId,
            lessonOwnerId: sql`(${tx.select({ id: lessons.userId }).from(lessons).where(readableLesson(userId, lessonId))})`,
            readAt: now,
          })
          .onConflictDoUpdate({
            target: [lessonProgress.userId, lessonProgress.lessonId],
            set: { readAt: now, updatedAt: now },
          })
          .returning();
        return {
          ...progress!,
          mastery: await raiseMastery(tx, userId, topic.anchorId, topic.topicId),
          ...(completion && { firstRead, candidate }),
        };
      });
    },
    checkLessonQuizAnswer(
      lessonId: string,
      blockId: string,
      questionIndex: number,
      response: QuizResponse,
      reading: QuizReading & { revision: string },
    ) {
      return db.transaction(
        async (tx) => {
          const [lesson] = await tx.select().from(lessons).where(readableLesson(userId, lessonId));
          if (!lesson) return;
          const quiz = await presentedQuiz(tx, userId, lesson, blockId, reading);
          if (!quiz) return;
          return checkQuizResponse(quiz.questions[questionIndex], response);
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    recordQuizAttempt(
      lessonId: string,
      blockId: string,
      answers: QuizAnswers,
      source: AnswerSource,
      reasks?: QuizReasks,
      { reading, submissionId }: { reading?: QuizReading; submissionId?: string } = {},
    ) {
      return db.transaction(async (tx) => {
        if (submissionId) {
          await lockSubmission(tx, userId, submissionId);
          const [saved] = await tx
            .select({ attempt: quizAttemptColumns, result: quizAttempts.submissionResult })
            .from(quizAttempts)
            .where(
              and(eq(quizAttempts.userId, userId), eq(quizAttempts.submissionId, submissionId)),
            );
          if (saved?.result) {
            if (!(await tx.$count(lessons, readableLesson(userId, lessonId)))) return;
            if (
              saved.attempt.lessonId !== lessonId.toLowerCase() ||
              saved.attempt.blockId !== blockId
            )
              return;
            return {
              ...saved.attempt,
              ...saved.result,
              perQuestion: saved.attempt.questionResults.map((q) => q.correct),
            };
          }
        }
        const topic = await lockLessonTopic(tx, userId, lessonId);
        if (!topic) return undefined;
        const [lesson] = await tx
          .select()
          .from(lessons)
          .where(readableLesson(userId, lessonId))
          .for("share");
        if (!lesson) return;
        const shown = reading && (await presentedQuiz(tx, userId, lesson, blockId, reading));
        const quiz = lesson.blocks.find((b) => b.id === blockId);
        if (quiz?.type !== "quiz") return;
        const result = await recordQuizAttempt(
          tx,
          userId,
          lessonId,
          quiz,
          answers,
          source,
          reasks === undefined ? "lesson" : "practice",
          reasks,
        );
        const submissionResult = {
          reasks: result.reasks,
          feedback: shown
            ? shown.questions.map((q, i) => quizAnswerFeedback(q, result.answers[i]!))
            : result.feedback,
          mastery: await raiseMastery(tx, userId, topic.anchorId, topic.topicId),
        };
        if (submissionId)
          await tx
            .update(quizAttempts)
            .set({ submissionId, submissionResult })
            .where(ownedId(quizAttempts, userId, result.id));
        return { ...result, ...submissionResult };
      });
    },
  };
}
