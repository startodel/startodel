import { catalogForUser } from "./catalog.ts";
import {
  checkTrack,
  translationReport,
  type LessonBlocks,
  type LessonTerms,
  type TrackGraphEdge,
  type TranslationReportInput,
} from "@startodel/core";
import { and, eq, inArray } from "drizzle-orm";
import type { Connection } from "./index.ts";
import type { CatalogKey } from "./owned.ts";
import { lessonTranslations, lessons, topicTranslations, trackTranslations } from "./schema.ts";

type LessonRow = {
  id: string;
  topicId: string;
  title: string;
  blocks: LessonBlocks;
  terms: LessonTerms;
  language: string;
  revision: number;
};

export function trackChecks(db: Connection, userId: string) {
  async function load(ref: CatalogKey) {
    return db.transaction(
      async (tx) => {
        const graph = await catalogForUser(tx, userId).getTrackGraph(ref);
        if (!graph) return;
        const topicIds = graph.topics.map((topic) => topic.id);
        const lessonRows: LessonRow[] = topicIds.length
          ? await tx
              .select({
                id: lessons.id,
                topicId: lessons.topicId,
                title: lessons.title,
                blocks: lessons.blocks,
                terms: lessons.terms,
                language: lessons.language,
                revision: lessons.revision,
              })
              .from(lessons)
              .where(
                and(eq(lessons.userId, graph.track.userId), inArray(lessons.topicId, topicIds)),
              )
              .orderBy(lessons.position, lessons.id)
          : [];
        const lessonIds = lessonRows.map((row) => row.id);
        const trackRows = await tx
          .select({
            language: trackTranslations.language,
            sourceRevision: trackTranslations.sourceRevision,
            title: trackTranslations.title,
            description: trackTranslations.description,
          })
          .from(trackTranslations)
          .where(
            and(
              eq(trackTranslations.userId, graph.track.userId),
              eq(trackTranslations.trackId, graph.track.id),
            ),
          );
        const topicRows = topicIds.length
          ? await tx
              .select({
                topicId: topicTranslations.topicId,
                language: topicTranslations.language,
                sourceRevision: topicTranslations.sourceRevision,
                title: topicTranslations.title,
              })
              .from(topicTranslations)
              .where(
                and(
                  eq(topicTranslations.userId, graph.track.userId),
                  inArray(topicTranslations.topicId, topicIds),
                ),
              )
          : [];
        const lessonTranslationRows = lessonIds.length
          ? await tx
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
                  eq(lessonTranslations.userId, graph.track.userId),
                  inArray(lessonTranslations.lessonId, lessonIds),
                ),
              )
          : [];
        const translationsByTopic = Map.groupBy(topicRows, (row) => row.topicId);
        const lessonsByTopic = Map.groupBy(lessonRows, (row) => row.topicId);
        const translationsByLesson = Map.groupBy(lessonTranslationRows, (row) => row.lessonId);
        const topics = graph.topics.map((topic) => ({
          id: topic.id,
          slug: topic.slug,
          language: topic.language,
          revision: topic.revision,
          translations: translationsByTopic.get(topic.id) ?? [],
          lessons: (lessonsByTopic.get(topic.id) ?? []).map((row) => ({
            ...row,
            translations: translationsByLesson.get(row.id) ?? [],
          })),
        }));
        return { graph, topics, trackRows };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }

  function reportInput(
    loaded: NonNullable<Awaited<ReturnType<typeof load>>>,
    language?: string,
  ): TranslationReportInput {
    return {
      primaryLanguage: loaded.graph.track.language,
      availableLanguages: loaded.graph.track.availableLanguages,
      requestedLanguage: language,
      revision: loaded.graph.track.revision,
      trackTranslations: loaded.trackRows,
      topics: loaded.topics,
    };
  }

  return {
    async checkTrack(
      ref: CatalogKey,
      proposedEdges?: readonly TrackGraphEdge[],
      checkStarterTodo?: boolean,
    ) {
      const loaded = await load(ref);
      if (!loaded) return;
      const slugOf = new Map(loaded.graph.topics.map((topic) => [topic.id, topic.slug]));
      return checkTrack({
        topics: loaded.graph.topics.map((topic) => topic.slug),
        edges: loaded.graph.edges.flatMap((edge) => {
          const from = slugOf.get(edge.fromTopicId);
          const to = slugOf.get(edge.toTopicId);
          return from && to ? [{ from, to }] : [];
        }),
        proposedEdges,
        checkStarterTodo,
        description: loaded.graph.track.description,
        topicsContent: loaded.topics.map((topic) => ({
          slug: topic.slug,
          topicId: topic.id,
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
    },
    async getTranslationStatus(ref: CatalogKey, language?: string) {
      const loaded = await load(ref);
      if (!loaded) return;
      return {
        id: loaded.graph.track.id,
        slug: loaded.graph.track.slug,
        ...translationReport(reportInput(loaded, language)),
      };
    },
  };
}
