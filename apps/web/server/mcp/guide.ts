import { canonicalHash, type ProfileQuestionnaire } from "@startodel/core";
import ru from "../../i18n/locales/ru.json";
import { primaryReviewCount } from "../../shared/next-step";
import { nextStep } from "../lib/next-step";
import sections from "./guide.generated.json";
import { resolveTrack, type ToolCatalog, type UserData } from "./register";
export { sections };

export function deriveContractVersion(tools: ToolCatalog, guide: readonly object[]) {
  return canonicalHash({ tools, guide }).slice(0, 12);
}

function catalogEntry({ id, uri, title }: (typeof sections)[number]) {
  const name = id.replace(/^references\//, "");
  return { name, uri, title, kind: name === id ? "chapter" : "reference" };
}
const catalog = sections.map(catalogEntry);
const names = catalog.map(({ name }) => name);
if (new Set(names).size !== names.length) throw new Error("Guide short names must be unique");

export function readGuide(name?: string) {
  if (name === undefined) return catalog;
  const match = sections.find(
    (s) => s.id === name || s.uri === name || s.id === `references/${name}`,
  );
  if (!match) {
    throw new RangeError(
      `Unknown guide name ${JSON.stringify(name)}. Valid names: ${names.join(", ")}.`,
    );
  }
  return { ...catalogEntry(match), body: match.body };
}

function section(id: string) {
  const match = sections.find((s) => s.id === id);
  if (!match) throw new Error(`Missing guide section ${id}`);
  return match;
}
const introduction = (body: string) => body.split("\n\n")[1]!;
export const instructions = introduction(section("platform").body);

const gradeLevels = {
  junior: "beginner",
  middle: "intermediate",
  senior: "senior",
  lead: "senior",
} as const;

// Prefer the learner's grade. With years alone use under 2, 2 through 4, and 5 or more.
export function levelHint(experience: ProfileQuestionnaire["experience"], years: number | null) {
  if (experience) return gradeLevels[experience];
  if (years === null) return null;
  if (years < 2) return "beginner";
  return years < 5 ? "intermediate" : "senior";
}

function russianReason(step: ReturnType<typeof nextStep>, scoped: boolean) {
  if ("suggestions" in step)
    return "Можно изучать: " + step.suggestions.map((t) => `${t.title} (${t.slug})`).join(", ");
  if ("authorTopic" in step) return `Напишите уроки для темы ${step.authorTopic}.`;
  switch (step.id) {
    case "first-steps":
      return "Анкета при настройке профиля ещё не заполнена.";
    case "build-track-technology":
      return "У вас пока нет треков. Начните публичный трек или расскажите, что хотите изучить.";
    case "review-loop":
      return `Пора повторить темы: ${primaryReviewCount(step.state.dueReviews, step.secondaryReview)}.`;
    case "grill-session":
      return `Продолжите «${step.title}». Без ответа: ${step.unanswered}. Ожидают оценки: ${step.waiting}.`;
    default:
      if ("href" in step) return ru.track.awaitingExplanation;
      if (scoped) return "В этом треке пока нет тем с уроками, готовых к изучению.";
      return "Пока нет тем, готовых к изучению. Проверьте предварительные требования или спланируйте следующий трек.";
  }
}

export async function guide(data: UserData, contractVersion: string, track?: string) {
  const selected = track ? await resolveTrack(track, data.getTrack) : undefined;
  if (track && !selected) return;
  const [learning, authoring] = await Promise.all([
    data.getNextStepState(selected?.id),
    selected && data.getTrackAuthoring(selected.id),
  ]);
  const { profile } = learning;
  const step = nextStep(learning);
  const { state, id } = step;
  const russian = profile?.preferredLanguage === "ru";
  let why = russian ? russianReason(step, !!selected) : step.why;
  const first = authoring?.next[0];
  if (first) {
    const action = russian
      ? `Напишите уроки для оставшихся тем. Начните с ${first.slug}.`
      : `Write Lessons for the remaining Topics now. Start with ${first.slug}.`;
    why = "authorTopic" in step && first.slug === step.authorTopic ? action : `${why} ${action}`;
  }
  const {
    experience = null,
    yearsOfExperience = null,
    stack = [],
    goals = [],
    notes = null,
    preferredLanguage = null,
  } = profile ?? {};
  const current = section(id);
  const related: Record<string, string[]> = {
    "first-steps": ["platform"],
    "build-track-technology": ["build-track-from-repo", "lessons-and-blocks"],
    "agent-workflow": ["lessons-and-blocks"],
  };
  const relatedSections = new Set(related[id]);
  if (selected && (!state.topics || first)) relatedSections.add("build-track-technology");
  relatedSections.delete(id);
  const tools = [...introduction(current.body).matchAll(/`([a-z]+_[a-z_]+)`/g)].map((m) => m[1]);
  if (first && !tools.includes("create_lesson")) tools.unshift("create_lesson");
  return {
    contractVersion,
    state,
    secondaryReview: step.secondaryReview,
    learnerContext: {
      experience,
      yearsOfExperience,
      stack,
      goals,
      notes,
      preferredLanguage,
      levelHint: levelHint(experience, yearsOfExperience),
    },
    nextSteps: [
      {
        id,
        title: current.title,
        why,
        tools,
        ...("topicId" in step && { topicId: step.topicId }),
        ...("trackId" in step && { trackId: step.trackId }),
        ...("href" in step && { href: step.href }),
        ...("lessonId" in step && { lessonId: step.lessonId }),
        ...("sessionId" in step && { sessionId: step.sessionId }),
      },
    ],
    ...(authoring && {
      authoring: {
        track: authoring.track,
        totalTopics: authoring.totalTopics,
        emptyTopics: authoring.emptyTopics,
        nextTopics: authoring.next,
      },
    }),
    guideSections: [current, ...Array.from(relatedSections, section), section("rules")],
  };
}
