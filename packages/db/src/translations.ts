import { guardTranslatedExperiments } from "./code-experiments.ts";
import { enrolledTrack, readableLesson } from "./enrollment.ts";
import {
  applyLessonTranslation,
  applyTermTranslation,
  canonicalHash,
  type LessonTerms,
  type QuizTranslationFallback,
  type ReadingLanguages,
  type LessonTranslationTerms,
  assertTranslationQuizText,
  assertRequestedLanguage,
  assertTranslationLanguage,
  translationStatus,
  TrackAudience,
  TopicObjectives,
  TranslationLanguage,
  type LessonBlocks,
  type LessonTranslationBlocks,
  type TranslationStatus,
} from "@startodel/core";
import { createHash } from "node:crypto";
import { or, and, eq, inArray, getTableColumns, sql, type SQLWrapper } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { Connection } from "./index.ts";
import { visibleTo, type Transaction } from "./owned.ts";
import {
  lessons,
  lessonTranslations,
  topicTranslations,
  tracks,
  trackTranslations,
} from "./schema.ts";

type Db = Connection | Transaction;

type TrackText = {
  id: string;
  language: string;
  revision: number;
  title: string;
  description: string | null;
  audience: string | null;
};
type LessonSummary = {
  id: string;
  language: string;
  revision: number;
  title: string;
  summary: string | null;
};
type TopicText = LessonSummary & { objectives: string[] };
type LessonText = LessonSummary & { blocks: LessonBlocks; terms: LessonTerms };

type TopicTranslationText = {
  language: TranslationLanguage;
  title: string | null;
  summary: string | null;
  sourceRevision: number;
};
type LessonTranslationText = TopicTranslationText & {
  blocks: LessonTranslationBlocks;
  terms: LessonTranslationTerms;
};

function languageTag(language: string) {
  return TranslationLanguage.parse(language);
}

// A standalone Topic may be read through any active Enrollment that publishes the
// language. Inside a Track the same Enrollment must grant both access and language.
export function readableTopicTranslation(
  userId: string,
  owner: AnyPgColumn,
  topicId: SQLWrapper,
  language: SQLWrapper,
  trackId?: string,
) {
  return or(
    eq(owner, userId),
    sql`exists (
    select 1 from track_topics member join tracks t on t.id = member.track_id
    where member.topic_id = ${topicId} and ${enrolledTrack(userId, sql`t.id`)}
      and ${language} = any(t.available_languages)
      ${trackId ? sql`and t.id = ${trackId}` : sql.empty()}
  )`,
  )!;
}

async function trackTranslationRows(db: Db, userId: string, ids: string[], language: string) {
  if (!ids.length) return [];
  return db
    .select(getTableColumns(trackTranslations))
    .from(trackTranslations)
    .innerJoin(tracks, eq(tracks.id, trackTranslations.trackId))
    .where(
      and(
        or(
          eq(trackTranslations.userId, userId),
          and(
            enrolledTrack(userId, tracks.id),
            sql`${trackTranslations.language} = any(${tracks.availableLanguages})`,
          ),
        ),
        eq(trackTranslations.language, languageTag(language)),
        inArray(trackTranslations.trackId, ids),
      ),
    );
}

async function topicTranslationRows(
  db: Db,
  userId: string,
  ids: string[],
  language: string,
  trackId?: string,
) {
  if (!ids.length) return [];
  return db
    .select()
    .from(topicTranslations)
    .where(
      and(
        readableTopicTranslation(
          userId,
          topicTranslations.userId,
          topicTranslations.topicId,
          topicTranslations.language,
          trackId,
        ),
        eq(topicTranslations.language, languageTag(language)),
        inArray(topicTranslations.topicId, ids),
      ),
    );
}

function lessonTranslationScope(userId: string, ids: string[], language: string, trackId?: string) {
  return and(
    readableTopicTranslation(
      userId,
      lessons.userId,
      lessons.topicId,
      lessonTranslations.language,
      trackId,
    ),
    eq(lessonTranslations.language, languageTag(language)),
    inArray(lessonTranslations.lessonId, ids),
  );
}

