import type { LinkTarget } from "./nav";

/** A missing or stale Translation, with a link to the original when the Track can show it. */
export interface TranslationNotice {
  status: "missing" | "stale";
  originalTo?: LinkTarget;
  /** Locale of the original URL. Public pages use it so the link leaves the current prefix. */
  locale?: "en" | "ru";
}

/** The Reading Language switcher. One option is the Track's current choice. */
export interface ReadingChoice {
  language: string;
  languages: readonly string[];
  save: (language: string) => Promise<void> | void;
}
