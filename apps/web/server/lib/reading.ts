import type { LessonNextStep } from "../../shared/next-step";
import { publicLink } from "./public-link";
import type { forUser } from "@startodel/db";
import {
  blockShownLanguage,
  resolveReadingLanguage,
  shownLanguage,
  TranslationLanguage,
  type TranslationStatus,
} from "@startodel/core";
import { parseCookies, type RequestEvent } from "nuxt/server";
import { languageCookie } from "../../shared/locale";

export type UserData = ReturnType<typeof forUser>;

export function ownerPublicTrackLink(
  track: { id: string; public: boolean; language: string },
  requested = track.language,
) {
  return track.public ? publicLink({ trackId: track.id }, requested) : undefined;
}

type TextRow = { id: string; language: string; revision: number };

/** The page locale, from the reader request, otherwise the language cookie. */
export function requestUiLocale(event: RequestEvent): "ru" | "en" {
  const header = event.req.headers.get("x-startodel-locale");
  if (header === "ru" || header === "en") return header;
  return parseCookies(event)[languageCookie] === "ru" ? "ru" : "en";
}

/** The Track a Lesson, Topic or Practice Quiz was opened from. */
export function requestTrackRef(event: RequestEvent) {
  const header = event.req.headers.get("x-startodel-track")?.trim();
  return header || undefined;
}

function combinedStatus(statuses: TranslationStatus[]): TranslationStatus {
  if (statuses.includes("missing")) return "missing";
  if (statuses.includes("stale")) return "stale";
  if (statuses.includes("up_to_date")) return "up_to_date";
  return "original";
}

function withLang<T extends { language: string; translation: TranslationStatus }>(
  rows: T[],
  readingLanguage: string,
) {
  return rows.map((row) => ({
    ...row,
    lang: shownLanguage(row.language, readingLanguage, row.translation),
  }));
}

function untranslated<T extends TextRow>(rows: T[], language: string) {
  return rows.map((row) => ({
    ...row,
    translation: (row.language === language ? "original" : "missing") as TranslationStatus,
  }));
}

type TrackGraph = NonNullable<Awaited<ReturnType<UserData["getTrackGraph"]>>>;

export async function presentGraph(data: UserData, graph: TrackGraph, uiLocale: string) {
  const readingLanguage = resolveReadingLanguage(graph.track, uiLocale);
  const canTranslate = TranslationLanguage.safeParse(readingLanguage).success;
  const [track] = withLang(
    canTranslate
      ? await data.presentTracks([graph.track], readingLanguage)
      : untranslated([graph.track], readingLanguage),
    readingLanguage,
  );
  const topics = canTranslate
    ? await data.presentTopics(graph.topics, readingLanguage)
    : untranslated(graph.topics, readingLanguage);
  const suggested = canTranslate
    ? await data.presentTopics(graph.suggestedNextTopics, readingLanguage)
    : untranslated(graph.suggestedNextTopics, readingLanguage);
  return {
    ...graph,
    readingLanguage,
    publicLink: graph.track.public
      ? await ownerPublicTrackLink(graph.track, uiLocale)
      : graph.track.forkedFromTrackId
        ? await publicLink({ trackId: graph.track.forkedFromTrackId }, uiLocale)
        : undefined,
    track: track!,
    topics: withLang(topics, readingLanguage),
    suggestedNextTopics: withLang(suggested, readingLanguage),
  };
}

