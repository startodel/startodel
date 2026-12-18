import { forUser, type Connection } from "@startodel/db";
import { exerciseAuditHasher } from "../src/track-exercise-audits.ts";

export const auditTestSecret = "exercise-audit-fixture-only";
export const fixtureAuditHash = exerciseAuditHasher(auditTestSecret);
export function forAuditTestUser(db: Connection, userId: string) {
  return forUser(db, userId, undefined, undefined, auditTestSecret);
}

export async function auditTrackGreen(author: ReturnType<typeof forUser>, trackId: string) {
  const { lessons, exercises } = (await author.getTrackAudit(trackId))!;
  const run = (await author.startAuditRun(trackId))!;
  await author.recordBlockAudits(run.id, [
    ...lessons.flatMap((lesson) =>
      lesson.blocks.map(({ blockId, hash }) => ({
        lessonId: lesson.id,
        blockId,
        hash,
        level: "green" as const,
      })),
    ),
    ...exercises.map(({ exerciseId, hash }) => ({ exerciseId, hash, level: "green" as const })),
  ]);
  await author.finishAuditRun(run.id);
}
