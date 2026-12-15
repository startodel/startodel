import {
  BlockId,
  ExerciseAnswer,
  ExerciseAssessment,
  ExerciseAssessmentMethod,
  ExerciseSubmissionId,
  NonemptyText,
  QuizReasks,
  QuizAnswers,
  QuizSubmissionId,
  DEFAULT_GRILL_SIZE,
  MasteryLevel,
  PracticeLevel,
  Verdict,
} from "@startodel/core";
import { z } from "zod";
import { translatedExerciseHistory } from "../lib/reading";
import {
  entityUrl,
  empty,
  id,
  lessonLookup,
  limit,
  resolveTopic,
  title,
  topicRef,
  trackRef,
  type Register,
  type UserData,
} from "./register";

const grillTitleGuidance =
  "Use only the subject as the title. Omit prefixes such as “Grill:”, “Quiz:” and their equivalents in other languages.";

function grillTitleWarnings(value: string) {
  return /^\s*(?:grill|quiz|разбор|опрос|тест)(?=$|[\s:\p{Pd}])/iu.test(value)
    ? { warnings: [grillTitleGuidance] }
    : {};
}

export function registerPractice(register: Register, data: UserData, origin: string) {
  const practiceBlock = lessonLookup.safeExtend({ blockId: z.string().min(1).max(64) });
  const assessmentNote = NonemptyText.max(5000).optional();
  const questionId = z.strictObject({ questionId: id });
  const sessionId = z.strictObject({ sessionId: id });
  register(
    "get_progress",
    "Read Mastery and optional practiceLevel in perTopic. Practice Level is the lowest scheduled box across the Topic’s queued Exercise steps, including upcoming steps. Exercises never affect Mastery or Track completion. Also returns Mastery counts by level, completed (at least one Lesson and every Lesson read) and total Topics per Track, due review count, ten latest Quiz Attempts with per-question choices, gaps, Confidence and Re-ask results, five latest Exercise Attempts with answers, assessments, feedback, reported assessmentMethod, evidence, assessedAt and versionStatus, and open GrillSessions.",
    empty,
    () => data.getProgress(),
    { readOnlyHint: true },
    z.looseObject({
      perTopic: z.array(
        z.strictObject({
          topicId: id,
          slug: z.string(),
          level: MasteryLevel,
          practiceLevel: PracticeLevel.optional(),
        }),
      ),
      perTrack: z.array(
        z.looseObject({
          trackId: id,
          completed: z.int(),
          total: z.int(),
        }),
      ),
    }),
  );
  register(
    "set_mastery",
    "Record an assessed level (0–4) and optional evidence for one Topic. Returns the Mastery record.",
    z.strictObject({ topic: topicRef, level: MasteryLevel, evidence: z.string().optional() }),
    async ({ topic, level, evidence }) => {
      const parent = await resolveTopic(data, topic);
      if (parent) return data.setMastery(parent.id, level, evidence);
    },
  );
  register(
    "record_quiz_result",
    "Identify the Lesson by lessonId or id and submit answers in question order (1–10). Use an array of zero-based option indices or an array of objects. Each object has choice (index) or unknown: true. For each choice, record the learner’s own confidence if reported: “I'm sure” (sure) or “I think so” (unsure). An unknown response carries no confidence. For Practice, pass reasks (an empty list if there were none) in encounter order with questionIndex, variant (zero-based or null for original wording), and response. Use each missed question at most once. Only first answers determine the score and Mastery. Omit unreported signals. Submit authored option indices even when you shuffle options in chat. Returns the scored Quiz Attempt, questionResults, feedback with the selected optionFeedback when present, the question explanation and Topic Mastery.",
    practiceBlock.safeExtend({
      answers: QuizAnswers,
      reasks: QuizReasks.optional(),
      submissionId: QuizSubmissionId.optional().describe(
        "Generate one UUID per Quiz Attempt and reuse it on delivery retries.",
      ),
    }),
    ({ lessonId, id, blockId, answers, reasks, submissionId }) =>
      data.recordQuizAttempt(lessonId ?? id!, blockId, answers, "mcp", reasks, { submissionId }),
  );
  const exercise = practiceBlock.safeExtend({
    stepId: BlockId.optional(),
    track: trackRef.optional(),
  });
  const locale = async () => (await data.getProfile())?.preferredLanguage ?? "en";
  register(
    "list_exercise_attempts",
    "Read your Solve history newest first by lessonId or id and blockId. Optionally filter by stepId and pass track for the Reading Language. Returns submitted files or answer, assessment, feedback, versionStatus and any Run Results with visible output and hidden Check titles and failure clues. See read_guide agent-workflow.",
    exercise,
    async ({ lessonId, id, blockId, stepId, track }) => {
      const lesson = lessonId ?? id!;
      const attempts = await data.exerciseHistory(lesson, blockId, { stepId });
      return translatedExerciseHistory(data, lesson, blockId, attempts, track, await locale());
    },
    { readOnlyHint: true },
  );
  register(
    "get_exercise_attempt",
    "Read one of your saved answers by attemptId from list_exercise_attempts. Returns the same Solve history entry with versionStatus and any Check results. Pass track for the Reading Language. See read_guide agent-workflow.",
    z.strictObject({ attemptId: id, track: trackRef.optional() }),
    async ({ attemptId, track }) => {
      const attempt = await data.getExerciseAttempt(attemptId);
      if (!attempt) return;
      const history = await translatedExerciseHistory(
        data,
        attempt.lessonId,
        attempt.blockId,
        [attempt],
        track ?? attempt.trackId ?? undefined,
        await locale(),
      );
      return history?.[0];
    },
    { readOnlyHint: true },
  );
  register(
    "submit_exercise_attempt",
    "Save the learner’s answer to a legacy Exercise by lessonId or id and blockId. Pass track (slug or UUID) when studying from a Track. Returns the saved Exercise Attempt with its id for assess_exercise_attempt. Retrying a submissionId returns the stored attempt for that Lesson and Block. Exercise v2 Checks require a Session and run only on the server.",
    practiceBlock.safeExtend({
      answer: ExerciseAnswer,
      track: trackRef.optional(),
      submissionId: ExerciseSubmissionId.optional().describe(
        "Generate one UUID per Exercise Attempt and reuse it on delivery retries.",
      ),
    }),
    ({ lessonId, id, blockId, answer, track, submissionId }) =>
      data.saveExerciseAttempt(lessonId ?? id!, blockId, answer, track, submissionId),
  );
  register(
    "assess_exercise_attempt",
    "After giving feedback, assess a saved legacy Exercise Attempt as got-it, partly or not-yet. Pass its id as attemptId with the same lessonId or id and blockId. Optional fields include learner-facing feedback, concrete evidence and assessmentMethod (self or agent_review). Only a server Check can record test_execution and serverVerified. Every Exercise v2 Block is rejected until #350. Reassessment clears omitted fields. Returns the updated attempt and unchanged Topic Mastery. Only a current assessment schedules the step in the Practice Queue.",
    practiceBlock.safeExtend({
      attemptId: id,
      assessment: ExerciseAssessment,
      feedback: assessmentNote,
      assessmentMethod: ExerciseAssessmentMethod.exclude(["test_execution"], {
        error: "Only the server can record test_execution. Use self or agent_review.",
      }).optional(),
      evidence: assessmentNote,
    }),
    ({ lessonId, id, blockId, attemptId, assessment, ...details }) =>
      data.assessExerciseAttempt(lessonId ?? id!, blockId, attemptId, assessment, details),
  );
  register(
    "mark_lesson_read",
    "Mark a Lesson by lessonId or id as read when the learner confirms. Returns Lesson Progress with the read time and resulting Topic Mastery.",
    lessonLookup,
    ({ lessonId, id }) => data.markLessonRead(lessonId ?? id!),
  );
  register(
    "list_due_reviews",
    "List ReviewItems due by the end of today in UTC, including overdue items and those due later today. Oldest due time first. Defaults to 15 and accepts up to 100.",
    z.strictObject({ limit: limit.default(15) }),
    ({ limit }) => data.listDueReviews(new Date(), limit),
    { readOnlyHint: true },
  );
  register(
    "record_review_result",
    "After reviewing one Topic, record the Verdict and optional reason. Returns the ReviewItem with resulting box and next due time.",
    z.strictObject({ topic: topicRef, verdict: Verdict, reason: z.string().optional() }),
    async ({ topic, verdict, reason }) => {
      const parent = await resolveTopic(data, topic);
      if (parent) return data.recordReviewResult(parent.id, verdict, reason);
    },
  );
  function grillLink<T extends { id: string }>(session: T) {
    return { ...session, url: entityUrl(origin, "grills", session.id) };
  }
  const trackId = id.optional();
  register(
    "start_grill",
    "Open a GrillSession, optionally for one Track. Returns the session and ranked candidate Topics. Target defaults to 15 (up to 100). " +
      grillTitleGuidance,
    z.strictObject({ trackId, title, targetSize: limit.default(DEFAULT_GRILL_SIZE) }),
    async (input) => {
      const grill = await data.startGrillWithCandidates(input);
      if (grill)
        return {
          ...grill,
          session: grillLink(grill.session),
          ...grillTitleWarnings(grill.session.title),
        };
    },
  );
  register(
    "update_grill",
    "Rename an open or finished GrillSession by ID. Returns the updated session and its URL. " +
      grillTitleGuidance,
    sessionId.extend({ title }),
    async ({ sessionId, title }) => {
      const session = await data.updateGrill(sessionId, title);
      if (session) return { ...grillLink(session), ...grillTitleWarnings(session.title) };
    },
  );
  register(
    "get_grill_candidates",
    "Choose prompts from due ReviewItems first and then the weakest Topics. Optionally restrict to one Track. Returns up to 100 candidates, default 15.",
    z.strictObject({ trackId, limit: limit.default(DEFAULT_GRILL_SIZE) }),
    (input) => data.grillCandidates(input),
    { readOnlyHint: true },
  );
  register(
    "add_grill_questions",
    "Append 1–30 ordered prompts to an open GrillSession, optionally linked to Topics by slug or ID. Returns the saved Grill Questions.",
    sessionId.extend({
      questions: z
        .array(z.strictObject({ prompt: title, topic: topicRef.optional() }))
        .min(1)
        .max(30),
    }),
    async ({ sessionId, questions }) => {
      const rows = [];
      for (const { prompt, topic } of questions) {
        const parent = topic && (await resolveTopic(data, topic));
        if (topic && !parent) return undefined;
        rows.push({ prompt, topicId: parent ? parent.id : null });
      }
      const saved = await data.addGrillQuestions(sessionId, rows);
      return saved?.length ? saved : undefined;
    },
  );
  register(
    "get_grill",
    "Resume or inspect a GrillSession by ID. Returns its ordered questions, answers, sources, Verdicts and feedback.",
    sessionId,
    async ({ sessionId }) => {
      const session = await data.getGrill(sessionId);
      if (session) return grillLink(session);
    },
    { readOnlyHint: true },
  );
  register(
    "list_grills",
    "List your GrillSessions newest first, optionally filtered by open or finished status.",
    z.strictObject({ status: z.enum(["open", "finished"]).optional() }),
    async ({ status }) => (await data.listGrills(status)).map(grillLink),
    { readOnlyHint: true },
  );
  register(
    "submit_grill_answer",
    "Save the learner's voice or chat answer to an unjudged Grill Question in an open GrillSession. Returns the Grill Question with the answer, MCP Answer Source and timestamps, ready for judgment.",
    questionId.extend({ answer: title }),
    ({ questionId, answer }) => data.answerGrillQuestion(questionId, answer, "mcp"),
  );
  register(
    "judge_grill_answer",
    "Assess a submitted answer with a strong, partial or weak Verdict and optional feedback. Returns the judged question. Partial and weak refresh its Topic's ReviewItem.",
    questionId.extend({ verdict: Verdict, feedback: z.string().optional() }),
    ({ questionId, verdict, feedback }) => data.judgeGrillQuestion(questionId, verdict, feedback),
  );
  register(
    "finish_grill",
    "Close question and answer entry. Returns the finished session, counts by Verdict and distinct Topic IDs with weak answers.",
    sessionId,
    ({ sessionId }) => data.finishGrillWithSummary(sessionId),
  );
}
