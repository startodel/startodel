import {
  ProbeChallenge,
  ProbeDispatch,
  ProbeHistory,
  ProbeIsolation,
  ProbeProposal,
  ProbeReceipts,
  ProbeWrite,
  TrackProbes,
  TrackProbePage,
} from "@startodel/core";
import { z } from "zod";
import { id, type Register, type UserData } from "./register";
import { reviewLearner } from "./track-content";

export function registerProbeValidity(register: Register, data: UserData) {
  register(
    "list_track_probes",
    "Private Owner index for resuming a Track teaching review. Read up to five challenges including proposals without a challenge (ordinal 0). Pass nextCursor as cursor before making changes. Restart after edits or new records. Use get_probe_validity for each version and get_probe_evidence for all judgments and linked repairs. Isolation is self-reported. Check retraction ordinals before dispatch. Relay only get_probe_packet and never repeat a lost first response. See read_guide with name teaching-review. No verdict or score.",
    TrackProbes,
    (args) => data.listTrackProbes(args),
    { readOnlyHint: true },
    TrackProbePage,
  );
  register(
    "record_probe_validity",
    "Owner only. Commit one batch of 1–5 proposals or append challenges on your Track with a new retryKey. For propose, copy the selector and admin.snapshot from get_lesson_review_view. Anchor each aim to an original Topic Objective (zero-based position and text) or a visible Lesson claim (Block ref, field, UTF-16 start and text). Only stems and allowedPriors go to the evaluator with the reading. For challenge, use the versionId and commitment and address every part in order with a competing reading. See content-audit for isolation and dispute rules. Reusing the same key and payload replays the original receipts. Unresolved core teaching gaps hold flagship. See get_track_scorecard.",
    ProbeWrite,
    (args) => data.recordProbeValidity(args),
    { readOnlyHint: false, destructiveHint: false },
    ProbeReceipts,
  );
  register(
    "get_probe_validity",
    "Private Owner resumption. Read a proposal, exposure limits, stale reason and up to five challenges with commitments, current eligibility, effective isolation and retractions. Freshness is self-reported. Pass nextAfter as after to continue. Never forward this record to an evaluator.",
    ProbeHistory,
    (args) => data.getProbeValidity(args),
    { readOnlyHint: true },
    z.strictObject({
      versionId: id,
      protocol: z.int(),
      proposal: ProbeProposal,
      commitment: z.string(),
      createdAt: z.string(),
      audience: z.string().nullable(),
      partial: z.boolean(),
      issues: z.array(z.string()),
      stale: z.string().optional(),
      disputed: z.boolean(),
      superseded: z.boolean(),
      retractions: z.int().nonnegative(),
      challenges: z
        .array(
          z.strictObject({
            challengeId: id,
            ordinal: z.int(),
            createdAt: z.string(),
            challenge: ProbeChallenge,
            commitment: z.string(),
            isolation: ProbeIsolation,
            eligible: z.boolean(),
          }),
        )
        .max(5),
      nextAfter: z.int().optional(),
    }),
  );
  register(
    "get_probe_packet",
    "Owner only. Reconstruct one current eligible blind packet. Eligibility cannot certify host isolation. Relay just the returned object to a fresh evaluator without tools or shared history. Check exposure limits separately in get_probe_validity. No answers, writes or scores.",
    ProbeDispatch,
    (args) => data.getProbePacket(args),
    { readOnlyHint: true },
    z.strictObject({
      caseId: id,
      instructions: z.string(),
      allowedPriors: ProbeProposal.shape.allowedPriors,
      learner: reviewLearner,
      parts: z
        .array(z.strictObject({ number: z.int(), stem: z.string() }))
        .min(1)
        .max(6),
    }),
  );
}
