import { canonicalHash, type RetractProbeIsolation } from "@startodel/core";
import { and, eq, max } from "drizzle-orm";
import type { Connection } from "./index.ts";
import { ownedId } from "./owned.ts";
import {
  isolations,
  latestRetraction,
  retractionHash,
  verifiedRetraction,
} from "./probe-isolation.ts";
import { challengeHash, proposalHash } from "./probe-validity.ts";
import {
  tracks,
  probeRetractions as corrections,
  probeEvidence as events,
  probeVersions,
} from "./schema.ts";

type Event = typeof events.$inferSelect;
export function eventHash(record: Omit<Event, "createdAt" | "commitment">) {
  return canonicalHash({ kind: "evidence:event", protocol: 1, record });
}

export function verify({ createdAt: _createdAt, commitment, ...record }: Event) {
  if (record.binding.protocol !== 1 || eventHash(record) !== commitment)
    throw new RangeError("Evidence commitment mismatch.");
}

// Serialize with challenge, freeze and adjudication. This references a
// historical commitment even when the original Lesson is no longer readable.
export async function retract(
  tx: Connection,
  userId: string,
  { trackId, retryKey, ...correction }: RetractProbeIsolation,
) {
  const [track] = await tx
    .select({ id: tracks.id })
    .from(tracks)
    .where(ownedId(tracks, userId, trackId))
    .for("update");
  if (!track) return;
  const owned = and(eq(corrections.userId, userId), eq(corrections.trackId, trackId));
  const [prior] = await tx
    .select()
    .from(corrections)
    .where(and(owned, eq(corrections.retryKey, retryKey)));
  if (prior) {
    const { ordinal, afterEvidence, commitment } = verifiedRetraction(prior);
    if (canonicalHash(prior.correction) !== canonicalHash(correction))
      throw new RangeError("Retry key already used for a different request.");
    return { ordinal, afterEvidence, commitment };
  }
  const { versionId, challengeId, target } = correction;
  const report = (await isolations(tx, userId, trackId, [challengeId])).get(challengeId);
  if (!report || report.challenge.versionId !== versionId) return;
  const { challenge, isolation } = report;
  const [version] = await tx
    .select()
    .from(probeVersions)
    .where(
      and(
        eq(probeVersions.userId, userId),
        eq(probeVersions.trackId, trackId),
        eq(probeVersions.id, versionId),
      ),
    );
  if (
    !version ||
    proposalHash(version) !== version.commitment ||
    challengeHash(challenge) !== challenge.commitment ||
    challenge.challenge.commitment !== version.commitment
  )
    throw new RangeError("Invalid probe commitment.");
  const history = and(eq(events.userId, userId), eq(events.trackId, trackId));
  let original = challenge.challenge.isolation;
  let expected = challenge.commitment;
  if (target.kind === "freeze") {
    const [freeze] = await tx
      .select()
      .from(events)
      .where(
        and(
          history,
          eq(events.caseId, target.caseId),
          eq(events.ordinal, target.first),
          eq(events.challengeId, challengeId),
          eq(events.versionId, versionId),
        ),
      );
    if (!freeze) return;
    verify(freeze);
    if (freeze.entry.operation !== "freeze" || freeze.binding.challenge !== challenge.commitment)
      throw new RangeError("Expected the frozen first response.");
    original = freeze.entry.isolation;
    expected = freeze.commitment;
  }
  if (expected !== correction.commitment || original !== "reported_fresh")
    throw new RangeError("Expected the exact commitment of a reported_fresh attestation.");
  if (isolation.retractions.some((r) => r.correction.target.kind === target.kind))
    throw new RangeError(
      "Isolation already retracted. Replay the original request to recover its receipt.",
    );
  const [latest] = await tx
    .select({ ordinal: max(events.ordinal) })
    .from(events)
    .where(history);
  const ordinal = (await latestRetraction(tx, userId, trackId)) + 1;
  const afterEvidence = latest?.ordinal ?? 0;
  const record = {
    userId,
    trackId: track.id,
    ordinal,
    afterEvidence,
    versionId,
    challengeId,
    caseId: target.kind === "freeze" ? challenge.caseId : null,
    first: target.kind === "freeze" ? target.first : null,
    retryKey,
    correction,
  };
  const commitment = retractionHash(record);
  await tx.insert(corrections).values({ ...record, commitment });
  return { ordinal, afterEvidence, commitment };
}