async function lessonTranslationRows(
  db: Db,
  userId: string,
  ids: string[],
  language: string,
  trackId?: string,
) {
  if (!ids.length) return [];
  return db
    .select({
      ...getTableColumns(lessonTranslations),
      version: sql<string>`${lessonTranslations}.xmin::text`,
    })
    .from(lessonTranslations)
    .innerJoin(lessons, eq(lessons.id, lessonTranslations.lessonId))
    .where(lessonTranslationScope(userId, ids, language, trackId));
}

async function lessonTranslationSummaries(
  db: Db,
  userId: string,
  ids: string[],
  language: string,
  trackId?: string,
) {
  if (!ids.length) return [];
  return db
    .select({
      lessonId: lessonTranslations.lessonId,
      title: lessonTranslations.title,
      summary: lessonTranslations.summary,
      sourceRevision: lessonTranslations.sourceRevision,
    })
    .from(lessonTranslations)
    .innerJoin(lessons, eq(lessons.id, lessonTranslations.lessonId))
    .where(lessonTranslationScope(userId, ids, language, trackId));
}

function withStatus<T extends { language: string; revision: number }>(
  row: T,
  requested: string | undefined,
  sourceRevision: number | null | undefined,
): T & { translation: TranslationStatus } {
  return {
    ...row,
    translation: translationStatus(row.language, requested, sourceRevision, row.revision),
  };
}

export async function presentTracks<T extends TrackText>(
  db: Db,
  userId: string,
  rows: T[],
  language?: string,
): Promise<(T & { translation: TranslationStatus })[]> {
  if (!rows.length) return [];
  if (!language || !TranslationLanguage.safeParse(language).success)
    return rows.map((row) => withStatus(row, language, null));
  const translated = await trackTranslationRows(
    db,
    userId,
    rows.filter((row) => row.language !== language).map((row) => row.id),
    language,
  );
  const byId = new Map(translated.map((row) => [row.trackId, row]));
  return rows.map((row) => {
    const translation = byId.get(row.id);
    const status = translationStatus(
      row.language,
      language,
      translation?.sourceRevision,
      row.revision,
    );
    if (!translation || status === "original" || status === "missing")
      return { ...row, translation: status };
    return {
      ...row,
      title: translation.title ?? row.title,
      description: translation.description ?? row.description,
      audience: translation.audience ?? row.audience,
      translation: status,
    };
  });
}

export async function presentTopics<T extends TopicText>(
  db: Db,
  userId: string,
  rows: T[],
  language?: string,
  trackId?: string,
): Promise<(T & { translation: TranslationStatus })[]> {
  if (!rows.length) return [];
  if (!language || !TranslationLanguage.safeParse(language).success)
    return rows.map((row) => withStatus(row, language, null));
  const translated = await topicTranslationRows(
    db,
    userId,
    rows.filter((row) => row.language !== language).map((row) => row.id),
    language,
    trackId,
  );
  const byId = new Map(translated.map((row) => [row.topicId, row]));
  return rows.map((row) => {
    const translation = byId.get(row.id);
    const status = translationStatus(
      row.language,
      language,
      translation?.sourceRevision,
      row.revision,
    );
    if (!translation || status === "original" || status === "missing")
      return { ...row, translation: status };
    return {
      ...row,
      title: translation.title ?? row.title,
      summary: translation.summary ?? row.summary,
      objectives: translation.objectives ?? row.objectives,
      translation: status,
    };
  });
}

export async function presentLessons<T extends LessonText>(
  db: Db,
  userId: string,
  rows: T[],
  language?: string,
  trackId?: string,
): Promise<
  (T & { translation: TranslationStatus; quizTranslationFallbacks?: QuizTranslationFallback[] })[]
> {
  if (!rows.length) return [];
  if (!language || !TranslationLanguage.safeParse(language).success)
    return rows.map((row) => withStatus(row, language, null));
  const translated = await lessonTranslationRows(
    db,
    userId,
    rows.filter((row) => row.language !== language).map((row) => row.id),
    language,
    trackId,
  );
  const byId = new Map(translated.map((row) => [row.lessonId, row]));
  return rows.map((row) => presentLessonText(row, language, byId.get(row.id), []));
}

