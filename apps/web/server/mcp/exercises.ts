import {
  BlockId,
  ExerciseAnswer,
  ExerciseOrder,
  ExerciseHintTier,
  PreferredLanguage,
  ExerciseAssessment,
  ExerciseAssessmentMethod,
  ExerciseSubmissionId,
  NonemptyText,
  MAX_CODE_FILE_LENGTH,
} from "@startodel/core";
import { z } from "zod";
import { perMinute } from "../lib/rate-limit";
import { runnerFiles, runForUser } from "../lib/runner";
import { id, type Register, type UserData } from "./register";

// Shared across MCP requests and credentials. Never retain the Exercise or tier.
const allowHelp = perMinute(30);

export function registerExercisePractice(register: Register, data: UserData) {
  const exercise = z.strictObject({ exerciseId: id, stepId: BlockId.optional() });
  const language = PreferredLanguage.optional().describe(
    "Use the same reading locale for read, help and submission. Only current, available Translations apply.",
  );
  register(
    "read_track_exercise",
    "Read an unlocked Track Exercise as the learner. Use exerciseId from get_track_graph. Returns the introduction, Statement, stably shuffled order items, visible files and Checks, related Lessons, available Hint tiers, Step progress and outcome. When migration is legacy, submit answer for any kind and assess it against the returned solution. Closed Exercises are read-only.",
    z.strictObject({ exerciseId: id, language }),
    ({ exerciseId, language }) => data.readTrackExercise(exerciseId, language),
    { readOnlyHint: true },
  );
  register(
    "list_exercise_attempts",
    "Read your Solve history newest first by exerciseId. Optionally filter by stepId. Returns your submitted files, order or answer, assessment, feedback, private reviewNote, versionStatus and any Run Results with visible output and hidden Check titles and failure clues. See read_guide with name agent-workflow.",
    exercise,
    ({ exerciseId, stepId }) => data.trackExerciseHistory(exerciseId, stepId),
    { readOnlyHint: true },
  );
  async function help(
    { exerciseId, stepId, language }: z.infer<typeof exercise> & { language?: string },
    request: { kind: "hint"; tier?: string } | { kind: "solution" },
  ) {
    if (!allowHelp(data.userId))
      throw new RangeError("Exercise help rate limit exceeded. Try again in a minute.");
    return request.kind === "hint"
      ? data.trackExerciseHint(exerciseId, stepId, request.tier, language)
      : data.revealTrackExerciseSolution(exerciseId, stepId, language);
  }
  register(
    "get_next_exercise_hint",
    "Offer one Exercise v2 hint before the solution by default. Supply exerciseId. Include stepId for stepped Exercises. Omit tier for the first available hint or pass nudge, concept or near-solution in order. Returns hint with tier and text. Pass the same language as for read_track_exercise. No hint history is kept. See read_guide with name agent-workflow.",
    exercise.safeExtend({ language, tier: ExerciseHintTier.optional() }),
    ({ tier, ...target }) => help(target, { kind: "hint", tier }),
    { readOnlyHint: true },
  );
  register(
    "reveal_exercise_solution",
    "When the learner asks, show the full Exercise v2 solution immediately, even before a hint or Check. Pass learnerRequested true and exerciseId. Include stepId for stepped Exercises. Warn first that revealing any Step closes an open Track Exercise as solved with help. Returns solution files and explanation. Pass the same language as for read_track_exercise. See read_guide with name agent-workflow.",
    exercise.safeExtend({ language, learnerRequested: z.literal(true) }),
    (target) => help(target, { kind: "solution" }),
  );
  register(
    "submit_exercise_attempt",
    "Check one Track Exercise Step by exerciseId. Include stepId for stepped Exercises. Track Exercises close permanently on solving every Step or revealing any solution. For an answer Step send the learner’s text or decimal string in answer and the same language as on read. The server verifies it without running code. For an order Step send order with every item id exactly once in the learner’s sequence. A mismatch reports only how many items are in place. Send answer for explain. It returns the rubric for assess_exercise_attempt. For code, send files mapping every starter path to edited text for write or fix, or prediction for the program output in predict. For a Track Exercise with migration legacy use answer for every kind. Compare it with the returned solution, then assess it. Only executable Steps use the server's tests and your Runner limits. Returns the saved attempt with id and any Run Results. Reuse submissionId only on delivery retries for the same Exercise and Step. See read_guide with name agent-workflow.",
    exercise
      .safeExtend({
        language,
        answer: ExerciseAnswer.optional(),
        order: ExerciseOrder.optional(),
        // A plain z.record would silently discard a submitted "__proto__" path.
        files: z
          .unknown()
          .pipe(runnerFiles)
          .meta({
            type: "object",
            additionalProperties: { type: "string", maxLength: MAX_CODE_FILE_LENGTH },
          })
          .optional(),
        prediction: z.string().max(MAX_CODE_FILE_LENGTH).optional(),
        submissionId: ExerciseSubmissionId.optional().describe(
          "Generate one UUID per Exercise Attempt and reuse it on delivery retries.",
        ),
      })
      .refine(
        ({ files, prediction, answer, order }) =>
          [files, prediction, answer, order].filter((value) => value !== undefined).length === 1,
        "Supply exactly one of files, prediction, order or answer.",
      ),
    async ({ exerciseId, stepId, files, prediction, answer, order, submissionId, language }) => {
      const execute = (request: Parameters<typeof runForUser>[1]) =>
        runForUser(data.userId, request, "learn");
      const input = order ? { order } : files ? { files } : { prediction: prediction! };
      const attempt = await data.checkTrackExercise(
        exerciseId,
        {
          stepId,
          submissionId,
          ...(answer === undefined ? input : { answer }),
        },
        execute,
        language,
      );
      if (
        !attempt ||
        attempt.serverVerified ||
        answer === undefined ||
        attempt.versionStatus !== "current"
      )
        return attempt;
      return { ...attempt, ...(await data.trackExerciseRubric(exerciseId, stepId, language)) };
    },
  );
  const assessmentNote = NonemptyText.max(5000).optional();
  register(
    "assess_exercise_attempt",
    "Assess a saved explain answer against the rubric or an auto-migrated answer against the reference. Supply exerciseId and attemptId. The first got-it counts for the Step. Closed Exercises reject assessments. Optional fields include learner-facing feedback, concrete evidence and assessmentMethod (self or agent_review). Only a server Check can record test_execution and serverVerified. On reassessment, an omitted assessmentMethod is stored as agent_review, while omitted feedback and evidence are cleared. See read_guide with name agent-workflow.",
    z.strictObject({
      exerciseId: id,
      attemptId: id,
      assessment: ExerciseAssessment.exclude(["partly"]),
      feedback: assessmentNote,
      assessmentMethod: ExerciseAssessmentMethod.exclude(["test_execution"], {
        error: "Only the server can record test_execution. Use self or agent_review.",
      }).optional(),
      evidence: assessmentNote,
    }),
    ({ exerciseId, attemptId, assessment, ...details }) =>
      data.assessTrackExercise(exerciseId, attemptId, assessment, details),
  );
}
