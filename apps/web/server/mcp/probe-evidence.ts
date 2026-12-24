import {
  RetractProbeIsolation,
  RetractionReceipt,
  EvidenceWrite,
  EvidenceHistory,
  EvidenceReceipt,
  EvidenceRegister,
} from "@startodel/core";
import type { Register, UserData } from "./register";

export function registerProbeEvidence(register: Register, data: UserData) {
  register(
    "retract_probe_isolation",
    "Owner only. Permanently withdraw one reported_fresh claim, even on a stale or superseded version. Copy the exact challenge commitment from get_probe_validity or the freeze commitment, first ordinal and caseId from get_probe_evidence. Supply the lower isolation, reason and evidence. Replay the identical request with the same retryKey for the original receipt. No upgrades or replacements. Review independent defects with confirm_gap before withdrawing their underlying claims. See content-audit.",
    RetractProbeIsolation,
    (args) => data.retractProbeIsolation(args),
    { readOnlyHint: false, destructiveHint: false },
    RetractionReceipt,
  );
  register(
    "record_probe_evidence",
    "Private Owner register. Freeze one verbatim blind response per caseId with numbered observations and exact learner spans before disclosing criteria. Then adjudicate one part by first ordinal. Isolation is self-reported. Use retract_probe_isolation for a mistaken claim. Use confirm_gap for the Owner’s editorial finding. Supply the issue ordinal, commitment and original projected source (Block and neighbor). Only the passage is checked. For a teaching gap, repair by issue ordinal on a changed snapshot. For a defective probe, revise the question on unchanged material. Challenge every returned proposal with record_probe_validity. A matching retryKey replays only the original receipt. See content-audit. Unresolved core teaching gaps hold flagship. See get_track_scorecard.",
    EvidenceWrite,
    (args) => data.recordProbeEvidence(args),
    { readOnlyHint: false, destructiveHint: false },
    EvidenceReceipt,
  );
  register(
    "get_probe_evidence",
    "Private Owner register for a Track. Read five immutable events with effective isolation, retractions, current eligibility and issue status, including historical gaps and linked rechecks. Filter by caseId or issuesOnly and continue with nextAfter as after. Never relay this history to a blind evaluator.",
    EvidenceHistory,
    (args) => data.getProbeEvidence(args),
    { readOnlyHint: true },
    EvidenceRegister,
  );
}
