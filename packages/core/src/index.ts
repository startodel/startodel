import type {
  LessonBlocks,
  LessonTerms,
  PreferredLanguage,
  ProfileQuestionnaire,
  TopicSlug,
  TrackLanguage,
  TrackSources,
  TrackVisibility,
} from "./content.ts";
import type { ReviewSchedule, Verdict } from "./review.ts";
export * from "./mcp-scope.ts";
export * from "./content.ts";
export * from "./answer.ts";
export * from "./board.ts";
export * from "./board-visual.ts";
export * from "./board-geometry.ts";
export * from "./board-layout-review.ts";
export * from "./board-compact.ts";
export * from "./board-review.ts";
export * from "./board-placement.ts";
export * from "./content-audit.ts";
export * from "./review.ts";
export * from "./translation.ts";

interface OwnedRecord {
  id: string;
  userId: string;
}
export interface Profile extends OwnedRecord, ProfileQuestionnaire {
  preferredLanguage: PreferredLanguage | null;
}
export interface Topic extends OwnedRecord {
  slug: TopicSlug;
  language: TrackLanguage;
  revision: number;
  title: string;
  summary: string | null;
  objectives: string[];
}
export interface TopicEdge extends OwnedRecord {
  fromTopicId: string;
  toTopicId: string;
}
export interface Track extends OwnedRecord {
  language: TrackLanguage;
  availableLanguages: string[];
  revision: number;
  readingLanguage: string | null;
  slug: string;
  visibility: TrackVisibility;
  title: string;
  description: string | null;
  audience: string | null;
  sources: TrackSources;
}
export interface Lesson extends OwnedRecord {
  topicId: string;
  language: TrackLanguage;
  revision: number;
  title: string;
  summary: string | null;
  position: number;
  blocks: LessonBlocks;
  terms: LessonTerms;
}
export interface GrillSession extends OwnedRecord {
  trackId: string | null;
  title: string;
  status: "open" | "finished";
  targetSize: number;
  finishedAt: Date | null;
}
export interface ReviewItem extends OwnedRecord, ReviewSchedule {
  topicId: string;
  lastResult: Verdict | null;
  reason: string | null;
  lastReviewedAt: Date | null;
}
export * from "./legal.ts";
export * from "./public.ts";
export * from "./study-order.ts";
export * from "./readiness.ts";
export * from "./lesson-limits.ts";
export * from "./lesson-effort.ts";
export * from "./lesson-structure.ts";
export { effectiveCodeMode } from "./code-mode.ts";
export * from "./block-patch.ts";
export * from "./track-check.ts";
export * from "./track-scorecard.ts";
export { teachingEvidence, collectJudgment } from "./scorecard-teaching.ts";
export { isCodeLanguage } from "./code-language.ts";
export * from "./track-graph.ts";
export * from "./public-profile.ts";
export * from "./lesson-terms.ts";
export * from "./term-coverage.ts";
export * from "./practice-queue.ts";
export * from "./runner.ts";
export * from "./exercise-results.ts";
export { projectReviewLesson } from "./lesson-review-view.ts";
export * from "./probe-validity.ts";
export * from "./probe-evidence.ts";
