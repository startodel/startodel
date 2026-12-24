import { collectTeaching } from "./scorecard-teaching.ts";
import { collectEditorial } from "./scorecard-editorial.ts";
import { collectFacts } from "./scorecard-facts.ts";
import {
  compareText,
  SCORECARD_WEIGHTS as weights,
  SCORECARD_CAPS as caps,
  SCORECARD_RULES as rules,
  targetKinds,
  type Cap,
  type DimensionKey,
  type Facts,
  type Repair,
  type TrackScorecard,
  type TrackScorecardInput,
} from "./scorecard-model.ts";
export {
  SCORECARD_RULES,
  SCORECARD_WEIGHTS,
  SCORECARD_CAPS,
  SCORECARD_TOOLS,
  type TrackScorecardInput,
  type TrackScorecard,
  type NextAction,
  type VerificationItem,
  type AuditItem,
} from "./scorecard-model.ts";

/**
 * Count percentages as 100 * numerator / denominator, with null for an empty denominator.
 * Every scoring metric inside a dimension has equal weight (1); raw counts are diagnostics,
 * not additional votes. Round once after averaging applicable metrics. Structure is the
 * explicit error/warning deduction. Execution averages the two proof rates. Practice checks
 * complete support across independent Exercises. Every Step needs all Hint tiers and every
 * write/fix Step needs visible and hidden Checks and test files. Link coverage, kind mix and
 * entry difficulty are descriptive. Execution, audits and rubrics retain their own gates.
 * Quizzes and pedagogy average applicable checks and a warning score
 * (100 minus penalty * count, floor zero). Lesson Quiz, Diagram, reading band and Prediction
 * rates and study time describe format. Only mode conflicts count against pedagogy alongside
 * its warnings. Audits average the three current-green rates. Multilingual uses one
 * entity/language rate; original texts count as current and incomplete Translations
 * as missing. Only non-original target languages enter that rate.
 */
