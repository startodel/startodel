import type { CodeBlockMode } from "./content.ts";

// Older Code Blocks omit mode. Resolve it for display and checks without changing stored content.
type ModeFields = { mode?: unknown; prediction?: unknown };

export function hasPrediction(block: ModeFields) {
  return typeof block.prediction === "string" && !!block.prediction.trim();
}

export function effectiveCodeMode(block: ModeFields): CodeBlockMode {
  const { mode } = block;
  if (mode === "predict-output" || mode === "run-only" || mode === "edit-code") return mode;
  return hasPrediction(block) ? "predict-output" : "edit-code";
}

export function codeModeIssue(block: ModeFields) {
  const mode = effectiveCodeMode(block);
  if (mode === "predict-output") {
    if (!hasPrediction(block))
      return {
        code: "predict_output_without_prediction",
        patchPath: "prediction",
        message: "For predict-output, set prediction to a question about stdout.",
      } as const;
  } else if (hasPrediction(block))
    return {
      code: "prediction_mode_conflict",
      patchPath: "mode",
      message: `Remove the prediction hidden by ${mode} or select predict-output to ask it.`,
    } as const;
}