function presentLessonSummary<T extends LessonSummary>(
  row: T,
  language: string,
  overlay?: Pick<LessonTranslationText, "title" | "summary" | "sourceRevision">,
) {
  const view = withStatus(row, language, overlay?.sourceRevision);
  if (!overlay || view.translation === "original" || view.translation === "missing") return view;
  return { ...view, title: overlay.title ?? row.title, summary: overlay.summary ?? row.summary };
}

function presentLessonText<T extends LessonText>(
  row: T,
  language: string,
  translation?: LessonTranslationText,
  quizTranslationFallbacks?: QuizTranslationFallback[],
  languages?: ReadingLanguages,
) {
  const view = presentLessonSummary(row, language, translation);
  const blocks = applyLessonTranslation(
    row.blocks,
    view.translation === "original" ? undefined : translation?.blocks,
    translation?.sourceRevision === row.revision,
    quizTranslationFallbacks,
    languages,
  );
  if (!translation || view.translation === "original" || view.translation === "missing")
    return { ...view, blocks };
  return {
    ...view,
    terms: applyTermTranslation(row.terms, translation.terms),
    blocks,
    ...(quizTranslationFallbacks?.length && { quizTranslationFallbacks }),
  };
}

// A Quiz opened before source alignment may have shown different option labels
// for the same database versions. Require a new presentation for that Translation.
export function quizTranslationVersion(rowVersion?: string | null) {
  return rowVersion ? ["source-aligned", rowVersion] : null;
}

export async function lessonReading<T extends LessonText>(
  db: Db,
  userId: string,
  row: T,
  language: string,
  trackId?: string,
) {
  const [overlay] =
    language !== row.language && TranslationLanguage.safeParse(language).success
      ? await lessonTranslationRows(db, userId, [row.id], language, trackId)
      : [];
  const quizRevision = createHash("sha256")
    .update(
      JSON.stringify([row.id, row.revision, language, quizTranslationVersion(overlay?.version)]),
    )
    .digest("hex");
  return {
    lesson: presentLessonText(row, language, overlay, undefined, {
      original: row.language,
      reading: language,
    }),
    overlay: overlay?.blocks,
    quizRevision,
  };
}

export async function presentLessonSummaries<T extends LessonSummary>(
  db: Db,
  userId: string,
  rows: T[],
  language?: string,
  trackId?: string,
) {
  const summaries = rows.map(
    ({
      blocks: _blocks,
      terms: _terms,
      ...row
    }: T & Partial<Pick<LessonText, "blocks" | "terms">>) => row,
  );
  if (!language || !TranslationLanguage.safeParse(language).success)
    return summaries.map((row) => withStatus(row, language, null));
  const translated = await lessonTranslationSummaries(
    db,
    userId,
    summaries.filter((row) => row.language !== language).map((row) => row.id),
    language,
    trackId,
  );
  const byId = new Map(translated.map((row) => [row.lessonId, row]));
  return summaries.map((row) => presentLessonSummary(row, language, byId.get(row.id)));
}

async function existingTrackTranslation(
  db: Db,
  userId: string,
  trackId: string,
  language: TranslationLanguage,
) {
  const [row] = await db
    .select()
    .from(trackTranslations)
    .where(
      and(
        eq(trackTranslations.userId, userId),
        eq(trackTranslations.trackId, trackId),
        eq(trackTranslations.language, language),
      ),
    )
    .for("update");
  return row;
}

