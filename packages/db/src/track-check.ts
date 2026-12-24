import { availableBoardVersions } from "./board-publications.ts";
import { externalPrerequisites } from "./external-prerequisites.ts";
import { exerciseTranslationStatus } from "./exercise-translation.ts";
import { catalogForUser } from "./catalog.ts";
import { trackExercisesForCheck } from "./track-exercises.ts";
import {
  checkTrack,
  translationReport,
  type LessonBlocks,
  type LessonTerms,
  type TrackGraphEdge,
} from "@startodel/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import type { CatalogKey } from "./owned.ts";
import {
  lessonTranslations,
  lessons,
  topicTranslations,
  trackTranslations,
  tracks,
} from "./schema.ts";

type LessonRow = {
  id: string;
  topicId: string;
  title: string;
  summary: string | null;
  blocks: LessonBlocks;
  terms: LessonTerms;
  language: string;
  revision: number;
  position: number;
};

export async function loadTrackCheckSnapshot(db: Connection, userId: string, ref: CatalogKey) {
  const catalog = catalogForUser(db, userId);
  async function load() {
    const graph = await catalog.getTrackGraph(ref);
    if (!graph) return;
    // An enrolled learner reads the author's Lessons and Translations of the Track.
    const [owner] = await db
      .select({ id: tracks.userId })
      .from(tracks)
      .where(eq(tracks.id, graph.track.id));
    const ownerId = owner!.id;
    const topicIds = graph.topics.map((topic) => topic.id);
    const lessonRows: LessonRow[] = topicIds.length
      ? await db
          .select({
            id: lessons.id,
            topicId: lessons.topicId,
            title: lessons.title,
            summary: lessons.summary,
            blocks: lessons.blocks,
            terms: lessons.terms,
            language: lessons.language,
            revision: lessons.revision,
            position: lessons.position,
          })
          .from(lessons)
          .where(and(eq(lessons.userId, ownerId), inArray(lessons.topicId, topicIds)))
          .orderBy(lessons.position, lessons.id)
      : [];
    const lessonIds = lessonRows.map((row) => row.id);
    const trackRows = await db
      .select({
        language: trackTranslations.language,
        sourceRevision: trackTranslations.sourceRevision,
        title: trackTranslations.title,
        description: trackTranslations.description,
        audience: trackTranslations.audience,
      })
      .from(trackTranslations)
      .where(
        and(eq(trackTranslations.userId, ownerId), eq(trackTranslations.trackId, graph.track.id)),
      );
    const topicRows = topicIds.length
      ? await db
          .select({
            topicId: topicTranslations.topicId,
            language: topicTranslations.language,
            sourceRevision: topicTranslations.sourceRevision,
            title: topicTranslations.title,
            summary: topicTranslations.summary,
            objectives: topicTranslations.objectives,
          })
          .from(topicTranslations)
          .where(
            and(
              eq(topicTranslations.userId, ownerId),
              inArray(topicTranslations.topicId, topicIds),
            ),
          )
      : [];
    const lessonTranslationRows = lessonIds.length
      ? await db
          .select({
            lessonId: lessonTranslations.lessonId,
            overlayVersion: sql<string>`${lessonTranslations}.xmin::text`,
            updated: sql<string>`extract(epoch from ${lessonTranslations.updatedAt})::text`,
            language: lessonTranslations.language,
            sourceRevision: lessonTranslations.sourceRevision,
            title: lessonTranslations.title,
            summary: lessonTranslations.summary,
            blocks: lessonTranslations.blocks,
            terms: lessonTranslations.terms,
          })
          .from(lessonTranslations)
          .where(
            and(
              eq(lessonTranslations.userId, ownerId),
              inArray(lessonTranslations.lessonId, lessonIds),
            ),
          )
      : [];
    const translationsByTopic = Map.groupBy(topicRows, (row) => row.topicId);
    const lessonsByTopic = Map.groupBy(lessonRows, (row) => row.topicId);
    const translationsByLesson = Map.groupBy(lessonTranslationRows, (row) => row.lessonId);
    const topics = graph.topics.map((topic) => ({
      id: topic.id,
      position: topic.position,
      slug: topic.slug,
      summary: topic.summary,
      objectives: topic.objectives,
      language: topic.language,
      revision: topic.revision,
      translations: translationsByTopic.get(topic.id) ?? [],
      lessons: (lessonsByTopic.get(topic.id) ?? []).map((row) => ({
        ...row,
        translations: translationsByLesson.get(row.id) ?? [],
      })),
    }));
    return { graph, topics, trackRows };
  }

  const loaded = await load();
  if (!loaded) return;

  const { track } = loaded.graph;
  // Share the Owner projection (including stale overlays, without keys) between
  // checks, scorecard and draft previews. Never fetch it for an Enrollment.
  const exercises = track.enrolled ? [] : await trackExercisesForCheck(db, userId, track.id);
  const statusFor = (language?: string) => {
    const report = translationReport({
      primaryLanguage: track.language,
      availableLanguages: track.availableLanguages,
      requestedLanguage: language,
      revision: track.revision,
      description: track.description,
      audience: track.audience,
      trackTranslations: loaded.trackRows,
      topics: loaded.topics,
      allowDraftLanguage: !track.enrolled,
    });
    return {
      id: track.id,
      slug: track.slug,
      ...report,
      ...(!track.enrolled && {
        exercises: exercises.map(({ id, position, migration, body, translations }) => ({
          exerciseId: id,
          position,
          ...(migration && { migration }),
          languages: report.track.languages.map(({ language }) =>
            exerciseTranslationStatus(
              body,
              track.language,
              language,
              translations.find((row) => row.language === language),
            ),
          ),
        })),
      }),
    };
  };
  let available: ReturnType<typeof statusFor> | undefined;
  const getTranslationStatus = (language?: string) =>
    language === undefined ? (available ??= statusFor()) : statusFor(language);

  const checkTrackWithContent = async (
    proposedEdges?: readonly TrackGraphEdge[],
    checkWriteExercise?: boolean,
  ) => {
    // Checks are an authoring tool: a learner never receives the author's report.
    if (loaded.graph.track.enrolled) return;
    const slugOf = new Map(loaded.graph.topics.map((topic) => [topic.id, topic.slug]));
    const external = await externalPrerequisites(db, userId, loaded.graph.track.id);
    const report = checkTrack({
      availableBoardVersions: await availableBoardVersions(
        db,
        loaded.topics.flatMap((topic) => topic.lessons.flatMap((lesson) => lesson.blocks)),
      ),
      external,
      topics: loaded.graph.topics.map((topic) => topic.slug),
      edges: loaded.graph.edges.flatMap((edge) => {
        const from = slugOf.get(edge.fromTopicId);
        const to = slugOf.get(edge.toTopicId);
        return from && to ? [{ from, to }] : [];
      }),
      proposedEdges,
      checkWriteExercise,
      description: loaded.graph.track.description,
      track: loaded.graph.track,
      exercises,
      topicsContent: loaded.topics.map((topic) => ({
        slug: topic.slug,
        topicId: topic.id,
        summary: topic.summary,
        objectives: topic.objectives,
        language: topic.language,
        revision: topic.revision,
        translations: topic.translations,
        lessons: topic.lessons,
      })),
      translations: {
        report: getTranslationStatus(),
        primaryLanguage: loaded.graph.track.language,
        availableLanguages: loaded.graph.track.availableLanguages,
        revision: loaded.graph.track.revision,
        translations: loaded.trackRows.map(({ language, sourceRevision }) => ({
          language,
          sourceRevision,
        })),
      },
    });
    return {
      report,
      external,
      topics: loaded.topics,
      edges: loaded.graph.edges,
      trackId: loaded.graph.track.id,
      track: loaded.graph.track,
      exercises,
    };
  };

  return { checkTrackWithContent, getTranslationStatus };
}

// Standalone tools always read fresh content. Only a scorecard shares a loaded graph
// between its structural check and language reports in the same read-only transaction.
export function trackChecks(db: Connection, userId: string) {
  async function checkTrackWithContent(
    ref: CatalogKey,
    proposedEdges?: readonly TrackGraphEdge[],
    checkWriteExercise?: boolean,
  ) {
    const snapshot = await loadTrackCheckSnapshot(db, userId, ref);
    return snapshot?.checkTrackWithContent(proposedEdges, checkWriteExercise);
  }
  return {
    checkTrackWithContent,
    async checkTrack(...args: Parameters<typeof checkTrackWithContent>) {
      return (await checkTrackWithContent(...args))?.report;
    },
    async getTranslationStatus(ref: CatalogKey, language?: string) {
      const snapshot = await loadTrackCheckSnapshot(db, userId, ref);
      return snapshot?.getTranslationStatus(language);
    },
  };
}
