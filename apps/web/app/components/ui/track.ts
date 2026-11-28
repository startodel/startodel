import type { TrackLanguage, TrackSources } from "@startodel/core";
import type { LinkTarget } from "./nav";

/** A Track as its Owner sees it at the top of the Track page. */
export interface TrackSummary {
  title: string;
  description?: string | null;
  slug: string;
  language: TrackLanguage;
  public: boolean;
  forkCount: number;
  /** The Track this one was forked from. It links to the source while the source is public. */
  forkedFrom?: { login: string; slug: string; to?: LinkTarget } | null;
  sources: TrackSources;
}
