import {
  QuizReasks,
  QuizAnswers,
  QuizSubmissionId,
  DEFAULT_GRILL_SIZE,
  MasteryLevel,
  PracticeLevel,
  Verdict,
} from "@startodel/core";
import { z } from "zod";
import { registerExercisePractice } from "./exercises";
import {
  entityUrl,
  resolveTrack,
  trackRef,
  id,
  lessonLookup,
  limit,
  resolveTopic,
  title,
  topicRef,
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
  const questionId = z.strictObject({ questionId: id });
  const sessionId = z.strictObject({ sessionId: id });
  const exerciseRef = z.strictObject({
    topicId: id,
    lessonId: id,
    blockId: z.string(),
    title: z.string(),
  });
  register(
    "get_progress",
    "Without a filter, read perTopic Mastery and optional practiceLevel, Mastery distribution, perTrack completion, due Review count, ten latest Quiz Attempts, five latest Exercise Attempts and open GrillSessions. Pass track (slug or UUID) for one Track’s Lesson counts, per-Topic levels, latest Quiz mistakes, trackExercises counts (total, solved and solvedWithHelp), in-Lesson Exercises grouped as solved, deferred, attempted but unsolved or not started, due Reviews, Next Step and separate due Exercise Steps. Deferred means a queued Step has no assessment on the current Block Hash. Practice Level is the lowest scheduled box including upcoming Steps. Exercises never affect Mastery or Track completion. See read_guide with name agent-workflow.",
    z.strictObject({ track: trackRef.optional() }),
    async ({ track }) =>
      track ? resolveTrack(track, (ref) => data.getTrackProgress(ref)) : data.getProgress(),
    { readOnlyHint: true },
    z.looseObject({
      exercises: z
        .strictObject({
          solved: z.array(exerciseRef),
          deferred: z.array(exerciseRef),
          attempted: z.array(exerciseRef),
          notStarted: z.array(exerciseRef),
        })
        .optional(),
      quizMistakes: z
        .array(
          z.looseObject({
            topicId: id,
            lessonId: id,
            blockId: z.string(),
            questionIndex: z.int(),
            prompt: z.string(),
            chosen: z.string().nullable(),
            unknown: z.boolean(),
          }),
        )
        .optional(),
      dueReviews: z
        .array(z.looseObject({ topicId: id, title: z.string(), dueAt: z.string() }))
        .optional(),
      dueExerciseSteps: z
        .array(
          exerciseRef.extend({
            stepId: z.string().nullable(),
            box: PracticeLevel,
            dueAt: z.string(),
            solved: z.boolean(),
          }),
        )
        .optional(),
      nextStep: z.looseObject({ kind: z.string() }).optional(),
      perTopic: z.array(
        z.strictObject({
          topicId: id,
          slug: z.string(),
          level: MasteryLevel,
          practiceLevel: PracticeLevel.optional(),
          title: z.string().optional(),
          readCount: z.int().optional(),
          lessonCount: z.int().optional(),
        }),
      ),
      perTrack: z.array(
        z.looseObject({
          trackId: id,
          completed: z.int(),
          total: z.int(),
          readCount: z.int().optional(),
          lessonCount: z.int().optional(),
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
  registerExercisePractice(register, data);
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