export async function presentLessonPage(
  data: UserData,
  details: NonNullable<Awaited<ReturnType<UserData["getLessonDetails"]>>>,
  trackRef: string | undefined,
  uiLocale: string,
) {
  const id = details.lesson.id;
  const selected = details.tracks.find(
    (item) => item.id === trackRef?.toLowerCase() || item.slug === trackRef,
  );
  const member = selected ?? details.tracks[0];
  const track = member ? await data.getTrack(member.id) : undefined;
  const readingLanguage = track ? resolveReadingLanguage(track, uiLocale) : details.lesson.language;
  const canTranslate = TranslationLanguage.safeParse(readingLanguage).success;
  const {
    lesson: presented,
    quizRevision,
    overlay,
  } = await data.lessonReading(details.lesson, readingLanguage);
  const [lesson] = withLang([presented], readingLanguage);
  const blockLanguages = Object.fromEntries(
    details.lesson.blocks.map((block) => {
      const translated = overlay?.[block.id];
      return [
        block.id,
        blockShownLanguage(
          details.lesson.language,
          readingLanguage,
          lesson!.translation,
          !!translated && translated.type === block.type,
        ),
      ];
    }),
  );
  const topicRow = await data.getTopic(details.topic.id);
  const [topic] = topicRow
    ? withLang(
        canTranslate
          ? await data.presentTopics([topicRow], readingLanguage)
          : untranslated([topicRow], readingLanguage),
        readingLanguage,
      )
    : [];
  async function lessonSummaries(topicId: string) {
    const rows = await data.listLessonSummaries(topicId);
    return withLang(
      canTranslate
        ? await data.presentLessonSummaries(rows, readingLanguage)
        : untranslated(rows, readingLanguage),
      readingLanguage,
    );
  }
  const [summaries, step] = await Promise.all([
    lessonSummaries(details.topic.id),
    data.getLessonNextStep(
      selected?.id,
      details.readAt ? undefined : id,
      member ? undefined : details.topic.id,
    ),
  ]);
  const summaryById = new Map(summaries.map((row) => [row.id, row]));
  const titled = <T extends { id: string; title: string }>(row: T | undefined) => {
    if (!row) return row;
    const summary = summaryById.get(row.id);
    return summary ? { ...row, title: summary.title, lang: summary.lang } : row;
  };
  const topicIds = [
    ...new Set(
      details.graphs.flatMap((graph) =>
        [...graph.topics, ...graph.externalPrerequisites].map((item) => item.id),
      ),
    ),
  ];
  const graphTopicRows = await data.topicsByIds(topicIds);
  const graphTopics = withLang(
    canTranslate
      ? await data.presentTopics(graphTopicRows, readingLanguage)
      : untranslated(graphTopicRows, readingLanguage),
    readingLanguage,
  );
  const graphById = new Map(graphTopics.map((item) => [item.id, item]));
  const ownedTracks = await data.tracksByIds(details.tracks.map((item) => item.id));
  const trackRows = withLang(
    canTranslate
      ? await data.presentTracks(ownedTracks, readingLanguage)
      : untranslated(ownedTracks, readingLanguage),
    readingLanguage,
  );
  const trackById = new Map(trackRows.map((item) => [item.id, item]));
  async function presentNextStep(): Promise<LessonNextStep> {
    switch (step.kind) {
      case "study": {
        const rows =
          step.topic.id === details.topic.id ? summaries : await lessonSummaries(step.topic.id);
        const target = rows.find((row) => row.id === step.topic.firstLessonId);
        return target
          ? {
              kind: "study",
              lessonId: target.id,
              title: target.title,
              trackSlug: step.topic.trackSlug,
            }
          : { kind: "plan" };
      }
      case "awaiting_author":
        return step.topic
          ? {
              kind: step.kind,
              title: graphById.get(step.topic.id)?.title ?? step.topic.title,
              trackSlug: step.topic.trackSlug,
            }
          : {
              kind: step.kind,
              title: trackById.get(step.track.id)?.title ?? step.track.title,
              trackSlug: step.track.slug,
            };
      case "review":
        return {
          kind: step.kind,
          title: graphById.get(step.topicId)?.title ?? step.title,
          href: step.href,
        };
      default:
        return step;
    }
  }
  return {
    ...details,
    nextStep: await presentNextStep(),
    publicLink:
      track && (track.public || track.forkedFromTrackId)
        ? await publicLink({ lessonId: id, memberId: track.id }, uiLocale)
        : undefined,
    readingLanguage,
    quizRevision,
    lesson: { ...lesson!, blockLanguages },
    topic: {
      id: details.topic.id,
      title: topic?.title ?? details.topic.title,
      language: topic?.language ?? details.lesson.language,
      translation: topic?.translation ?? ("original" as const),
      lang: topic?.lang ?? details.lesson.language,
    },
    previous: titled(details.previous),
    next: titled(details.next),
    tracks: details.tracks.map((item) => {
      const full = trackById.get(item.id);
      return {
        ...item,
        title: full?.title ?? item.title,
        language: full?.language,
        isFork: Boolean(full?.forkedFromLogin),
        availableLanguages: full?.availableLanguages ?? [],
        translation: full?.translation,
        lang: full?.lang,
      };
    }),
    graphs: details.graphs.map((graph) => ({
      ...graph,
      externalPrerequisites: graph.externalPrerequisites.map((item) => ({
        ...item,
        title: graphById.get(item.id)?.title ?? item.title,
        lang: graphById.get(item.id)?.lang,
      })),
      topics: graph.topics.map((item) => {
        const nextTopic = graphById.get(item.id);
        return { ...item, title: nextTopic?.title ?? item.title, lang: nextTopic?.lang };
      }),
    })),
  };
}

