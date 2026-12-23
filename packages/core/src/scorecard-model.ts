import type { collectTeaching, TeachingEvidence } from "./scorecard-teaching.ts";
import type { AuditRubric, LessonRubricResult, RubricAxis } from "./content-audit.ts";
import type { LessonBlocks, LessonTerms, StoredExercise } from "./content.ts";
import type { TrackCheckReport } from "./track-check.ts";
import type { TranslationReport } from "./translation.ts";

export const SCORECARD_WEIGHTS = {
  structure: 15,
  execution: 20,
  practice: 15,
  quizzes: 15,
  pedagogy: 10,
  audits: 15,
  multilingual: 10,
} as const;
export type DimensionKey = keyof typeof SCORECARD_WEIGHTS;
export const SCORECARD_RULES = {
  pass: 90,
  flagship: 95,
  minimumRubricScore: 4,
  /** @deprecated Former kind target, retained for consumers of version 1. */
  kinds: 4,
  languages: 2,
  actionLimit: 20,
  errorPenalty: 25,
  warningPenalty: 3,
  quizWarningPenalty: 5,
  pedagogyWarningPenalty: 5,
  failedExecutionCeiling: 50,
} as const;
export const SCORECARD_CAPS = {
  check_errors: 40,
  execution_failed: 60,
  audit_red: 70,
  not_invite_ready: 75,
  execution_incomplete: 89,
  flagship_needs_second_language: 94,
  language_not_available: 94,
  flagship_needs_rubrics: 94,
  flagship_needs_teaching_recheck: 94,
} as const;
export type Cap = keyof typeof SCORECARD_CAPS;
export const targetKinds = [
  "track",
  "topic",
  "lesson",
  "block",
  "exercise",
  "term",
  "translation",
] as const;
export type TargetKind = (typeof targetKinds)[number];
export type AuditLevel = "green" | "yellow" | "red" | "unchecked";
export type VerificationItem = {
  kind: "output" | "exercise";
  id: string;
  lessonId?: string;
  status: "verified" | "failed" | "unverified";
  /** A current stdout match whose process exited unsuccessfully. */
  nonzeroExitCode?: number;
};
export type AuditItem = {
  group: "blocks" | "exercises" | "subjects";
  targetKind: TargetKind;
  id: string;
  subject: string;
  level: AuditLevel;
  lessonId?: string;
};
export type TrackScorecardInput = {
  track: { id: string; description: string | null; audience: string | null };
  report: TrackCheckReport;
  topics: readonly {
    id: string;
    position: number;
    objectives: readonly string[];
    lessons: readonly { id: string; position: number; blocks: LessonBlocks; terms: LessonTerms }[];
  }[];
  exercises: readonly {
    id: string;
    body: StoredExercise;
    unlockedBy: readonly string[];
    relatedLessons: readonly string[];
  }[];
  verifications: readonly VerificationItem[];
  edges?: readonly { fromTopicId: string; toTopicId: string }[];
  audit: {
    inviteReady: boolean;
    items: readonly AuditItem[];
    lessons?: readonly { id: string; rubric: LessonRubricResult }[];
    latestRubric?: (AuditRubric & { stale: boolean }) | null;
  };
  translations: TranslationReport;
  targetLanguages: readonly string[];
  unpublishedLanguages?: readonly string[];
  singleLanguageRequested?: boolean;
  teaching?: TeachingEvidence;
};
export interface EditorialIssue {
  code: string;
  lessonId?: string;
  axis: RubricAxis | "all";
  score?: number;
  blockId?: string;
  nextBlockId?: string;
  comment?: string;
  correction?: string;
  suggestedTool: string;
}
export interface NextAction extends Partial<EditorialIssue> {
  priority: number;
  dimension: DimensionKey;
  code: string;
  targetKind: TargetKind;
  targetId?: string;
  language?: string;
  message: string;
  estimatedGain: number;
  suggestedTool: string;
}
export type TrackScorecard = {
  trackId: string;
  scorecardVersion: 1;
  teaching: ReturnType<typeof collectTeaching>;
  tier: "draft" | "invite_ready" | "flagship";
  overallScore: number;
  uncappedScore: number;
  blockers: { code: Cap; message: string; cap: number }[];
  targetLanguages: string[];
  unpublishedLanguages: string[];
  dimensions: {
    key: DimensionKey;
    score: number;
    weight: number;
    passed: boolean;
    applicable: boolean;
    metrics: Record<string, number | null>;
  }[];
  editorial: {
    rubricScope: "original";
    minimum: number;
    lessonCounts: { current: number; missing: number; stale: number; weak: number };
    trackStatus: "missing" | "stale" | "current";
    issues: EditorialIssue[];
  };
  nextActions: NextAction[];
  totalActionCount: number;
};
export type Repair = Partial<Record<string, number>>;
export interface Gap {
  action: Omit<NextAction, "priority" | "estimatedGain">;
  delta: Repair;
  caps: Cap[];
}
export function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}
// Numeric sufficient statistics: additive counters, including one numerator and denominator
// per ratio. Simulating a repair touches only these counters, not the content or database.
export class Facts {
  private counts = new Map<string, number>();
  readonly gaps: Gap[] = [];
  n(key: string) {
    return this.counts.get(key) ?? 0;
  }
  add(key: string, by = 1) {
    this.counts.set(key, this.n(key) + by);
  }
  ratio(key: string, pass: boolean) {
    this.add(key + "Total");
    if (pass) this.add(key);
  }
  gap(action: Gap["action"], delta: Repair = {}, caps: Cap[] = []) {
    this.gaps.push({ action, delta, caps });
  }
}
export const SCORECARD_TOOLS = {
  check: "check_track",
  validate: "validate_exercise",
  edit: "edit_lesson_blocks",
  exercise: "update_track_exercise",
  create: "create_track_exercise",
  audit: "get_track_audit",
  gradeLesson: "record_lesson_rubrics",
  gradeTrack: "finish_audit_run",
  translate: "get_translation_status",
  track: "update_track",
} as const;
