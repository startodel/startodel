import type { forUser } from "@startodel/db";

export async function auditTrackGreen(author: ReturnType<typeof forUser>, trackId: string) {
  const { lessons } = (await author.getTrackAudit(trackId))!;
  const run = (await author.startAuditRun(trackId))!;
  await author.recordBlockAudits(
    run.id,
    lessons.flatMap((lesson) =>
      lesson.blocks.map(({ blockId, hash }) => ({
        lessonId: lesson.id,
        blockId,
        hash,
        level: "green",
      })),
    ),
  );
  await author.finishAuditRun(run.id);
}
