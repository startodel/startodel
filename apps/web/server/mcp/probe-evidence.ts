import { EvidenceWrite, EvidenceHistory, EvidenceReceipt, EvidenceRegister } from "@startodel/core";
import type { Register, UserData } from "./register";

export function registerProbeEvidence(register: Register, data: UserData) {
  register(
    "record_probe_evidence",
    "Private Owner register. Freeze one verbatim blind response per caseId with numbered observations and exact learner spans before disclosing criteria. Then adjudicate one part by first ordinal. For a teaching gap, repair by issue ordinal on a changed snapshot. For a defective probe, revise the question on unchanged material. Challenge every returned proposal with record_probe_validity. A matching retryKey replays only the original receipt. See content-audit. Unresolved core teaching gaps hold flagship. See get_track_scorecard.",
    EvidenceWrite,
    (args) => data.recordProbeEvidence(args),
    { readOnlyHint: false, destructiveHint: false },
    EvidenceReceipt,
  );
  register(
    "get_probe_evidence",
    "Private Owner register for a Track. Read five immutable events with current packet eligibility and issue status, including historical gaps and linked rechecks. Filter by caseId or issuesOnly and continue with nextAfter as after. Never relay this history to a blind evaluator.",
    EvidenceHistory,
    (args) => data.getProbeEvidence(args),
    { readOnlyHint: true },
    EvidenceRegister,
  );
}
