import { externalPrerequisites } from "./external-prerequisites.ts";
import { catalogForUser } from "./catalog.ts";
import { trackExercisesForCheck } from "./track-exercises.ts";
import {
  blockHash,
  checkTrack,
  translationReport,
  type LessonBlocks,
  type LessonTerms,
  type LanguageTranslationStatus,
  type TrackGraphEdge,
} from "@startodel/core";
import { and, eq, inArray } from "drizzle-orm";
import type { Connection } from "./index.ts";
import type { CatalogKey } from "./owned.ts";
import {
  lessonTranslations,
  lessons,
  topicTranslations,
  trackExercises,
  trackExerciseTranslations,
  trackTranslations,
  tracks,
} from "./schema.ts";

type LessonRow = {
  id: string;
  topicId: string;
  title: string;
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
            language: lessonTranslations.language,
            sourceRevision: lessonTranslations.sourceRevision,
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

  const checkTrackWithContent = async (
    proposedEdges?: readonly TrackGraphEdge[],
    checkWriteExercise?: boolean,
  ) => {
    // Checks are an authoring tool: a learner never receives the author's report.
    if (loaded.graph.track.enrolled) return;
    const slugOf = new Map(loaded.graph.topics.map((topic) => [topic.id, topic.slug]));
    const exercises = await trackExercisesForCheck(db, userId, loaded.graph.track.id);
    const external = await externalPrerequisites(db, userId, loaded.graph.track.id);
    const report = checkTrack({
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

  async function exerciseStatuses(
    trackId: string,
    original: string,
    languages: readonly LanguageTranslationStatus[],
  ) {
    const rows = await db
      .select({
        exerciseId: trackExercises.id,
        position: trackExercises.position,
        body: trackExercises.body,
        migration: trackExercises.migration,
        language: trackExerciseTranslations.language,
        sourceHash: trackExerciseTranslations.sourceHash,
      })
      .from(trackExercises)
      .leftJoin(
        trackExerciseTranslations,
        and(
          eq(trackExerciseTranslations.userId, trackExercises.userId),
          eq(trackExerciseTranslations.exerciseId, trackExercises.id),
        ),
      )
      .where(and(eq(trackExercises.userId, userId), eq(trackExercises.trackId, trackId)))
      .orderBy(trackExercises.position);
    return Array.from(
      Map.groupBy(rows, (row) => row.exerciseId),
      ([exerciseId, versions]) => {
        const { body, migration, position } = versions[0]!;
        const current = blockHash(body);
        return {
          exerciseId,
          position,
          ...(migration && { migration }),
          languages: languages.map(({ language }): LanguageTranslationStatus => {
            if (language === original) return { language, status: "original" };
            const row = versions.find((version) => version.language === language);
            return {
              language,
              status: !row ? "missing" : row.sourceHash === current ? "up_to_date" : "stale",
            };
          }),
        };
      },
    );
  }

  return {
    checkTrackWithContent,
    async getTranslationStatus(language?: string) {
      const { id, slug, enrolled } = loaded.graph.track;
      const report = translationReport({
        primaryLanguage: loaded.graph.track.language,
        availableLanguages: loaded.graph.track.availableLanguages,
        requestedLanguage: language,
        revision: loaded.graph.track.revision,
        trackTranslations: loaded.trackRows,
        topics: loaded.topics,
        allowDraftLanguage: !enrolled,
      });
      return {
        id,
        slug,
        ...report,
        ...(!enrolled && {
          exercises: await exerciseStatuses(id, report.primaryLanguage, report.track.languages),
        }),
      };
    },
  };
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
