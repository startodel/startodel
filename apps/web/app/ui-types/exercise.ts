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
  queued: boolean;
  hintTiers: HintTier[];
};
export type ExercisePractice = {
  hash: string;
  steps: StepState[];
};
export type ExerciseHistoryEntry = {
  id: string;
  createdAt: string;
  assessment: ExerciseAssessment | null;
  feedback: string | null;
  versionStatus: ExerciseVersionStatus;
} & ({ answer: string } | (ExerciseReport & { files: Record<string, string> }));

export interface ExerciseActions {
  defer(action: "later" | "done-for-now", step: StepState): Promise<boolean>;
  hint(step: StepState, tier: HintTier): Promise<string | undefined>;
  solution(step: StepState): Promise<Solution | undefined>;
  check(step: StepState, files: Record<string, string>): Promise<ExerciseHistoryEntry | string>;
  history(step: StepState): Promise<ExerciseHistoryEntry[] | undefined>;
}
