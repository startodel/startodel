import type {
  PublicBlock,
  TrackLanguage,
  TrackSources,
  TrackVisibility,
  TranslationStatus,
} from "@startodel/core";
import type { publicTrackTopics } from "../utils/public-track";
import type { LinkTarget } from "./nav";

/** A Track as its Owner sees it at the top of the Track page. */
export interface TrackSummary {
  title: string;
  description?: string | null;
  slug: string;
  language: TrackLanguage;
  /** Languages the Owner can read this Track in. One language hides the switcher. */
  availableLanguages?: readonly string[];
  translation?: TranslationStatus;
  visibility: TrackVisibility;
  enrolled?: boolean;
  sources: TrackSources;
}

export interface TopicProgress {
  slug: string;
  level: number;
  readCount: number;
  lessonCount: number;
}

/** A Topic of a Public Track in study order, with its board tag, Lessons and study time. */
export type PublicTrackTopic = ReturnType<typeof publicTrackTopics>[number];

/** Who reads a Public Track, and where its one action takes them. */
export interface PublicTrackViewer {
  role: "owner" | "learner" | "guest";
  /** The Owner's own Track page. */
  workspaceTo: LinkTarget;
  signInTo?: LinkTarget;
  started?: LinkTarget;
  starting?: boolean;
}

/** The opening of one Lesson, shown on a Public Track as a sample of how Lessons work. */
export interface LessonPeek {
  id: string;
  title: string;
  blocks: PublicBlock[];
  /** Study time of the whole Lesson. */
  minutes?: number;
  to?: LinkTarget;
  /** Interface locale of the Lesson link. */
  locale?: "en" | "ru";
  /** Language of the excerpt, when it differs from the interface. */
  lang?: string;
}

export interface InviteCodeRow {
  id: string;
  batchId: string;
  label: string;
  codeTail: string;
  status: "unused" | "redeemed" | "revoked";
  redeemer: string | null;
  redeemedAt: string | null;
  revokedAt: string | null;
}

export type WorkspaceTrackHeader = Pick<TrackSummary, "slug" | "title" | "visibility"> & {
  id: string;
  enrolled: boolean;
};

export interface TrackPageLinks {
  track: LinkTarget;
  audit: LinkTarget;
  analytics: LinkTarget;
  codes?: LinkTarget;
}

type ExerciseLink = { lessonId: string; blockId: string; title: string };
export interface TrackProgress {
  perTrack: { trackSlug: string; readCount: number; lessonCount: number }[];
  perTopic: {
    topicId: string;
    title: string;
    level: number;
    practiceLevel?: number;
    readCount: number;
    lessonCount: number;
  }[];
  trackExercises?: { total: number; solved: number; solvedWithHelp: number };
  exercises: Record<"solved" | "deferred" | "attempted" | "notStarted", ExerciseLink[]>;
  quizMistakes: {
    lessonId: string;
    blockId: string;
    questionIndex: number;
    prompt: string;
    chosen: string | null;
  }[];
  dueReviews: { topicId: string; title: string; hasQuiz: boolean }[];
  dueExerciseSteps: (ExerciseLink & { stepId: string | null })[];
  nextStep:
    | { kind: "review"; title: string; href: string }
    | { kind: "study"; topic: { title: string; firstLessonId: string } }
    | { kind: "grill"; id: string; title: string }
    | { kind: "plan" | "awaiting_author" | "first-track" };
}
