import type { TranslationStatus, VerifiedPracticeProgress } from "@startodel/core";

/** A Topic as its page shows it: the Mastery, the Lessons and the Topics on its signal path. */
export interface TopicDetails {
  topic: {
    id: string;
    title: string;
    slug: string;
    summary?: string | null;
    objectives?: string[];
    language?: string;
    translation?: TranslationStatus;
    lang?: string;
  };
  mastery: { level: number };
  practice: VerifiedPracticeProgress;
  lessons: { id: string; title: string; readAt: string | null; lang?: string }[];
  prerequisites: { id: string; title: string; lang?: string }[];
  dependents: { id: string; title: string; lang?: string }[];
}
