import type { TrackVisibility } from "@startodel/core";
import type { IconName } from "./icons";
import type { LinkTarget } from "./nav";

// The planned access-request specimen also shows a Track shared by request.
export type TrackAccess = TrackVisibility | "gated";
export const trackAccessIcon: Record<TrackAccess, IconName> = {
  private: "lock",
  public: "pad",
  invite: "key",
  gated: "lock-pad",
};

export interface SyllabusLesson {
  id: string;
  title: string;
  /** Left out for a locked Lesson, which stays unlinked. */
  to?: LinkTarget;
  locked?: boolean;
  /** Open to everybody as a free preview. */
  preview?: boolean;
  /** Left out where there is no Lesson Progress, as for a visitor without access. */
  read?: boolean;
}
export interface SyllabusTopic {
  id: string;
  title: string;
  lessons: SyllabusLesson[];
}

export type AccessRequestState = "signed-out" | "available" | "pending" | "granted" | "declined";

export interface AccessLearner {
  handle: string;
  avatarUrl?: string | null;
}
export interface AccessPending {
  id: string;
  learner: AccessLearner;
  message?: string | null;
  requestedAt: string;
}
export interface AccessGrant {
  id: string;
  learner: AccessLearner;
  grantedAt: string;
  lastActiveAt?: string | null;
}
