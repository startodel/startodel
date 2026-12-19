import { scoreTrack, type AuditItem, type VerificationItem } from "@startodel/core";
import { trackChecks } from "./track-check.ts";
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
          const checks = trackChecks(tx, ownerId);
          const checked = await checks.checkTrackWithContent(trackId);
          if (!checked) return;
          const { track, topics, exercises, report } = checked;
          const available = new Set([track.language, ...track.availableLanguages]);
          const targetLanguages = [
            ...new Set([track.language, ...(options.targetLanguages ?? available)]),
          ];
          if (targetLanguages.some((tag) => !available.has(tag)))
            throw new RangeError("Language is not an Available Language of this Track");
          const audit = await auditsForOwner(tx, ownerId, auditHash).getTrackAudit(trackId, report);
          const translations = await checks.getTranslationStatus(trackId);
          if (!audit || !translations) return;
          return scoreTrack({
            track,
            topics,
            exercises,
            report,
            verifications: verified,
            audit: { inviteReady: audit.inviteReady, items: auditItems(audit) },
            translations,
            targetLanguages,
            singleLanguageRequested:
              options.targetLanguages !== undefined && new Set(options.targetLanguages).size === 1,
          });
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    },
  };
}
