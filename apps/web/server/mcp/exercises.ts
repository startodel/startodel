import {
  BlockId,
  ExerciseAnswer,
  ExerciseHintTier,
  ExerciseReviewNote,
  ExerciseAssessment,
  ExerciseAssessmentMethod,
  ExerciseSubmissionId,
  NonemptyText,
  MAX_CODE_FILE_LENGTH,
} from "@startodel/core";
import { z } from "zod";
import { perMinute } from "../lib/rate-limit";
import { explanationRubric, translatedExerciseHistory, translatedSolution } from "../lib/reading";
import { runnerFiles, runForUser } from "../lib/runner";
import { id, exactlyOneOf, trackRef, type Register, type UserData } from "./register";

// Shared across MCP requests and credentials. Never retain the Exercise or tier.
const allowHelp = perMinute(30);

export function registerExercisePractice(register: Register, data: UserData) {
  const practiceBlock = z
    .strictObject({
      exerciseId: id.optional(),
      lessonId: id.optional(),
      id: id.optional(),
      blockId: BlockId.optional(),
    })
    .superRefine(exactlyOneOf("exerciseId", "lessonId", "id"))
    .refine(
      ({ exerciseId, blockId }) => !!exerciseId !== !!blockId,
      "Use exerciseId alone or a Lesson id with blockId.",
    );
  const exercise = practiceBlock.safeExtend({
    stepId: BlockId.optional(),
    track: trackRef.optional(),
  });
  register(
    "read_track_exercise",
    "Read an unlocked Track Exercise as the learner. Use exerciseId from get_track_graph. Returns the introduction, Statement, visible files and Checks, related Lessons, available Hint tiers, Step progress and outcome. When migration is legacy, submit answer for any kind and assess it against the returned solution. Closed Exercises are read-only.",
    z.strictObject({ exerciseId: id }),
    ({ exerciseId }) => data.readTrackExercise(exerciseId),
    { readOnlyHint: true },
  );
  const locale = async () => (await data.getProfile())?.preferredLanguage ?? "en";
  register(
    "list_exercise_attempts",
    "Read your Solve history newest first by exerciseId for a Track Exercise or by lessonId or id and blockId. Optionally filter by stepId. For in-Lesson attempts pass track for the Reading Language. Returns submitted files or answer, assessment, feedback, private reviewNote, versionStatus and any Run Results with visible output and hidden Check titles and failure clues. See read_guide with name agent-workflow.",
    exercise,
    async ({ exerciseId, lessonId, id, blockId, stepId, track }) => {
      if (exerciseId) return data.trackExerciseHistory(exerciseId, stepId);
      const lesson = lessonId ?? id!;
      const attempts = await data.exerciseHistory(lesson, blockId!, { stepId });
      return translatedExerciseHistory(data, lesson, blockId!, attempts, track, await locale());
    },
    { readOnlyHint: true },
  );
  async function present(
    attempt: Awaited<ReturnType<UserData["getExerciseAttempt"]>>,
    track?: string,
  ) {
    if (!attempt?.lessonId || !attempt.blockId) return;
    const history = await translatedExerciseHistory(
      data,
      attempt.lessonId,
      attempt.blockId,
      [attempt],
      track ?? attempt.trackId ?? undefined,
      await locale(),
    );
    return history?.[0];
  }
  register(
    "get_exercise_attempt",
    "Read one of your saved in-Lesson answers by attemptId from list_exercise_attempts. Returns the same Solve history entry with private reviewNote, versionStatus and any Check results. Pass track for the Reading Language. See read_guide with name agent-workflow.",
    z.strictObject({ attemptId: id, track: trackRef.optional() }),
    async ({ attemptId, track }) => present(await data.getExerciseAttempt(attemptId), track),
    { readOnlyHint: true },
  );
  async function help(
    { exerciseId, lessonId, id, blockId, track, stepId }: z.infer<typeof exercise>,
    request: { kind: "hint"; tier?: string } | { kind: "solution" },
  ) {
    if (!allowHelp(data.userId))
      throw new RangeError("Exercise help rate limit exceeded. Try again in a minute.");
    if (exerciseId)
      return request.kind === "hint"
        ? data.trackExerciseHint(exerciseId, stepId, request.tier)
        : data.revealTrackExerciseSolution(exerciseId, stepId);
    return translatedSolution(
      data,
      lessonId ?? id!,
      blockId!,
      track,
      await locale(),
      stepId ?? null,
      request,
    );
  }
  register(
    "get_next_exercise_hint",
    "Offer one Exercise v2 hint before the solution by default. Supply exerciseId for a Track Exercise or lessonId or id with blockId for a Lesson. Include stepId for stepped Exercises. Omit tier for the first available hint or pass nudge, concept or near-solution in order. Returns hint with tier and text. Track Exercises use the original language. No hint history is kept. See read_guide with name agent-workflow.",
    exercise.safeExtend({ tier: ExerciseHintTier.optional() }),
    ({ tier, ...target }) => help(target, { kind: "hint", tier }),
    { readOnlyHint: true },
  );
  register(
    "reveal_exercise_solution",
    "When the learner asks, show the full Exercise v2 solution immediately, even before a hint or Check. Pass learnerRequested true and either exerciseId or lessonId or id with blockId. Include stepId for stepped Exercises. Warn first that revealing any Step closes an open Track Exercise as solved with help. Returns solution files and explanation. Track Exercises use the original language. See read_guide with name agent-workflow.",
    exercise.safeExtend({ learnerRequested: z.literal(true) }),
    (target) => help(target, { kind: "solution" }),
  );
  register(
    "submit_exercise_attempt",
    "Check one Exercise v2 Step or save a legacy answer. Supply exerciseId for a Track Exercise or lessonId or id with blockId and optional track for a Lesson. Include stepId for stepped Exercises. Track Exercises close permanently on solving every Step or revealing any solution. Send files mapping every starter path to edited text for write or fix, prediction for predict, or answer for explain and legacy. An explanation returns the rubric for assess_exercise_attempt. For a Track Exercise with migration legacy use answer for every kind. Compare it with the returned solution, then assess it. Check uses the server's tests and your Runner limits. Returns the saved attempt with id and any Run Results. Reuse submissionId only on delivery retries for the same Exercise and Step. See read_guide with name agent-workflow.",
    exercise
      .safeExtend({
        answer: ExerciseAnswer.optional(),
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
        ({ files, prediction, answer }) =>
          [files, prediction, answer].filter((value) => value !== undefined).length === 1,
        "Supply exactly one of files, prediction or answer.",
      ),
    async ({
      exerciseId,
      lessonId,
      id,
      blockId,
      stepId,
      files,
      prediction,
      answer,
      track,
      submissionId,
    }) => {
      const execute = (request: Parameters<typeof runForUser>[1]) =>
        runForUser(data.userId, request, "learn");
      const input = files ? { files } : { prediction: prediction! };
      if (exerciseId) {
        const attempt = await data.checkTrackExercise(
          exerciseId,
          {
            stepId,
            submissionId,
            ...(answer === undefined ? input : { answer }),
          },
          execute,
        );
        if (!attempt || answer === undefined || attempt.versionStatus !== "current") return attempt;
        return { ...attempt, ...(await data.trackExerciseRubric(exerciseId, stepId)) };
      }
      const lesson = lessonId ?? id!;
      if (answer !== undefined) {
        const attempt = await data.saveExerciseAttempt(
          lesson,
          blockId!,
          answer,
          track,
          submissionId,
          stepId,
        );
        if (!attempt) return;
        const rubric = await explanationRubric(
          data,
          lesson,
          blockId!,
          track,
          await locale(),
          stepId,
          attempt.exerciseHash,
        );
        return { ...attempt, rubric };
      }
      const attempt = await data.checkExercise(
        lesson,
        blockId!,
        { ...input, stepId, submissionId, trackRef: track },
        execute,
      );
      return present(attempt, track);
    },
  );
  const assessmentNote = NonemptyText.max(5000).optional();
  register(
    "assess_exercise_attempt",
    "Assess a saved explain or legacy answer as got-it or not-yet. Only in-Lesson legacy Exercises accept partly. Auto-migrated Track Exercises use got-it or not-yet for every kind. Pass its id as attemptId with exerciseId for a Track Exercise or with lessonId or id and blockId for a Lesson. The first got-it counts for a Track Exercise Step. Closed Exercises reject assessments. Optional fields include learner-facing feedback, concrete evidence and assessmentMethod (self or agent_review). Only a server Check can record test_execution and serverVerified. Reassessment clears omitted fields. Returns the updated attempt. Only in-Lesson attempts include Topic Mastery. For executable v2 Steps use submit_exercise_attempt. For a private review of an in-Lesson attempt, supply reviewNote alone with the same identifiers (plain text up to 5,000 characters, null to clear). Returns attemptId and reviewNote without changing assessment or feedback. See read_guide with name agent-workflow.",
    practiceBlock
      .safeExtend({
        attemptId: id,
        assessment: ExerciseAssessment.optional(),
        reviewNote: ExerciseReviewNote.optional(),
        feedback: assessmentNote,
        assessmentMethod: ExerciseAssessmentMethod.exclude(["test_execution"], {
          error: "Only the server can record test_execution. Use self or agent_review.",
        }).optional(),
        evidence: assessmentNote,
      })
      .refine(
        ({ reviewNote, assessment, feedback, evidence, assessmentMethod }) =>
          reviewNote === undefined
            ? assessment !== undefined
            : [assessment, feedback, evidence, assessmentMethod].every(
                (field) => field === undefined,
              ),
        "Supply either assessment with optional details or reviewNote alone.",
      ),
    async ({
      exerciseId,
      lessonId,
      id,
      blockId,
      attemptId,
      assessment,
      reviewNote,
      ...details
    }) => {
      if (exerciseId) {
        if (!assessment || assessment === "partly")
          throw new RangeError("Assess a Track Exercise answer as got-it or not-yet.");
        return data.assessTrackExercise(exerciseId, attemptId, assessment, details);
      }
      const lesson = lessonId ?? id!;
      if (reviewNote !== undefined)
        return data.saveExerciseReviewNote(lesson, blockId!, attemptId, reviewNote);
      const result = await data.assessExerciseAttempt(
        lesson,
        blockId!,
        attemptId,
        assessment!,
        details,
      );
      if (result) return result;
      const attempt = await data.getExerciseAttempt(attemptId);
      if (
        attempt?.report &&
        attempt.lessonId === lesson.toLowerCase() &&
        attempt.blockId === blockId
      )
        throw new RangeError(
          "Only Check can assess executable Steps. Use submit_exercise_attempt.",
        );
    },
  );
}
