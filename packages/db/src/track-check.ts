import {
  checkTrack,
  translationReport,
  type LessonBlocks,
  type TrackGraphEdge,
  type TranslationReportInput,
} from "@startodel/core";
import { and, eq, inArray } from "drizzle-orm";
import type { Connection } from "./index.ts";
import type { CatalogKey } from "./owned.ts";
import { lessonTranslations, lessons, topicTranslations, trackTranslations } from "./schema.ts";

type Graph = {
  track: {
    id: string;
    slug: string;
    description: string | null;
    language: string;
    availableLanguages: string[];
    revision: number;
  };
  topics: { id: string; slug: string; language: string; revision: number }[];
  edges: { fromTopicId: string; toTopicId: string }[];
};

type LessonRow = {
  id: string;
  topicId: string;
  title: string;
  blocks: LessonBlocks;
  language: string;
  revision: number;
};

export function trackChecks(
  db: Connection,
  userId: string,
  getTrackGraph: (ref: CatalogKey) => Promise<Graph | undefined>,
) {
  async function load(ref: CatalogKey) {
    const graph = await getTrackGraph(ref);
    if (!graph) return;
    const topicIds = graph.topics.map((topic) => topic.id);
    const lessonRows: LessonRow[] = topicIds.length
      ? await db
          .select({
            id: lessons.id,
            topicId: lessons.topicId,
            title: lessons.title,
            blocks: lessons.blocks,
            language: lessons.language,
            revision: lessons.revision,
          })
          .from(lessons)
          .where(and(eq(lessons.userId, userId), inArray(lessons.topicId, topicIds)))
          .orderBy(lessons.position, lessons.id)
      : [];
    const lessonIds = lessonRows.map((row) => row.id);
    const [trackRows, topicRows, lessonTranslationRows] = await Promise.all([
      db
        .select({
          language: trackTranslations.language,
          sourceRevision: trackTranslations.sourceRevision,
          title: trackTranslations.title,
          description: trackTranslations.description,
        })
        .from(trackTranslations)
        .where(
          and(eq(trackTranslations.userId, userId), eq(trackTranslations.trackId, graph.track.id)),
        ),
      topicIds.length
        ? db
            .select({
              topicId: topicTranslations.topicId,
              language: topicTranslations.language,
              sourceRevision: topicTranslations.sourceRevision,
              title: topicTranslations.title,
            })
            .from(topicTranslations)
            .where(
              and(
                eq(topicTranslations.userId, userId),
                inArray(topicTranslations.topicId, topicIds),
              ),
            )
        : [],
      lessonIds.length
        ? db
            .select({
              lessonId: lessonTranslations.lessonId,
              language: lessonTranslations.language,
              sourceRevision: lessonTranslations.sourceRevision,
              blocks: lessonTranslations.blocks,
            })
            .from(lessonTranslations)
            .where(
              and(
                eq(lessonTranslations.userId, userId),
                inArray(lessonTranslations.lessonId, lessonIds),
              ),
            )
        : [],
    ]);
    const topics = graph.topics.map((topic) => ({
      id: topic.id,
      slug: topic.slug,
      language: topic.language,
      revision: topic.revision,
      translations: topicRows
        .filter((row) => row.topicId === topic.id)
        .map(({ language, sourceRevision, title }) => ({ language, sourceRevision, title })),
      lessons: lessonRows
        .filter((row) => row.topicId === topic.id)
        .map((row) => ({
          id: row.id,
          title: row.title,
          blocks: row.blocks,
          language: row.language,
          revision: row.revision,
          translations: lessonTranslationRows
            .filter((item) => item.lessonId === row.id)
            .map(({ language, sourceRevision, blocks }) => ({
              language,
              sourceRevision,
              blocks,
            })),
        })),
    }));
    return { graph, topics, trackRows };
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
    async checkTrack(ref: CatalogKey, proposedEdges?: readonly TrackGraphEdge[]) {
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
