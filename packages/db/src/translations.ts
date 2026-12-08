import {
  applyLessonTranslation,
  applyTermTranslation,
  type LessonTerms,
  type QuizTranslationFallback,
  type ReadingLanguages,
  type LessonTranslationTerms,
  assertTranslationQuizText,
  assertRequestedLanguage,
  assertTranslationLanguage,
  translationStatus,
  TranslationLanguage,
  type LessonBlocks,
  type LessonTranslationBlocks,
  type TranslationStatus,
} from "@startodel/core";
import { createHash } from "node:crypto";
import { and, eq, inArray, getTableColumns, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import type { Transaction } from "./owned.ts";
import { lessonTranslations, topicTranslations, trackTranslations } from "./schema.ts";

type Db = Connection | Transaction;

type TrackText = {
  id: string;
  language: string;
  revision: number;
  title: string;
  description: string | null;
};
type TopicText = {
  id: string;
  language: string;
  revision: number;
  title: string;
  summary: string | null;
};
type LessonText = TopicText & { blocks: LessonBlocks; terms: LessonTerms };
type LessonSummary = TopicText;

export type TrackTranslationCopy = {
  language: TranslationLanguage;
  title: string | null;
  description: string | null;
  sourceRevision: number;
};
export type TopicTranslationCopy = {
  language: TranslationLanguage;
  title: string | null;
  summary: string | null;
  sourceRevision: number;
};
export type LessonTranslationCopy = TopicTranslationCopy & {
  blocks: LessonTranslationBlocks;
  terms: LessonTranslationTerms;
};

function languageTag(language: string) {
  return TranslationLanguage.parse(language);
}

async function trackTranslationRows(db: Db, userId: string, ids: string[], language: string) {
  if (!ids.length) return [];
  return db
    .select()
    .from(trackTranslations)
    .where(
      and(
        eq(trackTranslations.userId, userId),
        eq(trackTranslations.language, languageTag(language)),
        inArray(trackTranslations.trackId, ids),
      ),
    );
}

async function topicTranslationRows(db: Db, userId: string, ids: string[], language: string) {
  if (!ids.length) return [];
  return db
    .select()
    .from(topicTranslations)
    .where(
      and(
        eq(topicTranslations.userId, userId),
        eq(topicTranslations.language, languageTag(language)),
        inArray(topicTranslations.topicId, ids),
      ),
    );
}

async function lessonTranslationRows(db: Db, userId: string, ids: string[], language: string) {
  if (!ids.length) return [];
  return db
    .select({
      ...getTableColumns(lessonTranslations),
      version: sql<string>`${lessonTranslations}.xmin::text`,
    })
    .from(lessonTranslations)
    .where(
      and(
        eq(lessonTranslations.userId, userId),
        eq(lessonTranslations.language, languageTag(language)),
        inArray(lessonTranslations.lessonId, ids),
      ),
    );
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
      translation: status,
    };
  });
}

export async function presentTopics<T extends TopicText>(
  db: Db,
  userId: string,
  rows: T[],
  language?: string,
): Promise<(T & { translation: TranslationStatus })[]> {
  if (!rows.length) return [];
  if (!language || !TranslationLanguage.safeParse(language).success)
    return rows.map((row) => withStatus(row, language, null));
  const translated = await topicTranslationRows(
    db,
    userId,
    rows.filter((row) => row.language !== language).map((row) => row.id),
    language,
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
      translation: status,
    };
  });
}

export async function presentLessons<T extends LessonText>(
  db: Db,
  userId: string,
  rows: T[],
  language?: string,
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
  );
  const byId = new Map(translated.map((row) => [row.lessonId, row]));
  return rows.map((row) => presentLessonText(row, language, byId.get(row.id), []));
}

