/** A Topic as its page shows it: the Mastery, the Lessons and the Topics on its signal path. */
export interface TopicDetails {
  topic: { id: string; title: string; slug: string; summary?: string | null };
  mastery: { level: number };
  lessons: { id: string; title: string; readAt: string | null }[];
  prerequisites: { id: string; title: string }[];
  dependents: { id: string; title: string }[];
}
