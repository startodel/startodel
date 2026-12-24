import type { EvidenceRegister } from "./probe-evidence.ts";
import type { ProbeProposal } from "./probe-validity.ts";
import type { AuditLevel, Facts, TrackScorecard, TrackScorecardInput } from "./scorecard-model.ts";

type Event = EvidenceRegister["events"][number];
type Part = ProbeProposal["parts"][number];
type Issue = NonNullable<Event["issue"]>;
type Finding = Pick<Event, "caseId" | "versionId" | "ordinal" | "stale"> &
  Pick<Part, "partId"> &
  Issue & {
    language: string;
    decision: "openGap" | "recheckRequired" | "suspended" | "unknown";
    retractions: number[];
    target: { lessonId: string; blockId: string; at: "before" | "after" | "block" };
    failedCondition: string;
  };

function scope() {
  return {
    openGaps: 0,
    recheckRequired: 0,
    suspended: 0,
    unknown: 0,
    retractedSupport: 0,
    rechecked: 0,
    currentSupport: 0,
    staleSupport: 0,
    limited: 0,
    probeDefects: 0,
    disagreements: 0,
    preview: [] as Finding[],
  };
}

export function teachingEvidence() {
  return {
    proposals: 0,
    isolation: "self_reported_only" as const,
    retractions: 0,
    invalidChallenges: 0,
    uncertainChallenges: 0,
    frozenCases: 0,
    core: scope(),
    extension: scope(),
  };
}
export type TeachingEvidence = ReturnType<typeof teachingEvidence>;

// Fold every adjudication in ordinal order. Counts describe judgments, never
// votes. Even on the same packet two parts can have different scopes.
export function collectJudgment(summary: TeachingEvidence, event: Event, proposal: ProbeProposal) {
  const { entry, issue, caseId, versionId, ordinal, stale, eligible } = event;
  if (entry.operation !== "adjudicate") return;
  const { partId, judgment } = entry;
  const part = proposal.parts.find((p) => p.partId === partId)!;
  const counts = summary[part.scope];
  switch (judgment.kind) {
    case "teaching_gap": {
      if (!issue) throw new RangeError("Missing teaching issue.");
      if (issue.status === "rechecked") {
        counts.rechecked++;
        return;
      }
      const decision =
        issue.status === "suspended" || issue.status === "unknown"
          ? issue.status
          : !eligible || issue.latestRepair
            ? "recheckRequired"
            : "openGap";
      if (decision === "unknown") counts.unknown++;
      else if (decision === "suspended") counts.suspended++;
      else if (decision === "recheckRequired") counts.recheckRequired++;
      else counts.openGaps++;
      // Keep actionable issues ahead of suspended inferences, including
      // when the entire first history page was disputed.
      const finding: Finding = {
        caseId,
        versionId,
        ordinal,
        partId,
        stale,
        language: event.binding.exposure.readingLanguage,
        target: judgment.target,
        failedCondition: judgment.failedCondition,
        decision,
        retractions: event.isolation.retractions.map((r) => r.ordinal),
        ...issue,
      };
      const suspended = counts.preview.findIndex((f) => f.status !== "open");
      if (issue.status === "open" && suspended !== -1) counts.preview.splice(suspended, 0, finding);
      else counts.preview.push(finding);
      if (counts.preview.length > 5) counts.preview.pop();
      return;
    }
    case "supported":
      if (event.isolation.retractions.length) counts.retractedSupport++;
      else if (event.binding.exposure.partial || event.disputed || event.superseded)
        counts.limited++;
      else if (eligible) counts.currentSupport++;
      else if (stale) counts.staleSupport++;
      else counts.limited++;
      return;
    case "probe_defect":
      counts.probeDefects++;
      return;
    case "disagreement":
      counts.disagreements++;
      return;
    default:
      counts.limited++;
  }
}

