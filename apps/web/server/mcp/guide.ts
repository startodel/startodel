import { canonicalHash, type ProfileQuestionnaire } from "@startodel/core";
import ru from "../../i18n/locales/ru.json";
import { primaryReviewCount } from "../../shared/next-step";
import { namesRepository, namesTechnology, nextStep } from "../lib/next-step";
import { authorDecision, type AuthorPhase } from "./author-phases";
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
const names = sections.map((item) => catalogEntry(item).name);
if (new Set(names).size !== names.length) throw new Error("Guide short names must be unique");

// Resolve excerpts only inside the chapter visible to this connection.
function excerpts(body: string) {
  return body
    .split(/(?=^## )/m)
    .filter((part) => part.startsWith("## "))
    .map((part) => ({
      heading: part.split("\n", 1)[0]!.slice(3),
      body: part.trimEnd(),
    }));
}

export function readGuide(available: typeof sections, name?: string, heading?: string) {
  if (heading !== undefined && !name) throw new RangeError("Pass name with heading.");
  if (name === undefined) return available.map(catalogEntry);
  const match = available.find(
    (s) => s.id === name || s.uri === name || s.id === `references/${name}`,
  );
  if (!match) {
    throw new RangeError(
      `Unknown guide name ${JSON.stringify(name)}. Valid names: ${available.map((s) => catalogEntry(s).name).join(", ")}.`,
    );
  }
  if (heading === undefined) return { ...catalogEntry(match), body: match.body };
  const parts = excerpts(match.body);
  const part = parts.find((p) => p.heading === heading);
  if (!part)
    throw new RangeError(
      parts.length
        ? "Use an exact heading from this chapter: " + parts.map((p) => p.heading).join(", ")
        : "This chapter has no headings. Omit heading to read it.",
    );
  return { ...catalogEntry(match), ...part };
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
    case "build-track-technology":
      return "У вас пока нет треков. Начните публичный трек или расскажите, что хотите изучить.";
    case "review-loop":
      return `Пора повторить темы: ${primaryReviewCount(step.state.dueReviews, step.secondaryReview)}.`;
    case "grill-session":
      return `Продолжите «${step.title}». Без ответа: ${step.unanswered}. Ожидают оценки: ${step.waiting}.`;
    default:
      if ("readingComplete" in step && step.readingComplete)
        return step.unsolvedExercises
          ? `Все уроки прочитаны. Необязательных задач ещё не решено: ${step.unsolvedExercises}.`
          : "Все уроки прочитаны. На сегодня повторений нет.";
      if ("href" in step) return ru.track.awaitingExplanation;
      if (scoped) return "В этом треке пока нет тем с уроками, готовых к изучению.";
      return "Пока нет тем, готовых к изучению. Проверьте предварительные требования или спланируйте следующий трек.";
  }
}

async function trackGuidance(data: UserData, trackId: string) {
  const subject = await data.getGuideSubject(trackId);
  // A repository can host source material such as historical transcriptions.
  const technology = !!subject && namesTechnology(subject.title);
  return {
    offerRepository: technology || !!subject?.repo,
    programming: technology || !!subject?.hasCode,
  };
}

async function authorGuide(
  data: UserData,
  contractVersion: string,
  selected: Awaited<ReturnType<UserData["getTrack"]>>,
) {
  if (!selected) {
    return {
      contractVersion,
      nextSteps: [
        {
          id: "first-steps",
          title: "Choose a Track",
          why: "Choose a Track you own (enrolled is false). Call get_guide again in author mode with its slug or UUID.",
          tools: ["list_tracks"],
        },
      ],
      guideSections: [section("first-steps"), section("rules")],
    };
  }
  if (selected.enrolled) {
    return {
      contractVersion,
      nextSteps: [
        {
          id: "agent-workflow",
          title: "Study the Track",
          trackId: selected.id,
          why: "This Track is read-only for this token. Read its Lessons and send feedback with a Flag in the app.",
          tools: ["get_track_graph", "get_lesson"],
        },
      ],
      guideSections: [],
    };
  }
  const { id: trackId, audience } = selected;
  const [authoring, [flag], audits, guidance] = await Promise.all([
    data.getTrackAuthoring(trackId),
    data.listFlags("open", trackId).limit(1),
    data.getGuideAudits(selected),
    trackGuidance(data, trackId),
  ]);
  if (!authoring) return;
  const { track, next, totalTopics, emptyTopics } = authoring;
  const first = next[0];
  const nextSteps = [];
  if (first) {
    nextSteps.push({
      id: "lessons-and-blocks",
      title: "Write missing Lessons",
      trackId,
      topicId: first.id,
      why: `${first.slug} has no Lessons. Read teaching-plan via read_guide and check the proposed dependencies before drafting. Write for the Track Audience and ask the author if it is unclear.`,
      tools: ["read_guide", "check_teaching_plan", "create_lesson"],
    });
  }
  if (flag) {
    nextSteps.push({
      id: "rules",
      title: "Address learner feedback",
      trackId,
      flagId: flag.id,
      lessonId: flag.lessonId,
      why: "Read the open Flag on this Lesson. Resolve it after addressing the feedback.",
      tools: ["list_flags", "resolve_flag"],
    });
  }
  if (audits.hasLessonContent) {
    nextSteps.push({
      id: "content-audit",
      kind: "teaching_review",
      title: "Trace the teaching across Lessons and Topics",
      trackId,
      why: "Read teaching-plan via read_guide. Check the saved reading and compare a representative alternative before bulk edits. Before grading, read_guide with name teaching-review. Map every objective to prior knowledge, visible explanations, practice and the next use. Resume all list_track_probes and get_probe_evidence pages. Challenge before dispatch, freeze before judging and recheck repairs. Host isolation is self-reported. Retract compromised claims and separate unknown findings from independent editorial defects. Review Track Exercises separately. Check teaching.core in get_track_scorecard. An unresolved core gap holds flagship even with green audits. Report coverage limits and extensions separately even with a perfect scorecard.",
      tools: [
        "read_guide",
        "check_teaching_plan",
        "get_track_scorecard",
        "get_track_graph",
        "get_track_content",
        "list_track_probes",
        "get_probe_evidence",
        "get_lesson_review_view",
        "record_probe_validity",
        "get_probe_validity",
        "get_probe_packet",
        "record_probe_evidence",
        "retract_probe_isolation",
        "list_track_exercises",
        "get_track_exercise",
      ],
    });
  }
  const { subject, missingTopicFlows, firstMissingTopicId, missingTrackFlow } = audits;
  if (subject === "more") {
    nextSteps.push({
      id: "content-audit",
      title: "Check Lesson Flow Audits",
      trackId,
      why: "Check the full report for remaining unchecked Lesson flows.",
      tools: ["get_track_audit"],
    });
  } else if (subject) {
    nextSteps.push({
      id: "content-audit",
      title: "Run a Content Audit",
      trackId,
      ...subject,
      why: `The ${subject.kind} Subject Audit is ${subject.stale ? "stale" : "unchecked"}. Inspect the original content and record the result with its current hash.`,
      tools: [
        "get_track_content",
        "start_audit_run",
        "record_subject_audits",
        "finish_audit_run",
        "get_track_audit",
      ],
    });
  }
  const startAudit = ["get_track_audit", "get_track_content", "start_audit_run"];
  const flowTools = [...startAudit, "record_subject_audits", "finish_audit_run"];
  if (missingTopicFlows) {
    nextSteps.push({
      id: "content-audit",
      title: "Audit Topic flow",
      kind: "topic_flow",
      trackId,
      topicId: firstMissingTopicId,
      remaining: missingTopicFlows,
      why: "This Topic has no flow audit on this Track. Check subjects.topicFlows in get_track_audit and inspect how the Lessons cover the objectives.",
      tools: flowTools,
    });
  }
  if (missingTrackFlow) {
    nextSteps.push({
      id: "content-audit",
      title: "Audit Track flow",
      kind: "track_flow",
      trackId,
      why: "This Track has no flow audit. Check subjects.trackFlow in get_track_audit and inspect Topic order and prerequisites.",
      tools: flowTools,
    });
  }
  const { subjectIssues, blockIssues } = audits;
  if (subjectIssues === null || blockIssues === null) {
    nextSteps.push({
      id: "content-audit",
      title: "Check current audit findings",
      trackId,
      why: "The guide could not verify every candidate within its reading limit. Use get_track_audit for current findings and unchecked content.",
      tools: ["get_track_audit"],
    });
  } else if (subjectIssues || blockIssues) {
    nextSteps.push({
      id: "content-audit",
      title: "Resolve audit findings",
      kind: "unresolved_findings",
      trackId,
      subjectIssues,
      blockIssues,
      why: "Current audits include yellow or red findings. Read the comments in get_track_audit, then correct and re-audit the affected content.",
      tools: [
        ...startAudit,
        ...(subjectIssues ? ["record_subject_audits"] : []),
        ...(blockIssues ? ["record_block_audits"] : []),
        "finish_audit_run",
      ],
    });
  }
  // The bounded guide read cannot establish rubric freshness. Leave that to the scorecard.
  if (!emptyTopics && audits.hasLessonContent) {
    nextSteps.push({
      id: "content-audit",
      kind: "editorial_readiness",
      title: "Check editorial readiness for flagship",
      trackId,
      why: "Read all editorial.issues in get_track_scorecard (nextActions previews at most 20). An empty list cannot establish teaching support. Check teaching.core. Follow historical issues to both current retests in get_probe_evidence. Compare the cold read and open issues with current grades in get_track_audit. Reassess weak, stale, missing or contradicted findings. After any repairs, start a fresh Audit Run. Reread the full originals, record affected Lesson rubrics and finish with a Track rubric only after reviewing the whole Track.",
      tools: [
        "get_track_scorecard",
        "get_lesson_review_view",
        ...startAudit,
        "record_lesson_rubrics",
        "finish_audit_run",
      ],
    });
  }
  nextSteps.push({
    id: guidance.programming ? "build-track-technology" : "rules",
    title: "Check the Track",
    trackId,
    why: nextSteps.some((step) => step.id === "content-audit")
      ? "Address the audit steps first. Then run check_track, fix every error and fix or justify each warning."
      : "Check the Track after edits. Fix every error and fix or justify each warning.",
    tools: ["check_track"],
  });
  const chapters = new Set(nextSteps.map((step) => step.id));
  if (guidance.offerRepository) chapters.add("build-track-from-repo");
  chapters.add("rules");
  return {
    contractVersion,
    authoring: { track: { ...track, audience }, totalTopics, emptyTopics, nextTopics: next },
    nextSteps,
    guideSections: Array.from(chapters, section),
  };
}

export async function guide(
  data: UserData,
  contractVersion: string,
  track: string | undefined,
  mode: "learn" | "author",
  canAuthor: boolean,
  focus?: { phase: AuthorPhase; available: typeof sections },
) {
  const selected = track ? await resolveTrack(track, data.getTrack) : undefined;
  if (track && !selected) return;
  if (mode === "author") {
    if (!focus || selected?.enrolled) return authorGuide(data, contractVersion, selected);
    const { phase, available } = focus;
    const { reading, ...decision } = authorDecision(phase, selected?.id);
    // A scoped chapter may expose only its introduction. Never suggest a hidden heading.
    const guideSections = reading.flatMap(([id, heading]) => {
      const chapter = available.find((s) => s.id === id);
      if (!chapter || (heading && !excerpts(chapter.body).some((p) => p.heading === heading)))
        return [];
      return [{ id, uri: chapter.uri, heading }];
    });
    return {
      contractVersion,
      phase,
      nextSteps: [{ id: phase, trackId: selected?.id, ...decision }],
      guideSections,
    };
  }
  const [learning, authoring] = await Promise.all([
    data.getNextStepState(selected?.id),
    canAuthor && selected ? data.getTrackAuthoring(selected.id) : undefined,
  ]);
  const { profile } = learning;
  const step = nextStep(learning);
  const { state } = step;
  const id =
    !canAuthor && (step.id === "first-steps" || step.id === "build-track-technology")
      ? "agent-workflow"
      : step.id;
  const russian = profile?.preferredLanguage === "ru";
  let why = russian ? russianReason(step, !!selected) : step.why;
  if (!canAuthor && ("authorTopic" in step || learning.nextStep.kind === "plan"))
    why = russian
      ? "Пока нет тем с уроками, готовых к изучению."
      : "No Topics with Lessons are ready to study.";
  const blockedOwner =
    canAuthor &&
    selected &&
    !selected.enrolled &&
    state.topics > 0 &&
    (learning.nextStep.kind === "plan" ||
      (learning.nextStep.kind === "awaiting_author" && !learning.nextStep.topic));
  if (blockedOwner) {
    why += russian
      ? " Вызовите check_track и проверьте, нет ли зависимостей от тем вне трека."
      : " Run check_track to look for prerequisites outside the Track.";
  }
  const first = authoring?.next[0];
  if (first) {
    const action = russian
      ? `Прочитайте teaching-plan через read_guide и проверьте план в check_teaching_plan. Напишите уроки для оставшихся тем. Начните с ${first.slug}.`
      : `Read teaching-plan via read_guide and use check_teaching_plan before drafting. Write Lessons for the remaining Topics. Start with ${first.slug}.`;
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
  // Never apply an old software goal to a different Track. An unscoped study
  // step still identifies the actual Track the learner is about to open.
  const trackId = selected?.id ?? ("trackId" in step ? step.trackId : undefined);
  const firstSoftwareTrack = id === "build-track-technology";
  const { offerRepository, programming } = trackId
    ? await trackGuidance(data, trackId)
    : {
        offerRepository:
          firstSoftwareTrack || (id === "first-steps" && goals.some(namesRepository)),
        programming: firstSoftwareTrack,
      };
  const current = section(id);
  const related: Record<string, string[]> = {
    "first-steps": ["build-track-technology"],
    "build-track-technology": ["lessons-and-blocks", "first-steps"],
    "agent-workflow": ["lessons-and-blocks"],
  };
  const relatedSections = new Set(related[id]);
  if (selected && (!state.topics || first)) relatedSections.add("build-track-technology");
  if (offerRepository) relatedSections.add("build-track-from-repo");
  relatedSections.delete(id);
  const tools =
    id === "first-steps"
      ? ["get_profile", "list_topics", "create_track"]
      : [...introduction(current.body).matchAll(/`([a-z]+_[a-z_]+)`/g)].map((m) => m[1]);
  if (blockedOwner && !tools.includes("check_track")) tools.unshift("check_track");
  if (first && !tools.includes("create_lesson")) tools.unshift("create_lesson");
  if (first) tools.unshift("read_guide", "check_teaching_plan");
  return {
    contractVersion,
    state,
    secondaryReview: step.secondaryReview,
    learnerContext: {
      goals,
      notes,
      preferredLanguage,
      ...(programming && {
        experience,
        yearsOfExperience,
        stack,
        levelHint: levelHint(experience, yearsOfExperience),
      }),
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
