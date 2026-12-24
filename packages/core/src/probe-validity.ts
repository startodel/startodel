import { z } from "zod";
import { BlockId, NonemptyText, TrackLanguage } from "./content.ts";

const digest = z.string().regex(/^[0-9a-f]{64}$/);
// Preserve whitespace, including code indentation. PostgreSQL jsonb requires
// Unicode scalar strings without NUL.
const text = (max = 1200) =>
  NonemptyText.max(max).refine((s) => !s.includes("\0") && s.isWellFormed(), "Invalid text");
export { text as probeText };
export const ProbeClaim = z.strictObject({
  kind: z.literal("claim"),
  ref: z.string().regex(/^[0-9a-f]{24}$/),
  field: text(100),
  start: z.int().nonnegative(),
  text: text(),
});
const partId = BlockId;
const target = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("objective"),
    position: z.int().min(0).max(7),
    text: text(160),
  }),
  ProbeClaim,
]);

export const REVIEW_EARLIER_LIMIT = 6;
export const ProbeProposal = z.strictObject({
  predecessorId: z.guid().optional(),
  lessonId: z.guid(),
  blockId: BlockId,
  side: z.enum(["before", "after"]),
  language: TrackLanguage.optional(),
  earlierLessonIds: z.array(z.guid()).min(1).max(REVIEW_EARLIER_LIMIT).optional(),
  snapshot: digest,
  allowedPriors: z.array(text(300)).max(12),
  parts: z
    .array(
      z.strictObject({
        partId,
        scope: z.enum(["core", "extension"]),
        target,
        aim: text(300),
        stem: text(2400),
        problemFacts: text(),
        principle: text(),
        acceptance: text(),
      }),
    )
    .min(1)
    .max(6),
});
export type ProbeProposal = z.infer<typeof ProbeProposal>;

export const ProbeChallenge = z.strictObject({
  versionId: z.guid(),
  commitment: digest,
  isolation: z.enum(["reported_fresh", "unknown", "self_review", "contaminated"]),
  parts: z
    .array(
      z.strictObject({
        partId,
        assumptions: text(),
        principle: text(),
        alternative: text(),
        reasoning: text(),
        premiseComparison: text(),
        decision: z.enum(["valid", "defect", "uncertain"]),
      }),
    )
    .min(1)
    .max(6),
});
export type ProbeChallenge = z.infer<typeof ProbeChallenge>;

const ordinal = z.int().positive().max(2147483647);
const correction = z.strictObject({
  versionId: z.guid(),
  challengeId: z.guid(),
  commitment: digest,
  target: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("challenge") }),
    z.strictObject({ kind: z.literal("freeze"), caseId: z.guid(), first: ordinal }),
  ]),
  isolation: ProbeChallenge.shape.isolation.exclude(["reported_fresh"]),
  reason: text(),
  evidence: text(2400),
});
export const RetractProbeIsolation = correction.extend({ trackId: z.guid(), retryKey: text(128) });
export type RetractProbeIsolation = z.infer<typeof RetractProbeIsolation>;
export const RetractionReceipt = z.strictObject({
  ordinal,
  afterEvidence: z.int().nonnegative(),
  commitment: digest,
});
export const ProbeRetraction = RetractionReceipt.extend({
  createdAt: z.string(),
  correction,
});
export type ProbeRetraction = z.infer<typeof ProbeRetraction>;
export const ProbeIsolation = z.strictObject({
  challenge: ProbeChallenge.shape.isolation,
  response: ProbeChallenge.shape.isolation.optional(),
  assurance: z.enum(["self_reported", "diagnostic"]),
  retractions: z.array(ProbeRetraction).max(2),
});
export type ProbeIsolation = z.infer<typeof ProbeIsolation>;

export const ProbeWrite = z.strictObject({
  trackId: z.guid(),
  retryKey: text(128),
  batch: z.discriminatedUnion("operation", [
    z.strictObject({
      operation: z.literal("propose"),
      entries: z.array(ProbeProposal).min(1).max(5),
    }),
    z.strictObject({
      operation: z.literal("challenge"),
      entries: z.array(ProbeChallenge).min(1).max(5),
    }),
  ]),
});
export type ProbeWrite = z.infer<typeof ProbeWrite>;

export const ProbeLookup = z.strictObject({ trackId: z.guid(), versionId: z.guid() });
export const ProbeHistory = ProbeLookup.extend({ after: z.int().nonnegative().optional() });
export type ProbeHistory = z.infer<typeof ProbeHistory>;
export const ProbeDispatch = ProbeLookup.extend({ challengeId: z.guid() });
export type ProbeDispatch = z.infer<typeof ProbeDispatch>;

export const ProbeReceipts = z.strictObject({
  receipts: z
    .array(
      z.strictObject({
        versionId: z.guid(),
        commitment: digest,
        challengeId: z.guid().optional(),
        eligible: z.boolean(),
      }),
    )
    .min(1)
    .max(5),
});
export type ProbeReceipts = z.infer<typeof ProbeReceipts>;

// An index into the private histories, never a summary verdict. One row per
// challenge (or the proposal alone), so even a single version can span pages.
const probeCursor = z.strictObject({
  versionId: z.guid(),
  ordinal: z.int().nonnegative().max(2147483647),
  binding: digest,
});
export const TrackProbes = z.strictObject({ trackId: z.guid(), cursor: probeCursor.optional() });
export type TrackProbes = z.infer<typeof TrackProbes>;
export const TrackProbePage = z.strictObject({
  scan: digest,
  rows: z
    .array(
      z.strictObject({
        ...ProbeProposal.pick({
          lessonId: true,
          blockId: true,
          side: true,
          language: true,
          earlierLessonIds: true,
        }).shape,
        versionId: z.guid(),
        ordinal: probeCursor.shape.ordinal,
        challengeId: z.guid().optional(),
        caseId: z.guid().optional(),
        first: z.int().positive().optional(),
        isolation: ProbeIsolation.omit({ retractions: true })
          .extend({ retractions: z.array(ordinal).max(2) })
          .optional(),
        partial: z.boolean(),
        disputed: z.boolean(),
        superseded: z.boolean(),
        stale: z.string().optional(),
        parts: z
          .array(
            ProbeProposal.shape.parts.element
              .pick({
                partId: true,
                scope: true,
                aim: true,
              })
              .extend({
                objectivePosition: z.int().nonnegative().optional(),
                hasJudgment: z.boolean(),
              }),
          )
          .min(1)
          .max(6),
        step: z.enum(["history", "limited", "challenge", "unfrozen", "adjudicate", "inspect"]),
      }),
    )
    .max(5),
  nextCursor: probeCursor.optional(),
});
export type TrackProbePage = z.infer<typeof TrackProbePage>;
