import { createHash, randomBytes, randomUUID } from "node:crypto";
import { InviteCodeBatch } from "@startodel/core";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId, referencedRows } from "./owned.ts";
import { enrollments, inviteCodes, tracks, users } from "./schema.ts";

export function inviteCodeHash(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

export function inviteCodesForOwner(db: Connection, ownerId: string) {
  const owned = (trackId: string) =>
    and(eq(inviteCodes.ownerId, ownerId), eq(inviteCodes.trackId, trackId));
  return {
    async issueInviteCodes(trackId: string, input: InviteCodeBatch) {
      const { count, label } = InviteCodeBatch.parse(input);
      const batchId = randomUUID();
      const codes = Array.from({ length: count }, () => {
        const code = randomBytes(10).toString("hex");
        return { id: randomUUID(), code, codeTail: code.slice(-4), label, batchId };
      });
      const inserted = await referencedRows(
        db
          .insert(inviteCodes)
          .values(
            codes.map(({ code, ...row }) => ({
              ...row,
              trackId,
              ownerId,
              codeHash: inviteCodeHash(code),
            })),
          )
          .returning({ id: inviteCodes.id }),
      );
      if (inserted) return codes;
    },
    async listInviteCodes(trackId: string) {
      if (!(await db.$count(tracks, ownedId(tracks, ownerId, trackId)))) return;
      return db
        .select({
          id: inviteCodes.id,
          batchId: inviteCodes.batchId,
          label: inviteCodes.label,
          codeTail: inviteCodes.codeTail,
          createdAt: inviteCodes.createdAt,
          redeemedAt: inviteCodes.redeemedAt,
          revokedAt: inviteCodes.revokedAt,
          redeemer: users.handle,
          status: sql<
            "unused" | "redeemed" | "revoked"
          >`case when ${inviteCodes.revokedAt} is not null then 'revoked' when ${inviteCodes.redeemedAt} is not null then 'redeemed' else 'unused' end`,
        })
        .from(inviteCodes)
        .leftJoin(users, eq(users.id, inviteCodes.redeemedBy))
        .where(owned(trackId))
        .orderBy(desc(inviteCodes.createdAt), inviteCodes.batchId, inviteCodes.id);
    },
    revokeInviteCode(trackId: string, codeId: string) {
      return db.transaction(async (tx) => {
        const match = and(owned(trackId), eq(inviteCodes.id, codeId));
        const [code] = await tx
          .select({
            id: inviteCodes.id,
            enrollmentId: inviteCodes.enrollmentId,
            redeemedBy: inviteCodes.redeemedBy,
            revokedAt: inviteCodes.revokedAt,
          })
          .from(inviteCodes)
          .where(match)
          .for("update");
        if (!code) return;
        if (code.revokedAt) return { id: code.id, revokedAt: code.revokedAt };
        const now = new Date();
        await tx.update(inviteCodes).set({ revokedAt: now }).where(match);
        if (code.enrollmentId && code.redeemedBy)
          await tx
            .update(enrollments)
            .set({ leftAt: now, revokedAt: now, updatedAt: now })
            .where(
              and(
                eq(enrollments.trackId, trackId),
                eq(enrollments.userId, code.redeemedBy),
                eq(enrollments.id, code.enrollmentId),
              ),
            );
        return { id: code.id, revokedAt: now };
      });
    },
  };
}
