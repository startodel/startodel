import {
  publicReadingLocale,
  publicContentLink,
  publicTrackPath,
} from "../../shared/public-language";
import type { forUser } from "@startodel/db";
import {
  blockShownLanguage,
  publicQuizQuestion,
  type PublicQuizQuestion,
  resolveReadingLanguage,
  shownLanguage,
  TranslationLanguage,
  type TranslationStatus,
} from "@startodel/core";
import { parseCookies, type RequestEvent } from "nuxt/server";
import { languageCookie } from "../../shared/locale";

export type UserData = ReturnType<typeof forUser>;

/** Resolve a share link using the same Visible Languages as the public reader. */
export async function ownerPublicTrackLink(
  data: UserData,
  track: {
    id: string;
    slug: string;
    public: boolean;
    language: string;
    availableLanguages: string[];
  },
  requested = track.language,
) {
  if (!track.public) return;
  let visible = [track.language];
  if (
    track.availableLanguages.length > 1 &&
    (requested !== track.language || !publicReadingLocale(visible, requested))
  ) {
    visible = (await data.getTranslationStatus(track.id))?.visibleLanguages ?? visible;
  }
  const locale = publicReadingLocale(visible, requested);
  if (locale) return publicContentLink(publicTrackPath(track.slug), locale);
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
    publicLink: await ownerPublicTrackLink(data, graph.track, readingLanguage),
    track: track!,
    topics: withLang(topics, readingLanguage),
    suggestedNextTopics: withLang(suggested, readingLanguage),
  };
}

export async function presentLessonPage(
  data: UserData,
  id: string,
  trackRef: string | undefined,
  uiLocale: string,
) {
  const details = await data.getLessonDetails(id);
  if (!details) return;
  const member =
    (trackRef &&
      details.tracks.find(
        (item) => item.id === trackRef.toLowerCase() || item.slug === trackRef,
      )) ||
    details.tracks[0];
  const track = member ? await data.getTrack(member.id) : undefined;
  const readingLanguage = track ? resolveReadingLanguage(track, uiLocale) : details.lesson.language;
  const canTranslate = TranslationLanguage.safeParse(readingLanguage).success;
  const [lesson] = withLang(
    canTranslate
      ? await data.presentLessons([details.lesson], readingLanguage)
      : untranslated([details.lesson], readingLanguage),
    readingLanguage,
  );
  const overlay =
    lesson!.translation === "up_to_date" || lesson!.translation === "stale"
      ? await data.lessonTranslationBlocks(details.lesson.id, readingLanguage)
      : null;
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
  const summaries = withLang(
    canTranslate
      ? await data.presentLessonSummaries(
          await data.listLessonSummaries(details.topic.id),
          readingLanguage,
        )
      : untranslated(await data.listLessonSummaries(details.topic.id), readingLanguage),
    readingLanguage,
  );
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
  return {
    ...details,
    readingLanguage,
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

export async function presentPractice(
  data: UserData,
  topicId: string,
  trackRef: string | undefined,
  uiLocale: string,
) {
  const practice = await data.getPractice(topicId);
  const topic = await data.getTopic(topicId);
  if (!practice || !topic) return;
  const track = await data.trackForTopic(topicId, trackRef);
  const readingLanguage = track ? resolveReadingLanguage(track, uiLocale) : topic.language;
  const canTranslate = TranslationLanguage.safeParse(readingLanguage).success;
  const [presentedTopic] = withLang(
    canTranslate
      ? await data.presentTopics([topic], readingLanguage)
      : untranslated([topic], readingLanguage),
    readingLanguage,
  );
  const lessonRows = (await data.listLessonsForTopic(topicId)) ?? [];
  const presentedLessons = withLang(
    canTranslate
      ? await data.presentLessons(lessonRows, readingLanguage)
      : untranslated(lessonRows, readingLanguage),
    readingLanguage,
  );
  const byKey = new Map<string, PublicQuizQuestion>();
  for (const lesson of presentedLessons)
    for (const block of lesson.blocks)
      if (block.type === "quiz")
        block.questions.forEach((question, index) => {
          byKey.set(lesson.id + "/" + block.id + "/" + index, publicQuizQuestion(question));
        });
  const quizLessonIds = new Set(practice.questions.map((question) => question.lessonId));
  return {
    ...practice,
    title: presentedTopic!.title,
    questions: practice.questions.map((question) => {
      const next = byKey.get(question.lessonId + "/" + question.blockId + "/" + question.index);
      return next ? { ...question, ...next } : question;
    }),
    translation: combinedStatus([
      presentedTopic!.translation,
      ...presentedLessons
        .filter((lesson) => quizLessonIds.has(lesson.id))
        .map((lesson) => lesson.translation),
    ]),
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

export async function translatedQuizFeedback(
  data: UserData,
  lessonId: string,
  blockId: string,
  feedback: { correctIndex: number; explanation?: string }[],
  trackRef: string | undefined,
  uiLocale: string,
) {
  const lesson = await data.getLesson(lessonId);
  if (!lesson) return feedback;
  const track = await data.trackForTopic(lesson.topicId, trackRef);
  const readingLanguage = track ? resolveReadingLanguage(track, uiLocale) : lesson.language;
  const [presented] = withLang(
    TranslationLanguage.safeParse(readingLanguage).success
      ? await data.presentLessons([lesson], readingLanguage)
      : untranslated([lesson], readingLanguage),
    readingLanguage,
  );
  const quiz = presented?.blocks.find((block) => block.id === blockId && block.type === "quiz");
  if (quiz?.type !== "quiz") return feedback;
  return feedback.map((item, index) => ({
    correctIndex: item.correctIndex,
    explanation: quiz.questions[index]?.explanation ?? item.explanation,
  }));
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
