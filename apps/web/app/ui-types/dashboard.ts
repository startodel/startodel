import type { TrackLanguage } from "@startodel/core";
import type { LinkTarget } from "./nav";

/** The Next Step as the page works it out from the Owner's data. */
export type DashboardNext = {
  title: string;
  kind?: string;
  why?: string;
  to?: LinkTarget;
  /** Names the primary action that leads to `to`. */
  action?: string;
  /** A prompt for the external agent, when the step is the agent's. */
  prompt?: string;
  /** Names the prompt when it is not the action to take now. */
  promptLabel?: string;
  tool?: string;
  /** A second action, such as the next scheduled Review. */
  reviewTo?: LinkTarget;
  reviewAction?: string;
} & ({ mode: "review"; topicId: string; count: number } | { mode: "study" } | { mode?: undefined });

/** A Track on the Dashboard with its completion. */
export interface TrackRow {
  trackId: string;
  title: string;
  language: TrackLanguage;
  to: LinkTarget;
  /** The Mastery level of every Topic, in study order. */
  levels: number[];
  completed: number;
  total: number;
  percent: number;
}
