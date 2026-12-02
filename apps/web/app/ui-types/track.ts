import type { TrackLanguage, TrackSources, TranslationStatus } from "@startodel/core";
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
