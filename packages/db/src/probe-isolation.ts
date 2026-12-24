import {
  canonicalHash,
  type ProbeChallenge,
  type ProbeIsolation,
  type ProbeRetraction,
} from "@startodel/core";
import { and, eq, inArray, isNull, max, sql } from "drizzle-orm";
import type { Connection } from "./index.ts";
import {
  probeChallenges as checks,
  probeEvidence as events,
  probeRetractions as corrections,
} from "./schema.ts";

type Retraction = typeof corrections.$inferSelect;
type Isolation = ProbeChallenge["isolation"];

export function retractionHash(record: Omit<Retraction, "createdAt" | "commitment">) {
  return canonicalHash({ kind: "probe:retraction", protocol: 1, record });
}

export function verifiedRetraction({
  createdAt,
  commitment,
  ...record
}: Retraction): ProbeRetraction {
  if (retractionHash(record) !== commitment)
    throw new RangeError("Retraction commitment mismatch.");
  const { ordinal, afterEvidence, correction } = record;
  return { ordinal, afterEvidence, correction, commitment, createdAt: createdAt.toISOString() };
}

// Read both attestations together, including challenges with no packet.
// At most two corrections per challenge. Never alter the committed records.
export async function isolations(
  tx: Connection,
  userId: string,
  trackId: string,
  challengeIds: string[],
) {
  const result = new Map<
    string,
    { challenge: typeof checks.$inferSelect; isolation: ProbeIsolation }
  >();
  if (!challengeIds.length) return result;
  const rows = await tx
    .select({
      challenge: checks,
      response: sql<Isolation | null>`${events.entry}->>'isolation'`,
      correction: corrections,
    })
    .from(checks)
    .leftJoin(
      events,
      and(
        eq(events.userId, userId),
        eq(events.trackId, trackId),
        eq(events.challengeId, checks.id),
        isNull(events.parent),
      ),
    )
    .leftJoin(
      corrections,
      and(
        eq(corrections.userId, userId),
        eq(corrections.trackId, trackId),
        eq(corrections.challengeId, checks.id),
      ),
    )
    .where(
      and(eq(checks.userId, userId), eq(checks.trackId, trackId), inArray(checks.id, challengeIds)),
    )
    .orderBy(corrections.ordinal);
  for (const { challenge, response, correction } of rows) {
    const original = challenge.challenge.isolation;
    const isolation: ProbeIsolation = result.get(challenge.id)?.isolation ?? {
      challenge: original,
      response: response ?? undefined,
      assurance:
        original === "reported_fresh" && (!response || response === "reported_fresh")
          ? "self_reported"
          : "diagnostic",
      retractions: [],
    };
    if (correction) {
      const event = verifiedRetraction(correction);
      isolation.retractions.push(event);
      isolation.assurance = "diagnostic";
      if (event.correction.target.kind === "freeze")
        isolation.response = event.correction.isolation;
      else isolation.challenge = event.correction.isolation;
    }
    result.set(challenge.id, { challenge, isolation });
  }
  return result;
}

export function isolationSummary({ retractions, ...rest }: ProbeIsolation) {
  return { ...rest, retractions: retractions.map((r) => r.ordinal) };
}

// 'after' pages the original register. Signal corrections even on an empty
// continuation, including claims on a different case linked to this repair.
export async function latestRetraction(tx: Connection, userId: string, trackId: string) {
  const [last] = await tx
    .select({ ordinal: max(corrections.ordinal) })
    .from(corrections)
    .where(and(eq(corrections.userId, userId), eq(corrections.trackId, trackId)));
  return last?.ordinal ?? 0;
}
