import type { PublicBlock, TrackLanguage, TrackSources, TranslationStatus } from "@startodel/core";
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
  public: boolean;
  forkCount: number;
  /** The Track this one was forked from. It links to the source while the source is public. */
  forkedFrom?: { login: string; slug: string; to?: LinkTarget } | null;
  sources: TrackSources;
}

/** A Public Fork in the list under a Public Track. */
export interface PublicFork {
  login: string;
  slug: string;
  title: string;
  language: TrackLanguage;
  /** Visible Languages. The list filter matches these when the Fork came from the public API. */
  visibleLanguages?: readonly string[];
  /** When the Fork was created, in words. */
  updated: string;
  to: string;
  /** The Owner's name, when the list has it. */
  name?: string | null;
  /** The Owner's Public Profile, while it is enabled. */
  profileTo?: LinkTarget;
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
  /** Where a guest signs in to create a Fork. */
  signInTo: LinkTarget;
  /** The reader's Fork, once they have one. */
  forked?: LinkTarget;
  isFork?: boolean;
  forking?: boolean;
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