export async function saveTrackTranslation(
  db: Db,
  userId: string,
  trackId: string,
  originalLanguage: string,
  language: string,
  sourceRevision: number,
  patch: { title?: string | null; description?: string | null; audience?: string | null },
) {
  const parsed = TranslationLanguage.safeParse(language);
  if (!parsed.success) throw new RangeError("Translations are only available in ru or en");
  const tag = parsed.data;
  const existing = await existingTrackTranslation(db, userId, trackId, tag);
  const title = patch.title === undefined ? (existing?.title ?? null) : patch.title;
  const description =
    patch.description === undefined ? (existing?.description ?? null) : patch.description;
  const where = and(
    eq(trackTranslations.userId, userId),
    eq(trackTranslations.trackId, trackId),
    eq(trackTranslations.language, tag),
  );
  const audience =
    patch.audience === undefined
      ? (existing?.audience ?? null)
      : TrackAudience.parse(patch.audience);
  if (title == null && description == null && audience == null) {
    if (existing) await db.delete(trackTranslations).where(where);
    else if (language === originalLanguage) {
      throw new RangeError(
        `Cannot store a Translation in the original language ${originalLanguage}`,
      );
    } else throw new RangeError("A Track Translation needs a title, description or audience");
    return;
  }
  assertTranslationLanguage(originalLanguage, tag);
  await db
    .insert(trackTranslations)
    .values({ userId, trackId, language: tag, title, description, audience, sourceRevision })
    .onConflictDoUpdate({
      target: [trackTranslations.trackId, trackTranslations.language],
      set: { title, description, audience, sourceRevision, updatedAt: new Date() },
    });
}

export async function saveTopicTranslation(
  db: Db,
  userId: string,
  topicId: string,
  language: string,
  sourceRevision: number,
  patch: { title?: string | null; summary?: string | null; objectives?: string[] | null },
) {
  const tag = languageTag(language);
  const [existing] = await db
    .select()
    .from(topicTranslations)
    .where(
      and(
        eq(topicTranslations.userId, userId),
        eq(topicTranslations.topicId, topicId),
        eq(topicTranslations.language, tag),
      ),
    )
    .for("update");
  const title = patch.title === undefined ? (existing?.title ?? null) : patch.title;
  const summary = patch.summary === undefined ? (existing?.summary ?? null) : patch.summary;
  const where = and(
    eq(topicTranslations.userId, userId),
    eq(topicTranslations.topicId, topicId),
    eq(topicTranslations.language, tag),
  );
  const objectives =
    patch.objectives === undefined
      ? (existing?.objectives ?? null)
      : TopicObjectives.nullable().parse(patch.objectives);
  if (title == null && summary == null && objectives == null) {
    if (existing) await db.delete(topicTranslations).where(where);
    else throw new RangeError("A Topic Translation needs a title, summary or objectives");
    return;
  }
  await db
    .insert(topicTranslations)
    .values({ userId, topicId, language: tag, title, summary, objectives, sourceRevision })
    .onConflictDoUpdate({
      target: [topicTranslations.topicId, topicTranslations.language],
      set: { title, summary, objectives, sourceRevision, updatedAt: new Date() },
    });
}

// Translation-only edits leave the Lesson revision alone. Bind paired edits to
// the actual overlay, including missing text, without hashing presentation fallbacks.
export function lessonTranslationHash(row?: LessonTranslationText) {
  if (!row) return canonicalHash({ translation: null });
  const { language, sourceRevision, title, summary, terms, blocks } = row;
  return canonicalHash({ language, sourceRevision, title, summary, terms, blocks });
}

