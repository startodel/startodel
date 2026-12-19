import type { LessonNextStep } from "../../shared/next-step";
import { publicLink } from "./public-link";
import type { forUser } from "@startodel/db";
import {
  blockShownLanguage,
  resolveReadingLanguage,
  shownLanguage,
  TranslationLanguage,
  type TranslationStatus,
  type TrackVisibility,
} from "@startodel/core";
import { parseCookies, type RequestEvent } from "nuxt/server";
import { languageCookie } from "../../shared/locale";

export type UserData = ReturnType<typeof forUser>;

export function ownerPublicTrackLink(
  track: { id: string; visibility: TrackVisibility; language: string },
  requested = track.language,
) {
  return track.visibility !== "private" ? publicLink({ trackId: track.id }, requested) : undefined;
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

/** One ordered list for the active Track. Keep Block content out of navigation. */
async function programme(
  data: UserData,
  topics: { id: string }[],
  language: string,
  trackId?: string,
) {
  const rows = await data.listLessonSummaries(topics.map((topic) => topic.id));
  const translated = TranslationLanguage.safeParse(language).success
    ? await data.presentLessonSummaries(rows, language, trackId)
    : untranslated(rows, language);
  return withLang(translated, language).map(({ id, topicId, title, lang, readAt }) => ({
    id,
    topicId,
    title,
    lang,
    read: !!readAt,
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
    ? await data.presentTopics(graph.topics, readingLanguage, graph.track.id)
    : untranslated(graph.topics, readingLanguage);
  const suggested = canTranslate
    ? await data.presentTopics(graph.suggestedNextTopics, readingLanguage, graph.track.id)
    : untranslated(graph.suggestedNextTopics, readingLanguage);
  const outline = await programme(data, graph.topics, readingLanguage, graph.track.id);
  const lessonTitles = new Map(outline.map((item) => [item.id, item.title]));
  return {
    ...graph,
    programme: outline,
    exercises: graph.exercises.map((exercise) => ({
      ...exercise,
      remaining: exercise.remaining.map((lesson) => ({
        ...lesson,
        title: lessonTitles.get(lesson.id) ?? lesson.title,
      })),
    })),
    readingLanguage,
    publicLink: await ownerPublicTrackLink(graph.track, uiLocale),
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
  } = await data.lessonReading(details.lesson, readingLanguage, track?.id);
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
          ? await data.presentTopics([topicRow], readingLanguage, track?.id)
          : untranslated([topicRow], readingLanguage),
        readingLanguage,
      )
    : [];
  const currentGraph = details.graphs.find((graph) => graph.trackId === member?.id);
  const [outline, { nextStep: step, secondaryReview }] = await Promise.all([
    programme(data, currentGraph?.topics ?? [details.topic], readingLanguage, track?.id),
    data.getLessonNextStep(details, member?.id),
  ]);
  const summaryById = new Map(outline.map((row) => [row.id, row]));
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
      ? await data.presentTopics(graphTopicRows, readingLanguage, track?.id)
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
  function presentNextStep(): LessonNextStep {
    switch (step.kind) {
      case "study": {
        const target = summaryById.get(step.lessonId);
        return target
          ? { kind: "study", lessonId: target.id, title: target.title }
          : { kind: "plan" };
      }
      case "awaiting_author":
        return {
          kind: step.kind,
          title: step.topicId ? graphById.get(step.topicId)?.title : undefined,
        };
      default:
        return step;
    }
  }
  return {
    ...details,
    programme: outline,
    nextStep: presentNextStep(),
    secondaryReview: secondaryReview && {
      title:
        (secondaryReview.topicId === details.topic.id
          ? topic
          : graphById.get(secondaryReview.topicId)
        )?.title ?? secondaryReview.title,
      href: secondaryReview.href,
    },
    publicLink:
      track?.visibility === "public"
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
        enrolled: full?.enrolled ?? track?.enrolled ?? false,
        availableLanguages: full?.availableLanguages ?? [],
        translation: full?.translation,
        lang: full?.lang,
      };
    }),
    graphs: details.graphs.map((graph) => {
      // The sidebar also contains other member Tracks. Do not copy the selected
      // Track's translated titles into one that does not publish this language.
      const memberTrack = trackById.get(graph.trackId);
      const showTitles =
        memberTrack &&
        (!memberTrack.enrolled || memberTrack.availableLanguages.includes(readingLanguage));
      return {
        ...graph,
        externalPrerequisites: graph.externalPrerequisites.map((item) => {
          const row = memberTrack && !memberTrack.enrolled ? graphById.get(item.id) : undefined;
          return { ...item, title: row?.title ?? item.title, lang: row?.lang };
        }),
        topics: graph.topics.map((item) => {
          const row = showTitles ? graphById.get(item.id) : undefined;
          return { ...item, title: row?.title ?? item.title, lang: row?.lang };
        }),
      };
    }),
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
      ? await data.presentTopics([details.topic], readingLanguage, track?.id)
      : untranslated([details.topic], readingLanguage),
    readingLanguage,
  );
  return {
    ...details,
    readingLanguage,
    topic: topic!,
    lessons: withLang(
      canTranslate
        ? await data.presentLessonSummaries(details.lessons, readingLanguage, track?.id)
        : untranslated(details.lessons, readingLanguage),
      readingLanguage,
    ),
    prerequisites: withLang(
      canTranslate
        ? await data.presentTopics(details.prerequisites, readingLanguage, track?.id)
        : untranslated(details.prerequisites, readingLanguage),
      readingLanguage,
    ),
    dependents: withLang(
      canTranslate
        ? await data.presentTopics(details.dependents, readingLanguage, track?.id)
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
  const track = await data.trackForTopic(topicId, trackRef, true);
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
  const result = await data.getPractice(topicId, readingLanguage, track?.id);
  if (!result) return;
  const { translations, ...practice } = result;
  const canTranslate = TranslationLanguage.safeParse(readingLanguage).success;
  const [presentedTopic] = withLang(
    canTranslate
      ? await data.presentTopics([topic], readingLanguage, track?.id)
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
