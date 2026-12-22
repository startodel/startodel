import { rubricAxes, type AuditRubric } from "./content-audit.ts";
import {
  compareText,
  SCORECARD_RULES,
  SCORECARD_TOOLS as tools,
  type EditorialIssue,
  type Facts,
  type TrackScorecard,
  type TrackScorecardInput,
} from "./scorecard-model.ts";
import { studyOrder } from "./study-order.ts";

const minimum = SCORECARD_RULES.minimumRubricScore;
function weakAxes(rubric: AuditRubric) {
  return rubricAxes.filter((axis) => rubric[axis] < minimum).sort((a, b) => rubric[a] - rubric[b]);
}

// Use membership as the denominator, even when a caller has only a partial audit.
// Freshness belongs to the audit reader, which checks revisions, context and the run snapshot.
export function collectEditorial(
  s: Facts,
  { track, topics, edges = [], audit }: TrackScorecardInput,
): TrackScorecard["editorial"] {
  const lessonCounts = { current: 0, missing: 0, stale: 0, weak: 0 };
  const grades = new Map(audit.lessons?.map(({ id, rubric }) => [id, rubric]));
  const byTopic = topics.map(({ id, position, lessons }) => {
    const issues: EditorialIssue[] = [];
    let lowest: number = minimum;
    for (const { id: lessonId } of lessons.toSorted(
      (a, b) => a.position - b.position || compareText(a.id, b.id),
    )) {
      const rubric = grades.get(lessonId);
      const status = rubric?.status ?? "missing";
      lessonCounts[status]++;
      if (rubric?.status !== "current") {
        issues.push({
          code: "lesson_rubric_" + status,
          lessonId,
          axis: "all",
          suggestedTool: tools.gradeLesson,
        });
        continue;
      }
      const axes = weakAxes(rubric);
      if (axes.length) lessonCounts.weak++;
      for (const axis of axes) {
        lowest = Math.min(lowest, rubric[axis]);
        issues.push({
          code: "lesson_rubric_weak",
          lessonId,
          axis,
          score: rubric[axis],
          ...rubric.findings[axis],
          suggestedTool: tools.edit,
        });
      }
    }
    return { id, position, issues, lowest };
  });
  // An upstream edit can invalidate downstream grades. Among available Topics
  // start with the lowest observed grade, then break ties in teaching order.
  const ordered = studyOrder(
    byTopic.sort(
      (a, b) => a.lowest - b.lowest || a.position - b.position || compareText(a.id, b.id),
    ),
    edges.map(({ fromTopicId: from, toTopicId: to }) => ({ from, to })),
  );
  const issues = ordered.flatMap((topic) => topic.issues);
  const grade = audit.latestRubric;
  const trackStatus = !grade ? "missing" : grade.stale ? "stale" : "current";
  if (!grade || grade.stale) {
    issues.push({
      code: "track_rubric_" + trackStatus,
      axis: "all",
      suggestedTool: tools.gradeTrack,
    });
  } else {
    for (const axis of weakAxes(grade))
      issues.push({
        code: "track_rubric_weak",
        axis,
        score: grade[axis],
        ...(grade.comment && { comment: grade.comment }),
        suggestedTool: tools.gradeTrack,
      });
  }
  s.add("rubricGaps", issues.length);
  for (const issue of issues) {
    const { lessonId, axis, score, correction } = issue;
    const message = lessonId
      ? axis === "all"
        ? "Review the original Lesson for this Track Audience and record all five axes in an Audit Run."
        : `Repair ${axis} (${score}/5). ${correction} Recheck the edit and reassess the Lesson.`
      : (axis === "all" ? "" : `Address Track ${axis} (${score}/5). `) +
        "After repairs and green audits, assess the whole Track in a fresh Audit Run and finish with rubric.";
    s.gap(
      {
        ...issue,
        dimension: "audits",
        targetKind: lessonId ? "lesson" : "track",
        targetId: lessonId ?? track.id,
        message,
      },
      { rubricGaps: -1 },
      ["flagship_needs_rubrics"],
    );
  }
  return { rubricScope: "original", minimum, lessonCounts, trackStatus, issues };
}
