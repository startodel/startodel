import { LEGAL_TERMS_VERSION } from "@startodel/core";
import { eq } from "drizzle-orm";
import type { Transaction } from "./owned.ts";
import { termsAcceptances, users } from "./schema.ts";

export async function recordTermsAcceptance(
  tx: Transaction,
  userId: string,
  source: "onboarding" | "publish",
  acceptedAt = new Date(),
) {
  await tx
    .update(users)
    .set({ acceptedTermsVersion: LEGAL_TERMS_VERSION, acceptedTermsAt: acceptedAt })
    .where(eq(users.id, userId));
  await tx.insert(termsAcceptances).values({
    userId,
    document: "terms",
    version: LEGAL_TERMS_VERSION,
    acceptedAt,
    source,
  });
}
