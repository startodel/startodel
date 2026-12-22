import { codeModeIssue, hasPrediction } from "./code-mode.ts";
import { lessonEffort } from "./lesson-effort.ts";
import { LESSON_TARGET_MINUTES } from "./lesson-limits.ts";
import {
  compareText,
  Facts,
  SCORECARD_RULES as R,
  SCORECARD_TOOLS as T,
  type TrackScorecardInput,
  type TargetKind,
  type Repair,
  type Cap,
} from "./scorecard-model.ts";
import { lessonTermCoverage } from "./term-coverage.ts";
import type { LessonLanguageStatus } from "./translation.ts";
import type { TrackCheckIssue } from "./track-check.ts";

export const scorecardExerciseKinds = [
  "write",
  "fix",
  "predict",
  "order",
  "answer",
  "explain",
] as const;
const kinds = scorecardExerciseKinds;
const tiers = ["nudge", "concept", "near-solution"] as const;
const teachingWarnings = new Set([
  "teaching_forward_reference",
  "code_retold_in_following_theory",
  "code_without_trace",
  "prediction_in_prose",
  "lesson_too_many_blocks",
  "lesson_text_too_long",
  "lesson_code_too_long",
  "lesson_too_many_code_blocks",
]);
function authority(issue: TrackCheckIssue): [TargetKind, string | undefined] {
  if (issue.exerciseId) return ["exercise", issue.exerciseId];
  if (issue.blockId) return ["block", issue.blockId];
  if (issue.lessonId) return ["lesson", issue.lessonId];
  if (issue.topicId) return ["topic", issue.topicId];
  return ["track", undefined];
}
const position = (a: { position: number; id: string }, b: { position: number; id: string }) =>
  a.position - b.position || compareText(a.id, b.id);

/** First two Topics by position, the window an easy-entry Exercise must unlock from. */
export function earlyTopicIds(topics: readonly { id: string; position: number }[]) {
  return new Set(
    [...topics]
      .sort(position)
      .slice(0, 2)
      .map((t) => t.id),
  );
}

/**
 * Scorecard easy entry: an easy Exercise whose unlockedBy is non-empty and lies
 * entirely in the first two Topics by position.
 */
export function isEasyEntryExercise(
  body: { difficulty?: string },
  unlockedBy: readonly string[],
  lessonTopic: ReadonlyMap<string, string>,
  early: ReadonlySet<string>,
) {
  return (
    body.difficulty === "easy" &&
    unlockedBy.length > 0 &&
    unlockedBy.every((lesson) => early.has(lessonTopic.get(lesson) ?? ""))
  );
}

