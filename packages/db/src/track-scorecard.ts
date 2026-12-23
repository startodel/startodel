import {
  scoreTrack,
  TranslationLanguage,
  type AuditItem,
  type LanguageTranslationStatus,
  type VerificationItem,
} from "@startodel/core";
import { loadTrackCheckSnapshot, type trackChecks } from "./track-check.ts";
import { scorecardEvidence } from "./probe-evidence.ts";
import { auditsForOwner } from "./content-audit.ts";
import { runnerVerificationsForOwner } from "./runner-verifications.ts";
import type { ExerciseAuditHash } from "./track-exercise-audits.ts";
import type { Connection } from "./index.ts";

type Snapshot = NonNullable<
  Awaited<ReturnType<ReturnType<typeof auditsForOwner>["getTrackAudit"]>>
>;
function auditItems(audit: Snapshot) {
  const result: AuditItem[] = [];
  function subject(
    subject: string,
    targetKind: AuditItem["targetKind"],
    id: string,
    f: { checked: boolean; level: AuditItem["level"] | null } | null,
    lessonId?: string,
  ) {
    if (f)
      result.push({
        group: "subjects",
        targetKind,
        id,
        subject,
        level: f.checked && f.level ? f.level : "unchecked",
        lessonId,
      });
  }
  for (const lesson of audit.lessons)
    for (const b of lesson.blocks)
      result.push({
        group: "blocks",
        targetKind: "block",
        id: b.blockId,
        lessonId: lesson.id,
        subject: "block",
        level: b.level,
      });
  for (const e of audit.exercises)
    result.push({
      group: "exercises",
      targetKind: "exercise",
      id: e.exerciseId,
      subject: "exercise",
      level: e.level,
    });
  const a = audit.subjects;
  if (a.track) subject("track_text", "track", a.track.trackId, a.track);
  subject("track_flow", "track", a.trackFlow.trackId, a.trackFlow);
  for (const t of a.topics) subject("topic_summary", "topic", t.topicId, t);
  for (const t of a.topicFlows) subject("topic_flow", "topic", t.topicId, t);
  for (const l of a.lessons) {
    subject("lesson_summary", "lesson", l.lessonId, l.summary);
    subject("lesson_flow", "lesson", l.lessonId, l.flow);
    for (const t of l.terms) subject("lesson_term", "term", t.termId, t, l.lessonId);
  }
  return result;
}
type TranslationStatusReport = NonNullable<
  Awaited<ReturnType<ReturnType<typeof trackChecks>["getTranslationStatus"]>>
>;
function mergeLanguageStatuses<T extends LanguageTranslationStatus>(
  current: readonly T[],
  extra: readonly T[],
) {
  const seen = new Set(current.map((row) => row.language));
  return [...current, ...extra.filter((row) => !seen.has(row.language))];
}
function mergeDraftTranslations(
  base: TranslationStatusReport,
  draft: TranslationStatusReport,
): TranslationStatusReport {
  return {
    ...base,
    track: { languages: mergeLanguageStatuses(base.track.languages, draft.track.languages) },
    topics: base.topics.map((topic) => ({
      ...topic,
      languages: mergeLanguageStatuses(
        topic.languages,
        draft.topics.find((row) => row.id === topic.id)?.languages ?? [],
      ),
    })),
    lessons: base.lessons.map((lesson) => ({
      ...lesson,
      languages: mergeLanguageStatuses(
        lesson.languages,
        draft.lessons.find((row) => row.id === lesson.id)?.languages ?? [],
      ),
    })),
    ...(base.exercises && {
      exercises: base.exercises.map((exercise) => ({
        ...exercise,
        languages: mergeLanguageStatuses(
          exercise.languages,
          draft.exercises?.find((row) => row.exerciseId === exercise.exerciseId)?.languages ?? [],
        ),
      })),
    }),
  };
}
function allowedTargetLanguage(tag: string, available: ReadonlySet<string>, owner: boolean) {
  if (available.has(tag)) return true;
  return owner && TranslationLanguage.safeParse(tag).success;
}
export function trackScorecards(db: Connection, ownerId: string, auditHash: ExerciseAuditHash) {
  return {
    getTrackScorecard(trackId: string, options: { targetLanguages?: readonly string[] } = {}) {
      // The graph, current audit hashes, translations and verification rows describe one revision.
      return db.transaction(
        async (tx) => {
          const verified: VerificationItem[] = [];
          const proof = await runnerVerificationsForOwner(tx, ownerId).summary(trackId, (item) =>
            verified.push(item),
          );
          if (!proof) return;
          const snapshot = await loadTrackCheckSnapshot(tx, ownerId, trackId);
          if (!snapshot) return;
          const checked = await snapshot.checkTrackWithContent();
          if (!checked) return;
          const { track, topics, exercises, report } = checked;
          const available = new Set([track.language, ...track.availableLanguages]);
          const owner = !track.enrolled;
          const targetLanguages = [
            ...new Set([track.language, ...(options.targetLanguages ?? available)]),
          ];
          if (targetLanguages.some((tag) => !allowedTargetLanguage(tag, available, owner)))
            throw new RangeError("Language is not an Available Language of this Track");
          const unpublishedLanguages = targetLanguages.filter((tag) => !available.has(tag));
          const audit = await auditsForOwner(tx, ownerId, auditHash).getTrackAudit(
            trackId,
            report,
            checked.external,
          );
          if (!audit) return;
          let translations = snapshot.getTranslationStatus();
          for (const language of unpublishedLanguages) {
            const draft = snapshot.getTranslationStatus(language);
            translations = mergeDraftTranslations(translations, draft);
          }
          return scoreTrack({
            track,
            teaching: await scorecardEvidence(tx, ownerId, trackId, {
              external: checked.external,
              lessons: new Map(topics.flatMap((t) => t.lessons.map((l) => [l.id, l] as const))),
            }),
            topics,
            edges: checked.edges,
            exercises,
            report,
            verifications: verified,
            audit: {
              inviteReady: audit.inviteReady,
              items: auditItems(audit),
              lessons: audit.lessons,
              latestRubric: audit.latestRubric,
            },
            translations,
            targetLanguages,
            unpublishedLanguages,
            singleLanguageRequested:
              options.targetLanguages !== undefined && new Set(options.targetLanguages).size === 1,
          });
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