export async function presentTopicPage(
  data: UserData,
  id: string,
  trackRef: string | undefined,
  uiLocale: string,
) {
  const details = await data.getTopicDetails(id);
  if (!details) return;
  const track = await data.trackForTopic(details.topic.id, trackRef);
  const readingLanguage = track ? resolveReadingLanguage(track, uiLocale) : details.topic.language;
  const canTranslate = TranslationLanguage.safeParse(readingLanguage).success;
  const [topic] = withLang(
    canTranslate
      ? await data.presentTopics([details.topic], readingLanguage)
      : untranslated([details.topic], readingLanguage),
    readingLanguage,
  );
  return {
    ...details,
    readingLanguage,
    topic: topic!,
    lessons: withLang(
      canTranslate
        ? await data.presentLessonSummaries(details.lessons, readingLanguage)
        : untranslated(details.lessons, readingLanguage),
      readingLanguage,
    ),
    prerequisites: withLang(
      canTranslate
        ? await data.presentTopics(details.prerequisites, readingLanguage)
        : untranslated(details.prerequisites, readingLanguage),
      readingLanguage,
    ),
    dependents: withLang(
      canTranslate
        ? await data.presentTopics(details.dependents, readingLanguage)
        : untranslated(details.dependents, readingLanguage),
      readingLanguage,
    ),
    track: track && {
      id: track.id,
      slug: track.slug,
      language: track.language,
      availableLanguages: track.availableLanguages,
    },
  };
}

export async function practiceReading(
  data: UserData,
  topicId: string,
  trackRef: string | undefined,
  uiLocale: string,
) {
  const topic = await data.getTopic(topicId);
  if (!topic) return;
  const track = await data.trackForTopic(topicId, trackRef);
  return {
    topic,
    track,
    readingLanguage: track ? resolveReadingLanguage(track, uiLocale) : topic.language,
  };
}

export async function presentPractice(
  data: UserData,
  topicId: string,
  trackRef: string | undefined,
  uiLocale: string,
) {
  const reading = await practiceReading(data, topicId, trackRef, uiLocale);
  if (!reading) return;
  const { topic, track, readingLanguage } = reading;
  const result = await data.getPractice(topicId, readingLanguage);
  if (!result) return;
  const { translations, ...practice } = result;
  const canTranslate = TranslationLanguage.safeParse(readingLanguage).success;
  const [presentedTopic] = withLang(
    canTranslate
      ? await data.presentTopics([topic], readingLanguage)
      : untranslated([topic], readingLanguage),
    readingLanguage,
  );
  return {
    ...practice,
    title: presentedTopic!.title,
    translation: combinedStatus([presentedTopic!.translation, ...translations]),
    language: topic.language,
    readingLanguage,
    lang: presentedTopic!.lang,
    track: track && {
      id: track.id,
      slug: track.slug,
      language: track.language,
      availableLanguages: track.availableLanguages,
    },
  };
}

export async function translatedSolution(
  data: UserData,
  lessonId: string,
  blockId: string,
  trackRef: string | undefined,
  uiLocale: string,
) {
  const lesson = await data.getLesson(lessonId);
  if (!lesson) return;
  const track = await data.trackForTopic(lesson.topicId, trackRef);
  const readingLanguage = track ? resolveReadingLanguage(track, uiLocale) : lesson.language;
  const [presented] = withLang(
    TranslationLanguage.safeParse(readingLanguage).success
      ? await data.presentLessons([lesson], readingLanguage)
      : untranslated([lesson], readingLanguage),
    readingLanguage,
  );
  const block = presented?.blocks.find((item) => item.id === blockId);
  return block?.type === "exercise" ? block.solution : undefined;
}