function collectExecution(s: Facts, input: TrackScorecardInput) {
  for (const item of input.verifications) {
    const { id, kind, status, lessonId, nonzeroExitCode } = item;
    const metric = kind === "output" ? "codeOutputsVerifiedPct" : "exercisesVerifiedPct";
    s.ratio(metric, status === "verified");
    if (status === "verified") continue;
    const failedKey = kind === "output" ? "codeOutputsFailed" : "exercisesFailed";
    const failed = status === "failed";
    if (failed) s.add(failedKey);
    s.add("unproven");
    const target =
      kind === "output" ? "expected output in Lesson " + lessonId : "the executable Exercise";
    const issue = nonzeroExitCode
      ? {
          code: "expected_output_nonzero_exit",
          lessonId,
          message: `Standard output matched, but the program exited with code ${nonzeroExitCode}. Fix the program and run check_track with recheck: true.`,
        }
      : {
          code: (kind === "output" ? "code_output" : "exercise") + "_" + status,
          message: (failed ? "Fix and verify " : "Verify ") + target + ".",
        };
    s.gap(
      {
        dimension: "execution",
        ...issue,
        targetKind: kind === "output" ? "block" : "exercise",
        targetId: id,
        suggestedTool: kind === "output" ? T.check : T.validate,
      },
      { [metric]: 1, unproven: -1, ...(failed && { [failedKey]: -1 }) },
      failed ? ["execution_failed", "execution_incomplete"] : ["execution_incomplete"],
    );
  }
}
function collectPractice(s: Facts, { topics, exercises, track }: TrackScorecardInput) {
  const byLesson = new Map(topics.flatMap((t) => t.lessons.map((l) => [l.id, t.id] as const)));
  const early = earlyTopicIds(topics);
  const coverage = new Set<string>();
  const coveredKinds = new Set<string>();
  let easy = false;
  for (const { id, unlockedBy, relatedLessons, body } of exercises) {
    for (const lesson of [...unlockedBy, ...relatedLessons]) {
      const parent = byLesson.get(lesson);
      if (parent) coverage.add(parent);
    }
    if (isEasyEntryExercise(body, unlockedBy, byLesson, early)) easy = true;
    const steps = "steps" in body ? body.steps : [body];
    const missingHints = steps.flatMap((task) =>
      tiers
        .filter((t) => !task.hints.some((h) => h.tier === t))
        .map((tier) => ({ tier, step: "id" in task ? task.id : undefined })),
    );
    s.ratio("exercisesWithThreeHintsPct", !missingHints.length);
    for (const h of missingHints)
      s.gap(
        {
          dimension: "practice",
          targetKind: "exercise",
          targetId: id,
          code: "exercise_missing_hint",
          message: "Add the " + h.tier + " hint" + (h.step ? " to Step " + h.step : "") + ".",
          suggestedTool: T.exercise,
        },
        { exercisesWithThreeHintsPct: Number(missingHints.length === 1) },
      );
    // Predict runs the program as-is; only write/fix support public and hidden test files.
    const tested = steps.filter((t) => t.kind === "write" || t.kind === "fix");
    if (tested.length) {
      const missing = tested.filter(
        (t) =>
          !["visible", "hidden"].every((v) => t.checks.some((c) => c.visibility === v)) ||
          !["test", "hiddenTest"].every((v) => t.files.some((f) => f.role === v)),
      );
      s.ratio("exercisesWithVisibleAndHiddenPct", !missing.length);
      for (const task of missing)
        s.gap(
          {
            dimension: "practice",
            targetKind: "exercise",
            targetId: id,
            code: "exercise_check_coverage",
            message:
              "Supply both visible and hidden Checks and test files" +
              ("id" in task && task.id ? " for Step " + task.id : "") +
              ".",
            suggestedTool: T.exercise,
          },
          { exercisesWithVisibleAndHiddenPct: Number(missing.length === 1) },
        );
    }
    for (const step of steps) coveredKinds.add(step.kind);
  }
  s.add("kindsCovered", coveredKinds.size);
  if (coveredKinds.size < R.kinds)
    for (const kind of kinds)
      if (!coveredKinds.has(kind))
        s.gap(
          {
            dimension: "practice",
            targetKind: "track",
            targetId: track.id,
            code: "missing_kind_" + kind,
            message: "Add a useful " + kind + " task or Step.",
            suggestedTool: T.create,
          },
          { kindsCovered: 1 },
        );
  if (topics.length) {
    s.ratio("easyEntry", easy);
    if (!easy)
      s.gap(
        {
          dimension: "practice",
          targetKind: "track",
          targetId: track.id,
          code: "missing_easy_entry",
          message: "Provide an easy Exercise unlocked within the first two Topics.",
          suggestedTool: T.create,
        },
        { easyEntry: 1 },
      );
  }

  return coverage;
}
function collectContent(
  s: Facts,
  topics: TrackScorecardInput["topics"],
  coverage: ReadonlySet<string>,
  exercises: TrackScorecardInput["exercises"],
) {
  const modeRepairs = new Map<string, Repair>();
  const terms = new Map(
    lessonTermCoverage(topics, exercises).map((row) => [row.lessonId + "\0" + row.termId, row]),
  );
  for (const t of topics) {
    s.ratio("topicsWithObjectivesPct", t.objectives.length > 0);
    s.ratio("topicsWithExercisePct", coverage.has(t.id));
    if (!coverage.has(t.id))
      s.gap(
        {
          dimension: "practice",
          targetKind: "topic",
          targetId: t.id,
          code: "topic_without_exercise",
          message: "Connect a Track Exercise to this Topic's Lessons.",
          suggestedTool: T.create,
        },
        { topicsWithExercisePct: 1 },
      );
    const diagram = t.lessons.some((l) => l.blocks.some((b) => b.type === "diagram"));
    s.ratio("topicsWithDiagramPct", diagram);
    for (const lesson of [...t.lessons].sort(position).reverse()) {
      const { id, blocks } = lesson;
      const minutes = lessonEffort(blocks).minutes;
      const inBand = minutes >= LESSON_TARGET_MINUTES.min && minutes <= LESSON_TARGET_MINUTES.max;
      s.ratio("lessonsInReadingBandPct", inBand);
      s.ratio("lessonsWithinTimeLimitPct", minutes <= LESSON_TARGET_MINUTES.max);
      if (minutes > LESSON_TARGET_MINUTES.max)
        s.gap(
          {
            dimension: "pedagogy",
            targetKind: "lesson",
            targetId: id,
            code: "lesson_above_reading_band",
            message: `Estimated study time is ${minutes} min. Check where to split the Lesson at a change of idea.`,
            suggestedTool: T.edit,
          },
          { lessonsWithinTimeLimitPct: 1 },
        );
      s.ratio(
        "lessonsWithQuizPct",
        blocks.some((b) => b.type === "quiz" && b.questions.length > 0),
      );
      for (const block of blocks) {
        if (block.type === "code" && block.runnable) {
          // Keep the historical prompt rate descriptive, including prompts hidden by a mode.
          s.ratio("runnableBlocksWithPredictionPct", hasPrediction(block));
          const issue = codeModeIssue(block);
          s.ratio("runnableBlocksWithMatchingModePct", !issue);
          if (issue) {
            const delta = { runnableBlocksWithMatchingModePct: 1 };
            modeRepairs.set([issue.code, id, block.id].join("\0"), delta);
            s.gap(
              {
                dimension: "pedagogy",
                targetKind: "block",
                targetId: block.id,
                code:
                  issue.code === "predict_output_without_prediction"
                    ? "missing_prediction"
                    : issue.code,
                message:
                  issue.message +
                  " (Lesson " +
                  id +
                  " / " +
                  block.id +
                  " / " +
                  issue.patchPath +
                  ")",
                suggestedTool: T.edit,
              },
              delta,
            );
          }
        }
        if (block.type !== "quiz") continue;
        for (const [index, q] of block.questions.entries()) {
          const at = " in Lesson " + id + " at questions[" + index + "]";
          const variants = q.variants ?? [];
          s.ratio("questionsWithVariantPct", !!variants.length);
          if (!variants.length)
            s.gap(
              {
                dimension: "quizzes",
                targetKind: "block",
                targetId: block.id,
                code: "missing_variant",
                message: "Write a Question Variant" + at + ".",
                suggestedTool: T.edit,
              },
              { questionsWithVariantPct: 1 },
            );
          for (const [i, opt] of q.options.entries()) {
            if (i === q.correctIndex) continue;
            const fb = !!opt.feedback?.trim();
            s.ratio("distractorsWithFeedbackPct", fb);
            if (!fb)
              s.gap(
                {
                  dimension: "quizzes",
                  targetKind: "block",
                  targetId: block.id,
                  code: "missing_distractor_feedback",
                  message: "Explain the distractor" + at + ".options[" + i + "].feedback.",
                  suggestedTool: T.edit,
                },
                { distractorsWithFeedbackPct: 1 },
              );
          }
        }
      }
      for (const term of lesson.terms) {
        const found = terms.get(id + "\0" + term.id)?.tested ?? false;
        s.ratio("glossaryTermsTestedPct", found);
        if (!found)
          s.gap(
            {
              dimension: "quizzes",
              targetKind: "term",
              targetId: term.id,
              code: "term_not_tested",
              message:
                "Test the glossary term from Lesson " +
                id +
                " in this Lesson, a later Lesson in this Topic, or a linked Track Exercise.",
              suggestedTool: T.edit,
            },
            { glossaryTermsTestedPct: 1 },
          );
      }
    }
  }
  return modeRepairs;
}
function collectAudit(s: Facts, { audit, track, topics }: TrackScorecardInput) {
  // The DB reader emits all these flows, including unchecked ones. An omitted
  // flow in a partial input must never look like full green coverage.
  const items = [...audit.items];
  const subjects = new Set(
    items.filter((i) => i.group === "subjects").map((i) => i.subject + "/" + i.id),
  );
  function requireFlow(targetKind: "track" | "topic", id: string) {
    const subject = targetKind + "_flow";
    if (!subjects.has(subject + "/" + id))
      items.push({ group: "subjects", targetKind, id, subject, level: "unchecked" });
  }
  if (s.n("hasLessons")) {
    requireFlow("track", track.id);
    for (const topic of topics) requireFlow("topic", topic.id);
  }
  for (const item of items) {
    const key = item.group + "GreenPct";
    s.ratio(key, item.level === "green");
    if (item.level === "green") continue;
    s.add(item.level);
    const blocksInvites = item.group !== "subjects";
    if (blocksInvites) s.add("inviteGaps");
    const caps: Cap[] = [];
    if (item.level === "red") caps.push("audit_red");
    if (blocksInvites) caps.push("not_invite_ready");
    s.gap(
      {
        dimension: "audits",
        targetKind: item.targetKind,
        targetId: item.id,
        code: "audit_" + item.subject + "_" + item.level,
        message:
          "Inspect the current " +
          item.subject.replaceAll("_", " ") +
          " and record an accurate verdict" +
          (item.lessonId ? " in Lesson " + item.lessonId : "") +
          ".",
        suggestedTool: T.audit,
      },
      { [key]: 1, [item.level]: -1, ...(blocksInvites && { inviteGaps: -1 }) },
      caps,
    );
  }
}
function collectTranslations(s: Facts, input: TrackScorecardInput) {
  const { track, translations } = input;
  const languages = [
    translations.primaryLanguage,
    ...[...new Set(input.targetLanguages)]
      .filter((l) => l !== translations.primaryLanguage)
      .sort(compareText),
  ];
  const entities = [
    { kind: "track", id: track.id, ...translations.track },
    ...translations.topics.map((t) => ({ ...t, kind: "topic" })),
    ...translations.lessons.map((l) => ({ ...l, kind: "lesson" })),
    ...(translations.exercises ?? []).map((e) => ({ ...e, id: e.exerciseId, kind: "exercise" })),
  ];
  s.add("targetLanguageCount", languages.length);
  if (input.singleLanguageRequested) s.add("singleTarget");
  const available = (language: string) =>
    translations.availableLanguages.includes(language) &&
    !input.unpublishedLanguages?.includes(language);
  const visible = (language: string) =>
    available(language) && translations.visibleLanguages.includes(language);
  function gapsFor(language: string) {
    return entities.flatMap((e) => {
      const status: Partial<LessonLanguageStatus> | undefined = e.languages.find(
        (l) => l.language === language,
      );
      const partial =
        status?.missingFields?.length ||
        status?.untranslatedBlockIds?.length ||
        status?.untranslatedTermIds?.length;
      const missing =
        !status || status.status === "missing" || (status.status === "up_to_date" && partial);
      const stale = status?.status === "stale";
      if (!missing && !stale) return [];
      const field = status?.missingFields?.[0];
      const path = field
        ? [field.blockId, field.stepId, field.patchPath].filter(Boolean).join(" / ")
        : (status?.untranslatedTermIds?.[0] ?? status?.untranslatedBlockIds?.[0]);
      return [{ e, reason: stale ? "stale" : "missing", path }];
    });
  }
  let readyDrafts = 0;
  for (const language of languages) {
    const gaps = gapsFor(language);
    if (language !== translations.primaryLanguage) {
      s.add("entitiesUpToDatePctTotal", entities.length);
      s.add("entitiesUpToDatePct", entities.length - gaps.length);
    }
    if (!gaps.length) {
      if (visible(language)) s.add("synced");
      else if (!available(language)) readyDrafts++;
      else {
        // Visibility can require a catalog description even when the original has none.
        s.add("notVisible");
        s.gap(
          {
            dimension: "multilingual",
            targetKind: "track",
            targetId: track.id,
            language,
            code: "language_not_visible",
            message: `Check the ${language} Track title and description and every Topic title for visibility.`,
            suggestedTool: T.translate,
          },
          { notVisible: -1, synced: 1 },
          ["flagship_needs_second_language"],
        );
      }
    }
    for (const { e, reason, path } of gaps) {
      s.add(reason);
      s.gap(
        {
          dimension: "multilingual",
          targetKind: "translation",
          targetId: e.id,
          language,
          code: "translation_" + reason,
          message: `Refresh the ${language} ${e.kind} Translation${path ? " at " + path : ""}.`,
          suggestedTool: T.translate,
        },
        {
          [reason]: -1,
          entitiesUpToDatePct: Number(language !== translations.primaryLanguage),
          synced: Number(gaps.length === 1 && available(language)),
        },
        ["flagship_needs_second_language"],
      );
    }
  }
  if (languages.length < R.languages || input.singleLanguageRequested) {
    const candidate = translations.availableLanguages
      .filter((l) => !languages.includes(l))
      .sort(compareText)[0];
    const delta: Repair = { singleTarget: -s.n("singleTarget") };
    let message = "Request both target languages together.";
    if (languages.length < R.languages) {
      if (candidate) {
        const gaps = gapsFor(candidate);
        Object.assign(delta, {
          targetLanguageCount: 1,
          synced: Number(!gaps.length && visible(candidate)),
          entitiesUpToDatePctTotal: entities.length,
          entitiesUpToDatePct: entities.length - gaps.length,
          missing: gaps.filter((g) => g.reason === "missing").length,
          stale: gaps.filter((g) => g.reason === "stale").length,
        });
        message = "Include the Available Language " + candidate + " in targetLanguages.";
      } else {
        message = "Prepare a second Available Language before selecting it as a target.";
      }
    }
    s.gap(
      {
        dimension: "multilingual",
        targetKind: "track",
        targetId: track.id,
        code: "flagship_needs_second_language",
        message,
        suggestedTool: T.translate,
      },
      delta,
      ["flagship_needs_second_language"],
    );
  }
  const unpublished = [...new Set(input.unpublishedLanguages ?? [])].filter(
    (language) => language !== translations.primaryLanguage,
  );
  s.add("unpublished", unpublished.length);
  if (unpublished.length)
    s.gap(
      {
        dimension: "multilingual",
        targetKind: "track",
        targetId: track.id,
        code: "language_not_available",
        message: "Enable " + unpublished.join(", ") + " with update_track.",
        suggestedTool: T.track,
      },
      { unpublished: -unpublished.length, synced: readyDrafts },
      ["language_not_available"],
    );
  return languages;
}
function collectIssues(
  s: Facts,
  { track, report }: TrackScorecardInput,
  modeRepairs: ReadonlyMap<string, Repair>,
) {
  // A check finding that describes the same gap is one repair, not two. Preserve its
  // exact diagnostic and paths; applying that repair also removes the warning penalty.
  const concrete = new Map(
    s.gaps.map((g) => [[g.action.code, g.action.targetId, g.action.language ?? ""].join("/"), g]),
  );
  for (const issue of report.issues) {
    const [targetKind, id] = authority(issue);
    const targetId = id ?? track.id;
    const err = issue.severity === "error";
    const key = err ? "errors" : "warnings";
    const delta: Repair = { [key]: -1 };
    s.add(key);
    const caps: Cap[] = err ? ["check_errors", "not_invite_ready"] : [];
    if (err) {
      s.add("inviteGaps");
      delta.inviteGaps = -1;
    }
    if (!err && issue.code.startsWith("quiz_")) {
      s.add("quizWarnings");
      delta.quizWarnings = -1;
    }
    if (!err && teachingWarnings.has(issue.code)) {
      s.add("pedagogyWarnings");
      delta.pedagogyWarnings = -1;
    }
    // Block IDs are local to a Lesson. Fixing the mode also clears its check warning.
    if (!err && !issue.language && issue.blockId && issue.lessonId) {
      const repair = modeRepairs.get([issue.code, issue.lessonId, issue.blockId].join("\0"));
      if (repair) {
        repair.warnings = -1;
        continue;
      }
    }
    const location = [
      issue.topicId,
      issue.lessonId,
      issue.blockId,
      issue.exerciseId,
      issue.stepId,
      issue.patchPath,
    ]
      .filter(Boolean)
      .join(" / ");
    const message = issue.message + (location ? " (" + location + ")" : "");
    // A single Translation write can repair several paths in one entity.
    const translation = issue.code === "translation_missing" || issue.code === "translation_stale";
    const repairId = translation ? (issue.lessonId ?? targetId) : targetId;
    const match =
      !err &&
      (translation || !issue.patchPath) &&
      concrete.get([issue.code, repairId, issue.language ?? ""].join("/"));
    if (match) {
      for (const [k, v] of Object.entries(delta)) match.delta[k] = (match.delta[k] ?? 0) + v!;
      // Multiple diagnostics can share a target. Choose the same representative regardless of input order.
      if (!translation)
        match.action.message = [match.action.message, message].sort(compareText)[0]!;
    } else
      s.gap(
        {
          dimension: "structure",
          targetKind,
          targetId,
          ...(issue.language && { language: issue.language }),
          code: issue.code,
          message,
          suggestedTool: T.check,
        },
        delta,
        caps,
      );
  }
}
export function collectFacts(input: TrackScorecardInput) {
  const s = new Facts();
  const { track, topics, audit } = input;
  s.add("descriptionPresent", Number(!!track.description?.trim()));
  s.add("audiencePresent", Number(!!track.audience?.trim()));
  s.add("hasLessons", Number(topics.some((t) => t.lessons.length > 0)));
  s.add("inviteReady", Number(audit.inviteReady));

  collectExecution(s, input);
  const coverage = collectPractice(s, input);
  const modeRepairs = collectContent(s, topics, coverage, input.exercises);
  collectAudit(s, input);
  const languages = collectTranslations(s, input);
  collectIssues(s, input, modeRepairs);
  // Any reason for the existing gate which is not an addressable audit or check stays binding.
  if (!audit.inviteReady && (!s.n("hasLessons") || !s.n("inviteGaps"))) s.add("otherInviteBlock");
  return { s, languages };
}