/** Return the previous Translation so a guarded edit can compare both presentations. */
export async function saveLessonTranslation(
  db: Db,
  userId: string,
  lessonId: string,
  language: string,
  sourceRevision: number,
  original: LessonBlocks,
  patch: {
    title?: string | null;
    summary?: string | null;
    blocks?: LessonTranslationBlocks;
    terms?: LessonTranslationTerms;
    block?: { id: string; value: LessonTranslationBlocks[string] };
  },
  pair?: { expectedHash?: string; requireHash: boolean },
) {
  const tag = languageTag(language);
  const [existing] = await db
    .select()
    .from(lessonTranslations)
    .where(
      and(
        eq(lessonTranslations.userId, userId),
        eq(lessonTranslations.lessonId, lessonId),
        eq(lessonTranslations.language, tag),
      ),
    )
    .for("update");
  if (
    pair &&
    (pair.requireHash || pair.expectedHash !== undefined) &&
    pair.expectedHash !== lessonTranslationHash(existing)
  )
    throw new RangeError(
      "Missing or stale translation.expectedHash. Reread the Translation and preview again.",
    );
  const title = patch.title === undefined ? (existing?.title ?? null) : patch.title;
  const summary = patch.summary === undefined ? (existing?.summary ?? null) : patch.summary;
  const terms = patch.terms ?? existing?.terms ?? {};
  const blocks =
    patch.blocks !== undefined
      ? patch.blocks
      : patch.block
        ? { ...existing?.blocks, [patch.block.id]: patch.block.value }
        : { ...existing?.blocks };
  // Advancing the row revision must not certify untouched legacy Quiz text.
  if (existing && existing.sourceRevision !== sourceRevision) {
    for (const [id, block] of Object.entries(blocks)) {
      if (block.questions?.some((q) => q.sourceHash === undefined))
        blocks[id] = {
          ...block,
          questions: block.questions.map((q) =>
            q.sourceHash === undefined ? { ...q, sourceHash: null } : q,
          ),
        };
    }
  }
  const where = and(
    eq(lessonTranslations.userId, userId),
    eq(lessonTranslations.lessonId, lessonId),
    eq(lessonTranslations.language, tag),
  );
  guardTranslatedExperiments(existing?.blocks ?? {}, blocks, original);
  assertTranslationQuizText(blocks, lessonId);
  if (
    title == null &&
    summary == null &&
    Object.keys(blocks).length === 0 &&
    Object.keys(terms).length === 0
  ) {
    if (existing) await db.delete(lessonTranslations).where(where);
    else throw new RangeError("A Lesson Translation needs a title, summary, Block or Term");
    return existing;
  }
  await db
    .insert(lessonTranslations)
    .values({ userId, lessonId, language: tag, title, summary, blocks, terms, sourceRevision })
    .onConflictDoUpdate({
      target: [lessonTranslations.lessonId, lessonTranslations.language],
      set: { title, summary, blocks, terms, sourceRevision, updatedAt: new Date() },
    });
  return existing;
}

export function translationsForUser(db: Connection, userId: string) {
  return {
    // Both SELECTs must see the same commit, even if an author replaces the
    // original and Translation between them.
    getPresentedLesson(id: string, language?: string) {
      return db.transaction(
        async (tx) => {
          const [row] = await tx.select().from(lessons).where(readableLesson(userId, id));
          if (!row) return;
          if (language) assertRequestedLanguage(language, [row.language]);
          const original = visibleTo(userId, row);
          if (!language || language === row.language) return withStatus(original, language, null);
          const [overlay] = await lessonTranslationRows(tx, userId, [id], language);
          return {
            ...presentLessonText(original, language, overlay, []),
            ...(row.userId === userId && { translationHash: lessonTranslationHash(overlay) }),
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
    presentTrack<T extends TrackText>(track: T, language?: string) {
      if (language) assertRequestedLanguage(language, [track.language]);
      return presentTracks(db, userId, [track], language).then((rows) => rows[0]!);
    },
    presentTracks<T extends TrackText>(rows: T[], language?: string) {
      return presentTracks(db, userId, rows, language);
    },
    presentTopic<T extends TopicText>(topic: T, language?: string) {
      if (language) assertRequestedLanguage(language, [topic.language]);
      return presentTopics(db, userId, [topic], language).then((rows) => rows[0]!);
    },
    presentTopics<T extends TopicText>(rows: T[], language?: string, trackId?: string) {
      return presentTopics(db, userId, rows, language, trackId);
    },
    presentLesson<T extends LessonText>(lesson: T, language?: string) {
      if (language) assertRequestedLanguage(language, [lesson.language]);
      return presentLessons(db, userId, [lesson], language).then((rows) => rows[0]!);
    },
    presentLessons<T extends LessonText>(rows: T[], language?: string, trackId?: string) {
      return presentLessons(db, userId, rows, language, trackId);
    },
    presentLessonSummaries<T extends LessonSummary>(
      rows: T[],
      language?: string,
      trackId?: string,
    ) {
      return presentLessonSummaries(db, userId, rows, language, trackId);
    },
    lessonReading<T extends LessonText>(row: T, language: string, trackId?: string) {
      return lessonReading(db, userId, row, language, trackId);
    },
  };
}
