import type {
  ExerciseAssessment,
  ExerciseReport,
  ExerciseTask,
  ExerciseVersionStatus,
  PublicExercise,
} from "@startodel/core";

export type VisibleTask =
  | Extract<PublicExercise, { kind: string }>
  | Extract<PublicExercise, { steps: unknown }>["steps"][number];
export type HintTier = ExerciseTask["hints"][number]["tier"];
export type Solution = Pick<ExerciseTask, "files" | "explanation">;
export type StepState = {
  stepId: string | null;
  solved: boolean;
  latest?: ExerciseHistoryEntry;
  hintTiers: HintTier[];
};
export type ExercisePractice = {
  hash: string;
  steps: StepState[];
};
export type ExerciseHistoryEntry = {
  id: string;
  solution?: Solution;
  createdAt: string;
  assessment: ExerciseAssessment | null;
  feedback: string | null;
  reviewNote: string | null;
  versionStatus: ExerciseVersionStatus;
} & (
  | { answer: string }
  | { order: string[]; inPlace: number }
  | (ExerciseReport & ({ files: Record<string, string> } | { answer: string }))
);
export type CheckInput =
  | { files: Record<string, string> }
  | { prediction: string }
  | { order: string[] }
  | { rubric: true }
  | { answer: string; assessment?: "got-it" | "not-yet" }
  | { attemptId: string; assessment: "got-it" | "not-yet" };

export interface ExerciseActions {
  hint(step: StepState, tier: HintTier): Promise<string | undefined>;
  solution(step: StepState): Promise<Solution | undefined>;
  check(
    step: StepState,
    input: CheckInput,
  ): Promise<ExerciseHistoryEntry | { rubric: string[] } | string>;
  review(
    attemptId: string,
    reviewNote: string | null,
  ): Promise<{ reviewNote: string | null } | undefined>;
  history(step?: StepState): Promise<ExerciseHistoryEntry[] | undefined>;
}

export type PracticeView = {
  expanded: string[];
  focus?: string;
  search: string;
  filter: "pending" | "all" | "ready" | "locked" | "results";
  offset: number;
};

export type TrackExerciseOutcome = "not-started" | "solved" | "solved-with-help";
export type ExerciseLesson = { id: string; title: string };
export type TrackExerciseSummary = {
  goal?: string;
  id: string;
  title: string;
  locked: boolean;
  outcome: TrackExerciseOutcome;
  remaining: ExerciseLesson[];
};
export type StepActions = Pick<ExerciseActions, "check" | "hint" | "solution" | "history"> &
  Partial<Pick<ExerciseActions, "review">>;