function presentLessonText<T extends LessonText>(
  row: T,
  language: string,
  translation?: LessonTranslationCopy,
  quizTranslationFallbacks?: QuizTranslationFallback[],
  languages?: ReadingLanguages,
) {
  const status = translationStatus(
    row.language,
    language,
    translation?.sourceRevision,
    row.revision,
  );
  const blocks = applyLessonTranslation(
    row.blocks,
    status === "original" ? undefined : translation?.blocks,
    translation?.sourceRevision === row.revision,
    quizTranslationFallbacks,
    languages,
  );
  if (!translation || status === "original" || status === "missing")
    return { ...row, blocks, translation: status };
  return {
    ...row,
    title: translation.title ?? row.title,
    summary: translation.summary ?? row.summary,
    terms: applyTermTranslation(row.terms, translation.terms),
    blocks,
    ...(quizTranslationFallbacks?.length && { quizTranslationFallbacks }),
    translation: status,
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
) {
  const [overlay] =
    language !== row.language && TranslationLanguage.safeParse(language).success
      ? await lessonTranslationRows(db, userId, [row.id], language)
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
) {
  const presented = await presentLessons(
    db,
    userId,
    rows.map((row) => ({ ...row, blocks: [], terms: [] })),
    language,
  );
  return presented.map(({ blocks: _blocks, terms: _terms, ...row }) => row);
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
  patch: { title?: string | null; description?: string | null },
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
  if (title == null && description == null) {
    if (existing) await db.delete(trackTranslations).where(where);
    else if (language === originalLanguage) {
      throw new RangeError(
        `Cannot store a Translation in the original language ${originalLanguage}`,
      );
    } else throw new RangeError("A Track Translation needs a title or a description");
    return;
  }
  assertTranslationLanguage(originalLanguage, tag);
  await db
    .insert(trackTranslations)
    .values({ userId, trackId, language: tag, title, description, sourceRevision })
    .onConflictDoUpdate({
      target: [trackTranslations.trackId, trackTranslations.language],
      set: { title, description, sourceRevision, updatedAt: new Date() },
    });
}

export async function saveTopicTranslation(
  db: Db,
  userId: string,
  topicId: string,
  language: string,
  sourceRevision: number,
  patch: { title?: string | null; summary?: string | null },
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
  if (title == null && summary == null) {
    if (existing) await db.delete(topicTranslations).where(where);
    else throw new RangeError("A Topic Translation needs a title or a summary");
    return;
  }
  await db
    .insert(topicTranslations)
    .values({ userId, topicId, language: tag, title, summary, sourceRevision })
    .onConflictDoUpdate({
      target: [topicTranslations.topicId, topicTranslations.language],
      set: { title, summary, sourceRevision, updatedAt: new Date() },
    });
}

/** Return the previous Translation so a guarded edit can compare both presentations. */
export async function saveLessonTranslation(
  db: Db,
  userId: string,
  lessonId: string,
  language: string,
  sourceRevision: number,
  patch: {
    title?: string | null;
    summary?: string | null;
    blocks?: LessonTranslationBlocks;
    terms?: LessonTranslationTerms;
    block?: { id: string; value: LessonTranslationBlocks[string] };
  },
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

export async function copyTrackTranslations(
  db: Db,
  userId: string,
  trackId: string,
  rows: TrackTranslationCopy[],
) {
  if (!rows.length) return;
  await db.insert(trackTranslations).values(rows.map((row) => ({ ...row, userId, trackId })));
}

export async function copyTopicTranslations(
  db: Db,
  userId: string,
  topicId: string,
  rows: TopicTranslationCopy[],
) {
  if (!rows.length) return;
  await db.insert(topicTranslations).values(rows.map((row) => ({ ...row, userId, topicId })));
}

export async function copyLessonTranslations(
  db: Db,
  userId: string,
  lessonId: string,
  rows: LessonTranslationCopy[],
) {
  if (!rows.length) return;
  for (const row of rows) assertTranslationQuizText(row.blocks, lessonId);
  await db.insert(lessonTranslations).values(rows.map((row) => ({ ...row, userId, lessonId })));
}

export function translationsForUser(db: Connection, userId: string) {
  return {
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
    presentTopics<T extends TopicText>(rows: T[], language?: string) {
      return presentTopics(db, userId, rows, language);
    },
    presentLesson<T extends LessonText>(lesson: T, language?: string) {
      if (language) assertRequestedLanguage(language, [lesson.language]);
      return presentLessons(db, userId, [lesson], language).then((rows) => rows[0]!);
    },
    presentLessons<T extends LessonText>(rows: T[], language?: string) {
      return presentLessons(db, userId, rows, language);
    },
    presentLessonSummaries<T extends LessonSummary>(rows: T[], language?: string) {
      return presentLessonSummaries(db, userId, rows, language);
    },
    lessonReading<T extends LessonText>(row: T, language: string) {
      return lessonReading(db, userId, row, language);
    },
    copyTrackTranslations: (trackId: string, rows: TrackTranslationCopy[]) =>
      copyTrackTranslations(db, userId, trackId, rows),
    copyTopicTranslations: (topicId: string, rows: TopicTranslationCopy[]) =>
      copyTopicTranslations(db, userId, topicId, rows),
    copyLessonTranslations: (lessonId: string, rows: LessonTranslationCopy[]) =>
      copyLessonTranslations(db, userId, lessonId, rows),
  };
}