const order = Object.keys(weights) as DimensionKey[];
const messages: Record<Cap, string> = {
  check_errors: "Fix check_track errors.",
  execution_failed: "Fix failed verification results.",
  audit_red: "Resolve red audits on current content.",
  not_invite_ready: "The Track is not ready for invitations.",
  execution_incomplete: "Verify all current executable content.",
  flagship_needs_second_language: "Flagship needs two fully synced target languages.",
  language_not_available: "Enable unpublished target languages with update_track.",
  flagship_needs_teaching_recheck:
    "Resolve outstanding core findings on the current reading. See teaching.core and get_probe_evidence.",
  flagship_needs_rubrics:
    "Every original Lesson and the whole Track need a current assessment of at least 4/5 on every axis. See editorial.issues.",
};
function unpublishedMessage(languages: readonly string[]) {
  return "Enable " + languages.join(", ") + " with update_track.";
}
function evaluate(s: Facts, delta: Repair = {}, unpublishedLanguages: readonly string[] = []) {
  const n = (key: string) => s.n(key) + (delta[key] ?? 0);
  const pct = (k: string) => (n(k + "Total") ? (100 * n(k)) / n(k + "Total") : null);
  const penalty = (count: number, k: number) => Math.max(0, 100 - count * k);
  function dimension(
    key: DimensionKey,
    metrics: Record<string, number | null>,
    parts: (number | null)[],
    ceiling = 100,
  ) {
    const applicable = parts.filter((p) => p !== null);
    const score = applicable.length
      ? Math.min(ceiling, Math.round(applicable.reduce((a, b) => a + b, 0) / applicable.length))
      : 100;
    return {
      key,
      score,
      weight: weights[key],
      passed: score >= rules.pass,
      applicable: !!applicable.length,
      metrics,
    };
  }
  const rates = (...keys: string[]) => Object.fromEntries(keys.map((k) => [k, pct(k)]));
  const execution = rates("codeOutputsVerifiedPct", "exercisesVerifiedPct");
  const practice = rates(
    "topicsWithExercisePct",
    "exercisesWithVisibleAndHiddenPct",
    "exercisesWithThreeHintsPct",
  );
  // Padding the Track with unrelated tasks cannot repair a missing Hint or Check.
  const checks = practice.exercisesWithVisibleAndHiddenPct;
  const practiceComplete =
    practice.exercisesWithThreeHintsPct === 100 && (checks === null || checks === 100);
  const quizzes = rates(
    "distractorsWithFeedbackPct",
    "questionsWithVariantPct",
    "glossaryTermsTestedPct",
  );
  const pedagogy = rates("runnableBlocksWithMatchingModePct");
  const audited = rates("blocksGreenPct", "exercisesGreenPct", "subjectsGreenPct");
  const failed = n("codeOutputsFailed") + n("exercisesFailed");
  const errors = n("errors"),
    warnings = n("warnings"),
    gradedWarnings = warnings - n("sizeAdvisories"),
    easy = pct("easyEntry");
  const warnPart = (metrics: Record<string, number | null>, count: number, k: number) =>
    Object.values(metrics).some((v) => v !== null) || count ? penalty(count, k) : null;
  const parts = [
    dimension(
      "structure",
      {
        errors,
        warnings,
        sizeAdvisories: n("sizeAdvisories"),
        descriptionPresent: n("descriptionPresent"),
        audiencePresent: n("audiencePresent"),
        topicsWithObjectivesPct: pct("topicsWithObjectivesPct"),
      },
      [Math.max(0, 100 - rules.errorPenalty * errors - rules.warningPenalty * gradedWarnings)],
    ),
    dimension(
      "execution",
      {
        ...execution,
        codeOutputsFailed: n("codeOutputsFailed"),
        exercisesFailed: n("exercisesFailed"),
      },
      Object.values(execution),
      failed ? rules.failedExecutionCeiling : 100,
    ),
    dimension(
      "practice",
      {
        ...practice,
        kindsCovered: n("kindsCovered"),
        hasEasyEntry: easy === null ? null : easy / 100,
      },
      n("practiceApplicable") ? [practiceComplete ? 100 : 0] : [],
    ),
    dimension(
      "quizzes",
      {
        lessonsWithQuizPct: pct("lessonsWithQuizPct"),
        ...quizzes,
        quizWarnings: n("quizWarnings"),
      },
      [...Object.values(quizzes), warnPart(quizzes, n("quizWarnings"), rules.quizWarningPenalty)],
    ),
    dimension(
      "pedagogy",
      {
        ...rates(
          "lessonsInReadingBandPct",
          "lessonsWithinTimeLimitPct",
          "topicsWithDiagramPct",
          "runnableBlocksWithPredictionPct",
        ),
        ...pedagogy,
        pedagogyWarnings: n("pedagogyWarnings"),
      },
      [
        ...Object.values(pedagogy),
        warnPart(pedagogy, n("pedagogyWarnings"), rules.pedagogyWarningPenalty),
      ],
    ),
    dimension(
      "audits",
      { ...audited, red: n("red"), yellow: n("yellow"), unchecked: n("unchecked") },
      Object.values(audited),
    ),
    dimension(
      "multilingual",
      {
        targetLanguageCount: n("targetLanguageCount"),
        entitiesUpToDatePct: pct("entitiesUpToDatePct"),
        missing: n("missing"),
        stale: n("stale"),
      },
      [pct("entitiesUpToDatePct")],
    ),
  ];
  const uncappedScore = Math.round(parts.reduce((v, d) => v + d.weight * d.score, 0) / 100);
  const invite = !!n("inviteReady") || (!n("otherInviteBlock") && n("inviteGaps") === 0);
  const reasons: Record<Cap, boolean> = {
    check_errors: errors > 0,
    execution_failed: !!failed,
    audit_red: n("red") > 0,
    not_invite_ready: !invite,
    execution_incomplete: n("unproven") > 0,
    flagship_needs_second_language: n("synced") < rules.languages || !!n("singleTarget"),
    language_not_available: n("unpublished") > 0,
    flagship_needs_teaching_recheck: n("teachingHolds") > 0,
    flagship_needs_rubrics: n("rubricGaps") > 0,
  };
  const blockers = (Object.keys(caps) as Cap[])
    .filter((key) => reasons[key])
    .map((code) => ({
      code,
      message:
        code === "language_not_available"
          ? unpublishedMessage(unpublishedLanguages)
          : messages[code],
      cap: caps[code],
    }));
  const overallScore = Math.min(uncappedScore, ...blockers.map((b) => b.cap));
  const ready = invite && !errors && !failed;
  const flagship =
    ready &&
    !!n("hasLessons") &&
    overallScore >= rules.flagship &&
    parts.every((d) => !d.applicable || d.passed) &&
    !gradedWarnings &&
    !n("unproven") &&
    !n("red") &&
    !n("yellow") &&
    !n("unchecked") &&
    n("synced") >= rules.languages &&
    !n("stale") &&
    !n("missing") &&
    !n("notVisible") &&
    !n("unpublished");
  const tier: TrackScorecard["tier"] = flagship ? "flagship" : ready ? "invite_ready" : "draft";
  return { dimensions: parts, tier, overallScore, uncappedScore, blockers };
}
export function scoreTrack(input: TrackScorecardInput): TrackScorecard {
  const unpublishedLanguages = [
    ...new Set([
      ...(input.unpublishedLanguages ?? []),
      ...input.targetLanguages.filter(
        (language) => !input.translations.availableLanguages.includes(language),
      ),
    ]),
  ];
  const { s, languages } = collectFacts({ ...input, unpublishedLanguages });
  const editorial = collectEditorial(s, input);
  const teaching = collectTeaching(s, input, editorial);
  const result = evaluate(s, {}, unpublishedLanguages);
  const ceiling = Math.min(...result.blockers.map((b) => b.cap));
  const active = result.blockers.filter((b) => b.cap === ceiling);
  const ranked = s.gaps.map(({ action, delta, caps: fixes }, index) => ({
    action: {
      ...action,
      estimatedGain: Math.max(
        0,
        evaluate(s, delta, unpublishedLanguages).overallScore - result.overallScore,
      ),
    },
    first: active.some((b) => fixes.includes(b.code)),
    // Preserve prerequisite order within editorial repairs. Regrade the
    // whole Track only after the individual inspections and current audits.
    editorialOrder: action.axis ? index + 1 : 0,
    wholeTrack: !!action.axis && !action.lessonId,
  }));
  ranked.sort(
    (a, b) =>
      Number(a.wholeTrack) - Number(b.wholeTrack) ||
      Number(b.first) - Number(a.first) ||
      b.action.estimatedGain - a.action.estimatedGain ||
      order.indexOf(a.action.dimension) - order.indexOf(b.action.dimension) ||
      a.editorialOrder - b.editorialOrder ||
      targetKinds.indexOf(a.action.targetKind) - targetKinds.indexOf(b.action.targetKind) ||
      compareText(a.action.targetId ?? "", b.action.targetId ?? "") ||
      compareText(a.action.code, b.action.code) ||
      compareText(a.action.language ?? "", b.action.language ?? "") ||
      compareText(a.action.message, b.action.message),
  );
  return {
    trackId: input.track.id,
    scorecardVersion: 1,
    ...result,
    editorial,
    teaching,
    targetLanguages: languages,
    unpublishedLanguages,
    totalActionCount: ranked.length,
    nextActions: ranked
      .slice(0, rules.actionLimit)
      .map(({ action }, i) => ({ priority: i + 1, ...action })),
  };
}