function coreEvidence({ proposals, core }: TeachingEvidence) {
  if (!proposals) return "no_history";
  if (core.openGaps) return "open_gap";
  if (core.recheckRequired) return "recheck_required";
  if (core.unknown) return "unknown";
  if (core.suspended) return "suspended";
  if (core.currentSupport) return "sampled";
  if (core.staleSupport) return "stale_only";
  return "no_current_support";
}

function nextReview(evidence: TeachingEvidence) {
  const { core } = evidence;
  if (core.openGaps || core.recheckRequired)
    return "Page get_probe_evidence with issuesOnly and follow each open core issue to its latest repair.";
  if (core.unknown || evidence.retractions)
    return "Trace isolation retractions in get_probe_validity and get_probe_evidence. Revisit unknown findings independently before claiming support or a teaching gap.";
  if (core.staleSupport && !core.currentSupport)
    return "Older support is stale. Reopen the current reading in get_lesson_review_view and check the affected joins.";
  if (
    core.limited ||
    core.suspended ||
    core.disagreements ||
    core.probeDefects ||
    evidence.invalidChallenges ||
    evidence.uncertainChallenges
  )
    return "Inspect disputed and limited evidence in list_track_probes and get_probe_evidence. Check any revisions before drawing a teaching inference.";
  return "Follow teaching-review across the full route without Exercises. Reconcile each objective and join with the current reading. Review independent tasks separately.";
}

function originalReview(
  editorial: TrackScorecard["editorial"],
  flows: Record<AuditLevel, number>[],
) {
  const { lessonCounts, trackStatus } = editorial;
  if (trackStatus === "stale" || lessonCounts.stale) return "stale";
  if (
    trackStatus === "missing" &&
    !lessonCounts.current &&
    !flows.some((f) => f.green || f.yellow || f.red)
  )
    return "missing";
  if (
    trackStatus === "missing" ||
    !lessonCounts.current ||
    lessonCounts.missing ||
    flows.some((f) => f.unchecked)
  )
    return "partial";
  return "current";
}

export function collectTeaching(
  s: Facts,
  input: TrackScorecardInput,
  editorial: TrackScorecard["editorial"],
) {
  const evidence = input.teaching ?? teachingEvidence();
  const { core } = evidence;
  const auditCounts = (subject: string, ids: string[]) => {
    const levels = new Map(
      input.audit.items
        .filter((item) => item.subject === subject)
        .map((item) => [item.id, item.level]),
    );
    const counts: Record<AuditLevel, number> = { green: 0, yellow: 0, red: 0, unchecked: 0 };
    for (const id of ids) counts[levels.get(id) ?? "unchecked"]++;
    return counts;
  };
  const continuity = {
    lessons: auditCounts(
      "lesson_flow",
      input.topics.flatMap((t) => t.lessons.map((l) => l.id)),
    ),
    topics: auditCounts(
      "topic_flow",
      input.topics.map((t) => t.id),
    ),
    track: auditCounts("track_flow", [input.track.id]),
  };
  const exercises = auditCounts(
    "exercise",
    input.exercises.map((e) => e.id),
  );
  // A suspended measurement can no longer establish a teaching defect.
  // Disputing a *retest* instead reopens the original, still-valid issue.
  const held = core.openGaps + core.recheckRequired;
  if (held) {
    s.add("teachingHolds", held);
    s.gap(
      {
        code: "flagship_needs_teaching_recheck",
        dimension: "pedagogy",
        targetKind: "track",
        targetId: input.track.id,
        suggestedTool: "get_probe_evidence",
        message:
          "Read teaching.core.preview and page all issuesOnly findings. " +
          (core.openGaps
            ? "Trace the earliest unsupported step and repair the cited Block or transition. "
            : "") +
          "Check both linked retests on the current reading before regrading.",
      },
      { teachingHolds: -held },
      ["flagship_needs_teaching_recheck"],
    );
  }
  return {
    ...evidence,
    continuity,
    originalReview: originalReview(editorial, Object.values(continuity)),
    exercises,
    flagshipHeld: !!held,
    coverage: "not_established" as const,
    coreEvidence: coreEvidence(evidence),
    next: nextReview(evidence),
  };
}
