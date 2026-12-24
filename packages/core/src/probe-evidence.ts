import { z } from "zod";
import { BlockId, TrackLanguage } from "./content.ts";
import {
  ProbeChallenge,
  ProbeClaim,
  ProbeIsolation,
  ProbeProposal,
  ProbeReceipts,
  probeText as text,
} from "./probe-validity.ts";

const digest = ProbeProposal.shape.snapshot;
const ordinal = z.int().positive().max(2147483647);
const ref = z.string().regex(/^[0-9a-f]{24}$/);
const span = z.strictObject({
  lessonRef: ref,
  ref,
  field: text(100),
  start: z.int().nonnegative(),
  text: text(600),
});
const freeze = z.strictObject({
  operation: z.literal("freeze"),
  versionId: z.guid(),
  challengeId: z.guid(),
  snapshot: digest,
  isolation: ProbeChallenge.shape.isolation,
  response: text(16000),
  parts: z
    .array(
      z.strictObject({
        number: z.int().min(1).max(6),
        finding: z.enum(["supported", "unsupported", "uncertain"]),
        citations: z.array(span).max(8),
        outsideKnowledge: text().optional(),
        objection: text().optional(),
        missingLink: text().optional(),
      }),
    )
    .min(1)
    .max(6),
});
const location = z.strictObject({
  lessonId: z.guid(),
  blockId: BlockId,
  at: z.enum(["block", "before", "after"]),
});
export const EvidenceJudgment = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.enum(["supported", "reviewer_error", "disagreement", "insufficient"]) }),
  z.strictObject({ kind: z.literal("probe_defect"), failedCondition: text() }),
  z.strictObject({ kind: z.literal("teaching_gap"), failedCondition: text(), target: location }),
]);
const adjudicate = z.strictObject({
  operation: z.literal("adjudicate"),
  first: ordinal,
  partId: BlockId,
  judgment: EvidenceJudgment,
  reasoning: text(2400),
  counterargument: text(),
});
const question = ProbeProposal.shape.parts.element.pick({
  stem: true,
  problemFacts: true,
  acceptance: true,
});
const repair = z.strictObject({
  operation: z.literal("repair"),
  issue: ordinal,
  snapshot: digest,
  change: text(),
  variant: question,
  // A quoted claim may itself have been edited.
  updatedClaim: ProbeClaim.optional(),
});
const revise = z.strictObject({
  operation: z.literal("revise"),
  issue: ordinal,
  change: text(),
  revision: question,
});
// Only the projected fields used in the original gap's targetHash.
const visibleBlock = z.strictObject({
  type: text(100),
  fields: z.record(z.string(), z.string()),
});

export const EvidenceEntry = z.discriminatedUnion("operation", [
  freeze,
  adjudicate,
  z.strictObject({
    operation: z.literal("confirm_gap"),
    issue: ordinal,
    commitment: digest,
    source: z.strictObject({ block: visibleBlock, neighbor: visibleBlock.nullable() }),
    evidence: text(2400),
    counterargument: text(),
  }),
  repair,
  revise,
]);
export type EvidenceEntry = z.infer<typeof EvidenceEntry>;
export const EvidenceWrite = z.strictObject({
  trackId: z.guid(),
  retryKey: text(128),
  caseId: z.guid(),
  entry: EvidenceEntry,
});
export type EvidenceWrite = z.infer<typeof EvidenceWrite>;
export const EvidenceHistory = z.strictObject({
  trackId: z.guid(),
  caseId: z.guid().optional(),
  issuesOnly: z.boolean().optional(),
  after: ordinal.optional(),
});
export type EvidenceHistory = z.infer<typeof EvidenceHistory>;

const exposure = z.strictObject({
  snapshot: digest,
  dependencies: digest,
  translations: digest,
  requestedLanguage: TrackLanguage,
  readingLanguage: TrackLanguage,
  partial: z.boolean(),
});
export const EvidenceBinding = z.strictObject({
  protocol: z.literal(1),
  exposure,
  proposal: digest,
  challenge: digest,
  packet: digest,
  sources: z
    .array(
      z.strictObject({
        ref,
        lessonId: z.guid(),
        blockId: BlockId.optional(),
        termId: BlockId.optional(),
      }),
    )
    .max(48)
    .optional(),
  targetHash: digest.optional(),
  revision: ordinal.optional(),
  probes: ProbeReceipts.shape.receipts.max(2).optional(),
});
export type EvidenceBinding = z.infer<typeof EvidenceBinding>;
export const EvidenceReceipt = z.strictObject({
  ordinal,
  commitment: digest,
  probes: EvidenceBinding.shape.probes,
});
const check = z.strictObject({
  versionId: z.guid(),
  status: z.enum(["pending", "supported", "contrary", "invalid"]),
  assessment: ordinal.optional(),
  retractions: z.array(ordinal).max(2).optional(),
});
export const EvidenceRegister = z.strictObject({
  retractions: z.int().nonnegative(),
  events: z
    .array(
      z.strictObject({
        protocol: z.literal(1),
        ordinal,
        caseId: z.guid(),
        versionId: z.guid(),
        challengeId: z.guid(),
        createdAt: z.string(),
        commitment: digest,
        entry: EvidenceEntry,
        binding: EvidenceBinding,
        stale: z.string().optional(),
        disputed: z.boolean(),
        superseded: z.boolean(),
        eligible: z.boolean(),
        isolation: ProbeIsolation,
        issue: z
          .strictObject({
            status: z.enum(["open", "suspended", "rechecked", "unknown"]),
            editorialConfirmation: ordinal.optional(),
            latestRepair: ordinal.optional(),
            checks: z.array(check).max(2),
          })
          .optional(),
      }),
    )
    .max(5),
  nextAfter: ordinal.optional(),
});
export type EvidenceRegister = z.infer<typeof EvidenceRegister>;
