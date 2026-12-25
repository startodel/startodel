import { ownerPublicTrackLink } from "../lib/reading";
import {
  FlagStatus,
  LESSON_TARGET_MINUTES,
  LessonBlockPayloads,
  LessonBlockUpdates,
  type LessonBlocks,
  LessonTermInputs,
  LessonTerms,
  MasteryLevel,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  QUIZ_CORRECT_LENGTH_MIN_EXTRA,
  QUIZ_LENGTH_TELL_MIN_OPTION_LENGTH,
  TOPIC_LESSON_COUNT,
  TopicLookup,
  TopicSlug,
  TopicObjectives,
  TrackLanguage,
  TranslationLanguage,
  lessonCharCounts,
  lessonSizeMetrics,
  lessonSizeWarnings,
  withoutExpectedOutput,
  assertRequestedLanguage,
} from "@startodel/core";
import { z } from "zod";
import { registerTrackContent } from "./track-content";
import { registerTrackExercises } from "./track-exercises";
import { registerExerciseValidation, writeStepWarnings } from "./validate-exercise";
import { registerVerificationJobs } from "./verification-tools";
import { checkExperiment, CodeExperiment } from "./code-experiment";
import { checkTrackOutput } from "./expected-output";
import { TRACK_VALIDATION_MS } from "./track-validation";
import { lessonWarnings } from "./lesson-warnings";
import {
  exerciseWriting,
  codeWriting,
  lessonDiagnostics,
  lessonCodeFields,
  registerLessonBlocks,
} from "./lesson-blocks";
import { privateTrackPath } from "../../shared/locale";
import {
  authoringHint,
  catalogKey,
  entityUrl,
  expectedRevision,
  exactlyOneOf,
  id,
  lessonLookup,
  lessonResult,
  lessonCardResult,
  resolveTopic,
  resolveTrack,
  trackRef,
  trackLookup,
  summary,
  title,
  topicRef,
  topicProgressResult,
  type Register,
  type UserData,
} from "./register";

export function registerCatalog(register: Register, data: UserData, origin: string) {
  register(
    "list_flags",
    "Read feedback on your Tracks. Each Flag belongs to the Track where it was submitted, even when Tracks share a Lesson. Filter by your Track slug or ID and status (open by default). During a Content Audit, read unclear and too-hard Flags as evidence for Lesson flow and Block clarity.",
    z.strictObject({ track: trackRef.optional(), status: FlagStatus.optional() }),
    async ({ track, status }) => {
      const owned = track ? await resolveTrack(track, data.getTrack) : undefined;
      if (track && !owned) return;
      return data.listFlags(status, owned?.id);
    },
    { readOnlyHint: true },
  );
  register(
    "resolve_flag",
    "Resolve the Flag ID returned by list_flags once you have addressed it. Flags submitted on the same Lesson in other Tracks have their own IDs. Tell the author what changed.",
    z.strictObject({ id }),
    ({ id }) => data.setFlagStatus(id, "resolved"),
  );
  const summaryHelp =
    "Write the Topic summary as one short plain-text sentence naming the problem it solves or its core mental model. Omit Markdown, lists, line breaks, Lesson outlines and learner-outcome phrasing.";
  const objectivesHelp =
    "Write 3–6 distinct, verifiable outcomes the learner can demonstrate after the Topic, one plain-text action per item, without repeating the summary.";
  const topicInput = z.strictObject({
    slug: TopicSlug,
    title,
    summary: summary.describe(summaryHelp),
    objectives: TopicObjectives.optional().describe(objectivesHelp),
    language: TrackLanguage.optional(),
  });
  const edge = z
    .strictObject({ from: TopicSlug, to: TopicSlug })
    .refine((e) => e.from !== e.to, "Expected distinct endpoints");
  register(
    "upsert_topics",
    `Create or revise up to 100 Topics, once per slug. Returns a slug-to-ID map, or { topics: map, authoring } when track is supplied. The authoring hint counts attached Topics only. ${summaryHelp} ${objectivesHelp} Omit objectives to keep them or pass [] to clear them. Omit summary to keep it, or supply null or an empty string to clear it. language sets the original language of a new Topic: the Topic's language, then the batch language, then the Primary Language of track when you pass one, then the preferred UI language, then the title. An existing Topic keeps its language unless that Topic sets language.`,
    z.strictObject({
      language: TrackLanguage.optional(),
      track: trackRef.optional(),
      topics: z
        .array(topicInput)
        .min(1)
        .max(100)
        .refine(
          (rows) => new Set(rows.map((t) => t.slug)).size === rows.length,
          "Expected unique slugs",
        ),
    }),
    async ({ topics, language, track }) => {
      const selected = track ? await resolveTrack(track, data.getTrack) : undefined;
      if (track && !selected) return;
      const rows = await data.upsertTopics(topics, { language, trackLanguage: selected?.language });
      const ids = Object.fromEntries(rows.map((t) => [t.slug, t.id]));
      return selected ? { topics: ids, authoring: await authoringHint(data, selected.id) } : ids;
    },
  );
  register(
    "list_topics",
    "Search your Topic Catalog by optional literal slug prefix. Returns Topics with lessonCount and Mastery levels (0 if unassessed). Pass language to read each Topic in that language, with translation original, up_to_date, stale or missing.",
    z.strictObject({
      prefix: z
        .string()
        .max(120)
        .regex(/^[a-z0-9/-]*$/)
        .optional(),
      language: TrackLanguage.optional(),
    }),
    async ({ prefix, language }) => {
      const topics = await data.listTopicsWithMastery(prefix);
      if (language && topics.length)
        assertRequestedLanguage(
          language,
          topics.map((topic) => topic.language),
        );
      return (await data.presentTopics(topics, language)).map((topic) => ({
        ...topic,
        url: entityUrl(origin, "topics", topic.id),
      }));
    },
    { readOnlyHint: true },
    z.object({ items: z.array(topicProgressResult) }),
  );
  register(
    "get_topic",
    "Inspect a Topic by exactly one slug or ID. Returns its Mastery, Lesson summaries, prerequisites and dependents. Use the member Topic ID from get_track_graph for an Enrollment. Pass language to read translated text, with translation original, up_to_date, stale or missing on each Topic and Lesson.",
    TopicLookup.safeExtend({ language: TrackLanguage.optional() }),
    async (ref) => {
      const details = await data.getTopicDetails(catalogKey(ref));
      if (!details) return;
      const topic = await data.presentTopic(details.topic, ref.language);
      const lessons = await data.presentLessonSummaries(details.lessons, ref.language);
      return {
        ...details,
        lessons: lessons.map((lesson) => lessonLink(lesson)),
        prerequisites: await data.presentTopics(details.prerequisites, ref.language),
        dependents: await data.presentTopics(details.dependents, ref.language),
        topic: topic && { ...topic, url: entityUrl(origin, "topics", topic.id) },
      };
    },
    { readOnlyHint: true },
    z.looseObject({
      mastery: z.looseObject({ level: MasteryLevel }),
    }),
  );
  register(
    "update_topic",
    `Revise the title, summary or objectives of an existing Topic across its Tracks. Identify it by exactly one id or slug. ${summaryHelp} ${objectivesHelp} Omit objectives to keep them or pass [] to clear them. Omit summary to preserve it or pass null to clear it. Pass language to write a Translation instead of the original. Set translated objectives to null to restore the original list. Keep identifiers and technical terms as in the original. The app never translates. Topic Translations are shared by every Track that includes the Topic. The original language, or no language, writes the original and increments its revision when the text changes. Use expectedRevision to reject stale edits and dryRun to preview. Both check the original revision, including for Translations.`,
    TopicLookup.safeExtend({
      expectedRevision,
      dryRun: z.boolean().optional(),
      title: title.optional(),
      summary: summary.describe(summaryHelp),
      objectives: TopicObjectives.nullish().describe(objectivesHelp),
      language: TrackLanguage.optional(),
    }),
    async ({ id, slug, expectedRevision, dryRun, ...patch }) => {
      const topic = await data.updateTopic(catalogKey({ id, slug }), patch, {
        expectedRevision,
        dryRun,
      });
      if (!topic) return;
      const viewed =
        "translation" in topic ? topic : await data.presentTopic(topic, patch.language);
      return { ...viewed, ...(dryRun && { dryRun: true }) };
    },
  );
  const deleteOptions = { expectedRevision, confirmDeleteProgress: z.boolean().optional() };
  const deleteProgressHelp =
    "Without learner data, this deletes immediately. Otherwise it refuses with distinct learner and row counts by kind, including the Owner's data. Share the counts with the author. Only after explicit confirmation, repeat with confirmDeleteProgress: true (default false) and the current expectedRevision. A stale revision always fails.";
  register(
    "delete_topic",
    `Permanently delete a Topic from your Topic Catalog and every Track by exactly one id or slug. Removes memberships, prerequisite edges, Lessons, Translations and associated learner data, including Mastery, Reviews, soft-lock opens and Grill Questions. ${deleteProgressHelp} Read the Topic revision with get_topic or get_track_content. If a Track Exercise on any Track links one of its Lessons in unlockedBy or relatedLessons, nothing is deleted. Relink the listed fields with update_track_exercise or, only if intended, delete those Exercises with delete_track_exercise before retrying. To remove only a membership, use detach_topic_from_track.`,
    TopicLookup.safeExtend(deleteOptions),
    ({ id, slug, ...options }) => data.deleteTopic(catalogKey({ id, slug }), options),
  );
  register(
    "add_edges",
    "Add up to 200 prerequisite-to-dependent pairs by slug. Existing edges are retained. A batch that would introduce a cycle is rejected and nothing from that batch is written. Returns the number of supplied pairs after the whole batch succeeds.",
    z.strictObject({ edges: z.array(edge).min(1).max(200) }),
    ({ edges }) => data.addEdges(edges),
  );
  register(
    "remove_edge",
    "Remove a prerequisite relationship by its two slugs. Returns the removed TopicEdge.",
    edge,
    async ({ from, to }) => {
      const [a, b] = await Promise.all([data.getTopicBySlug(from), data.getTopicBySlug(to)]);
      if (a && b) return data.removeEdge(a.id, b.id);
    },
  );
  register(
    "attach_topics_to_track",
    "Put the ordered unique slugs first in the Track and retain other members in order. Returns memberships under items with Topic id, slug, title and zero-based position, plus a Track authoring hint. Safe to repeat.",
    z.strictObject({
      trackId: id,
      slugs: z
        .array(TopicSlug)
        .min(1)
        .refine((s) => new Set(s).size === s.length, "Expected unique slugs"),
    }),
    async ({ trackId, slugs }) => {
      const items = await data.attachTopics(trackId, slugs);
      if (items) return { items, authoring: await authoringHint(data, trackId) };
    },
  );
  register(
    "detach_topic_from_track",
    "Remove one membership by Track ID and Topic Slug. Returns the detached membership and preserves the Topic and its Lessons. Only Exercises on this Track linking those Lessons in unlockedBy or relatedLessons block removal. Relink the listed fields with update_track_exercise or, only if intended, delete those Exercises with delete_track_exercise before retrying.",
    z.strictObject({ trackId: id, slug: TopicSlug }),
    async ({ trackId, slug }) => {
      const topic = await data.getTopicBySlug(slug);
      if (topic) return data.detachTopicFromTrack(trackId, topic.id);
    },
  );
  register(
    "get_track_graph",
    "Read a Track by track (slug or UUID) or trackId (UUID). Returns exercises in Track order with id, title, locked, remaining Lessons and outcome. Use read_track_exercise for an unlocked item. Also returns its canonical track.url, ordered Topics, Mastery, Lesson and read counts, internal edges, suggested Topics and nextAction (lesson, finished or awaiting_author). nextTopicId identifies the Topic chosen for that action, if any. Completed prerequisites and prerequisites at Mastery 2 or higher unlock dependents. nextLesson mirrors the lesson action for compatibility. Pass language to read Track and Topic text in that language, with a translation status on each.",
    trackLookup.safeExtend({
      language: TrackLanguage.optional(),
    }),
    async ({ trackId, track, language }) => {
      const graph = track
        ? await resolveTrack(track, (key) => data.getTrackGraph(key))
        : await data.getTrackGraph(trackId!);
      if (!graph) return;
      const viewed = await data.presentTrack(graph.track, language);
      const publicLink = await ownerPublicTrackLink(graph.track, language);
      const topics = await data.presentTopics(graph.topics, language, graph.track.id);
      const byId = new Map(topics.map((topic) => [topic.id, topic]));
      const edges = graph.edges.map((edge) => {
        const from = byId.get(edge.fromTopicId)!;
        const to = byId.get(edge.toTopicId)!;
        return {
          ...edge,
          fromSlug: from.slug,
          toSlug: to.slug,
          fromTitle: from.title,
          toTitle: to.title,
        };
      });
      return {
        ...graph,
        track: viewed && {
          ...viewed,
          url: new URL(privateTrackPath(viewed.slug), origin).href,
          ...(publicLink && { publicUrl: new URL(publicLink.to, origin).href }),
        },
        topics: topics.map((t) => ({ ...t, url: entityUrl(origin, "topics", t.id) })),
        suggestedNextTopics: await data.presentTopics(
          graph.suggestedNextTopics,
          language,
          graph.track.id,
        ),
        edges,
      };
    },
    { readOnlyHint: true },
    z.looseObject({
      topics: z.array(topicProgressResult),
    }),
  );
  registerTrackExercises(register, data);
  registerExerciseValidation(register, data);
  registerVerificationJobs(register, data);
  register(
    "get_track_scorecard",
    "Read the readiness score, tier, blockers and nextActions for a Track you own. Flagship requires green Topic and Track flows and a current rubric for every original Lesson and the whole Track, all axes at least 4/5 (strong). A 5 earns no bonus. Missing, stale or weak rubrics trigger flagship_needs_rubrics and cap the score at 94. Read editorial.lessonCounts (weak is a subset of current) and editorial.trackStatus. Use editorial.issues for all rubric gaps in prerequisite order and get_track_audit for evidence. nextActions previews up to 20 ranked actions across all dimensions. totalActionCount gives the full count. Rubrics assess original teaching only. Read teaching.core and teaching.extension separately. An unresolved core teaching_gap triggers flagship_needs_teaching_recheck (94). Check both linked retests on the current reading. Each preview shows at most five findings. Page list_track_probes and get_probe_evidence even at 100. No probe quota. Isolation is self-reported. Retracted support is excluded. Review unknown findings independently. Coverage and human learning remain unestablished. A synced target must be available, visible and current with all learner-facing fields covered. Inspect missingFields in get_translation_status. Neither proves learner outcomes or translation quality. Practice checks all Hint tiers and, for write and fix, visible and hidden Checks and test files. Topic links, kind mix and easy entry are descriptive. See lessons-and-blocks for scoring. Lesson Quiz, reading band, Diagram and Prediction rates describe format. Study time and sizeAdvisories do not affect scores, nextActions or flagship. Structure warnings includes sizeAdvisories. Only predict-output needs a prediction. Check lessonStructure in check_track for repeated patterns. Target languages default to its original and all Available Languages. The original is always included. Owners may pass a supported unpublished language (ru or en) to preview draft translation completeness before enabling it with update_track. unpublishedLanguages lists those target languages that are not yet Available Languages. A language_not_available blocker caps the score below flagship until they are enabled. Non-owners stay limited to Available Languages. Unsupported or malformed tags are rejected. This read-only Tool makes no writes and starts no verification. Use start_track_verification for a background pass over the original examples and Exercises, then poll get_track_verification. Use check_track for structural checks and Expected Output or validate_exercise for targeted practice checks. Recheck after repairs.",
    z.strictObject({
      trackId: id,
      targetLanguages: z.array(TrackLanguage).min(1).max(10).optional(),
    }),
    ({ trackId, targetLanguages }) => data.getTrackScorecard(trackId, { targetLanguages }),
    { readOnlyHint: true },
  );
  const proposedEdge = z.strictObject({ from: TopicSlug, to: TopicSlug });
  register(
    "check_track",
    `Read a Track by track (slug or UUID) or trackId (UUID). Unsupported markup or line breaks in stored Quiz prompts, option text or feedback produce quiz_invalid_text errors, including the language for a Translation. Optional proposedEdges are prerequisite-to-dependent slug pairs, at most 200, validated as a dry run as if added, without writing. Returns ok and issues. board_version_unavailable warns when a Board Block needs a new published version or removal. When the Track has Lessons, lessonStructure reports Lesson, Block and effective runnable mode counts, distinct sequences and up to five repeated openings and endings of one to three Blocks for editorial review only. Repeated drills can be intentional. ok is false when any issue has severity error. Warnings leave ok true. Each issue has code, severity (error or warning), slugs, topicId and lessonId when a Topic or Lesson is the subject, and a short English message. Quiz question issues include lessonId, blockId, zero-based questionIndex, optionIndex for a specific option, and a patchPath to use in edit_lesson_blocks. An empty Quiz points to questions. Track Exercise findings identify exerciseId, patchPath and stepId for Step fields. exercise_invalid_lesson reports invalid Lesson links. For Exercise v2, exercise_too_long flags a single task over 10 minutes or a Capstone without steps. exercise_multiple_goals flags chained goals or over six requirements on a single non-capstone task. exercise_no_visible_check and exercise_hidden_test_leaks point to missing visible Checks or copied Hidden Test lines. ${writeStepWarnings} No Exercise runs here. Call validate_exercise separately. An explain Step uses a rubric and runs nothing. Runner findings apply only to executable Steps. exercise_auto_migrated identifies reference-based tasks. Only when checking code-writing coverage, set checkWriteExercise true to report topic_without_write_exercise for Topics whose Lessons unlock Track Exercises but no write task, except a non-code Topic whose unlocked Exercises include an answer or order task. Exercises are optional. topic_without_quiz flags each Topic with Lessons and no Quiz because automatic Mastery 2 requires Quiz evidence. track_audience_missing and topic_objectives_missing flag absent fields when Lessons exist. topic_objectives_count flags a non-empty list outside 3–6 items. topic_objective_not_plain_text flags a leading list or heading marker. Graph errors are a cycle, with its path, and a proposed TopicEdge that references a slug not on the Track. Content errors are a Topic with no Lessons, a Lesson with no Blocks, and a Quiz question with a missing or out-of-range correctIndex, fewer than 2 options, or duplicate options. Graph warnings are a TopicEdge pointing backwards against Track order, a Topic after the first with no incoming prerequisite inside the Track, and a Topic unreachable from the Track's roots. Roots have no incoming TopicEdge inside the Track. The owner-only external_prerequisite warning names a Catalog prerequisite outside the Track. Trace it with get_topic, including any missing teaching. Review it against the Track Audience. Enrollment uses only internal edges. quiz_option_position_reference warns once per Quiz field that refers to an option by label or position, including in Translations. Content warnings are a Topic outside the recommended range of ${TOPIC_LESSON_COUNT.min}–${TOPIC_LESSON_COUNT.max} Lessons (topic_lesson_count), an original Topic summary with a line break or leading list or heading marker (topic_summary_not_plain_text), correct answers skewed to one position in a Lesson (at least 4 answers, with three quarters at one correctIndex) or across the Track (that same rule, or more than 40% of at least 10 answers when that share also beats an even split of the widest question), a correct option longer than 1.3x the average distractor and at least ${QUIZ_CORRECT_LENGTH_MIN_EXTRA} characters longer than that average, with at least one trimmed option of ${QUIZ_LENGTH_TELL_MIN_OPTION_LENGTH} characters or more (quiz_correct_longer), a duplicate or near-duplicate Quiz question in another Lesson (quiz_duplicate_question), a question missing its own snippet when its Quiz immediately follows a Code Block or a Comparison with a recognized code language, or its prompt, Question Variant or option refers to a surrounding code example or names a top-level variable (including destructured bindings), function or class declared by an earlier Code Block or Comparison side in the same Lesson in JavaScript, JSX, TypeScript or TSX (quiz_question_needs_code), and distinctive wording in a Quiz prompt, Question Variant or option that is absent from the current Lesson, earlier Lessons of its Topic and all Lessons of its direct or transitive prerequisite Topics inside the Track, including their glossaries (quiz_term_not_taught). For the snippet check, a Code Block or code Comparison provides evidence in its Lesson, a real code snippet provides evidence only within its Quiz, and a recognized code language without source identifies an incomplete snippet only for that item. Generic references immediately after a prose Comparison do not inherit unrelated code context. The check skips a Question Variant with its own or inherited snippet. Question snippets supply wording only in their own Lesson. The wording check skips route paths, standalone file names and inline code that does not parse as JavaScript. In parseable examples it skips string literals and locally declared names and checks the external APIs. Reuse the Lesson’s wording, teach the term first, or define it in the Lesson glossary. Further content warnings cover a Lesson over the advisory thresholds (${MAX_LESSON_BLOCKS} Blocks, ${MAX_LESSON_TEXT_LENGTH} characters of learner-facing text, ${MAX_LESSON_CODE_LENGTH} characters of code, or ${MAX_LESSON_CODE_BLOCKS} Code Blocks), and an empty or very short Track description. code_not_runnable_when_runtime_available flags plain JavaScript, TypeScript or Python examples. guided_local_setup_mismatch points to a visible translated Callout that loses the one-worker startup instructions or Boolean edit. Editable TypeScript and JavaScript in write Exercises and runnable Node.js examples get Language Intelligence across files. Other languages have syntax highlighting where supported. run_instruction_in_prose flags local copy, save or run directions in Theory or a Code explanation only if the Lesson has a runnable Code Block or the direction explicitly refers to code. prediction_in_prose flags output questions in Theory or a Callout immediately before or after a runnable Code Block without a prediction. Beside plain JavaScript, TypeScript or Python, it flags an explicit request to predict output and compare it after running. For a program output question, set mode to predict-output and put the question on the runnable example. predict_output_without_prediction flags a missing prompt only in predict-output. Without mode the reader uses predict-output with a prompt and edit-code otherwise. prediction_mode_conflict flags a prediction with run-only or edit-code. For one Owner experiment, pass experiment to replay the editable Code Block instead of the Expected Output sweep. Use get_track_content for the original revision and Block hash and get_lesson_review_view after the instructionBlockId for its language, snapshot and ordered visible quotes. For a Code Block with experiment, cite its own experiment.instructions. Compare exact stdout or one labeled number with a required change. See lessons-and-blocks. Inspect experimentCheck.status even when ok is true. experiment_not_verified warns on anything short of a full fresh replay. Without experiment, for the Track Owner, check_track runs all original runnable Blocks with expectedOutput in order, within ${TRACK_VALIDATION_MS / 1000} seconds and the author budget. expected_output_mismatch warns with lessonId, blockId and a short expected vs actual diff. expected_output_not_verified warns when a run is inconclusive, with lessonId, blockId and the reason. expected_output_nonzero_exit warns when stdout matches expectedOutput but the program exits nonzero; that Block still counts as matched. outputChecks counts total, verified (matched plus mismatched), notVerified (inconclusive runs) and pending. runner_unavailable stops the page the same way as runner_busy and runner_rate_limited, leaving the current Block pending. While pending, wait retryAfterSeconds if present and pass outputChecks.nextCursor as outputCursor. Unchanged conclusive output checks use stored results without Runner budget; outputChecks.cached counts these. Set recheck to run fresh. Each call repeats the full static report but reports only this call’s output results; checkedBefore counts earlier Blocks. code_without_trace flags missing notes in a runnable example at notes or files[i].notes. code_retold_in_following_theory flags repeated line markers in the Theory immediately after code. Use a Content Audit to check that the walkthrough explains every unfamiliar operation. Other Lesson quality warnings include code_line_too_long, block_too_many_new_terms, teaching_forward_reference and track_without_links. A Topic with no Lessons is an error and does not also warn about the Lesson count. lesson_text_too_long counts learner-facing prose. lesson_code_too_long counts ${lessonCodeFields}. lesson_term_unused warns when the reader cannot mark a Term name or alias in teaching prose, including inline code spans. A partial glossary Translation also warns with translation_missing. Translation warnings cover every Available Language including the Primary Language when an original differs from it. translation_missing identifies an absent Track, Topic, Lesson or Track Exercise Translation or a missing learner-facing field on a current Translation. Use patchPath and any blockId or stepId to locate the field. translation_stale identifies a stale Translation. A translation_stale issue with a question path identifies Quiz wording that falls back to the original until rewritten. Each carries language, and topicId or lessonId when a Topic or Lesson is the subject. They leave ok true and do not block publishing. The graph check cannot judge meaning, only structure. Call it after building or editing a Track, and again before publishing. Fix every error. Review warnings. Size and Topic Lesson-count advisories describe the material, not defects to repair; fix or justify the others. The app never translates, so you write each missing Translation and Stale Translation. Publishing is blocked while any issue is an error.`,
    trackLookup.safeExtend({
      checkWriteExercise: z.boolean().optional(),
      outputCursor: z.string().optional(),
      experiment: CodeExperiment.optional(),
      recheck: z.boolean().optional(),
      proposedEdges: z.array(proposedEdge).max(200).optional(),
    }),
    async ({
      trackId,
      track,
      proposedEdges,
      checkWriteExercise,
      outputCursor,
      recheck,
      experiment,
    }) => {
      if (experiment && (outputCursor !== undefined || recheck !== undefined))
        throw new RangeError("An experiment always runs fresh. Omit outputCursor and recheck.");
      const deadline = AbortSignal.timeout(TRACK_VALIDATION_MS);
      const check = (key: string | { slug: string }) =>
        data.checkTrackWithContent(key, proposedEdges, checkWriteExercise);
      const checked = track ? await resolveTrack(track, check) : await check(trackId!);
      if (checked && experiment) return checkExperiment(data, checked, experiment, deadline);
      if (checked) return checkTrackOutput(data, checked, deadline, outputCursor, recheck);
    },
    { readOnlyHint: true },
  );
  register(
    "get_translation_status",
    "Read translation coverage for one Track by track (slug or UUID) or trackId (UUID). Without language, report Available Languages only. Owners may pass a supported unpublished language to inspect a draft without publishing it; enrolled learners may only request an Available Language. Returns primaryLanguage, availableLanguages and visibleLanguages. A language is visible when it is the Primary Language, or it is an Available Language whose Track title and description and every member Topic title are translated or originally in that language. Also returns the Track text, each member Topic and each Lesson with a status per Available Language: original, up_to_date, stale or missing. Status measures revision freshness. Even an up_to_date Translation can be partial. For partial text, missingFields lists each missing patchPath with blockId or stepId where applicable. Each Lesson status includes untranslatedBlockIds for Blocks with learner-facing text but no usable Translation. Shared code needs no Translation. Lessons with Terms also report untranslatedTermIds. The original language lists none. Call it to see which languages are visible and which text is missing or stale. Owners also receive exercises in position order with the same four statuses. A stale Track Exercise Translation has a different source hash and the reader uses the original body. Complete all missing fields when refreshing it. An entry with migration: legacy needs a replacement body before it can be translated. Enrolled learners do not receive exercises. After you edit an original, call this, refresh each Stale Translation, then call check_track. The app never translates. Read-only.",
    trackLookup.safeExtend({
      language: TrackLanguage.optional(),
    }),
    async ({ trackId, track, language }) => {
      const report = track
        ? await resolveTrack(track, (key) => data.getTranslationStatus(key, language))
        : await data.getTranslationStatus(trackId!, language);
      if (!report) return;
      return report;
    },
    { readOnlyHint: true },
  );
  function lessonLink<
    T extends { id: string; userId?: string; translation?: string; blocks?: LessonBlocks },
  >(row: T, read = false) {
    const original = !row.translation || row.translation === "original";
    return {
      ...row,
      ...(row.blocks &&
        (!read || !original || row.userId !== data.userId) && {
          blocks: row.blocks.map((block) =>
            original && row.userId === data.userId ? block : withoutExpectedOutput(block),
          ),
        }),
      url: entityUrl(origin, "lessons", row.id),
    };
  }
  type LessonCard = NonNullable<Awaited<ReturnType<UserData["getLesson"]>>> & {
    translation?: string;
    readAt?: Date | null;
    warnings?: string[];
  };
  function writeWarnings(row: LessonCard) {
    return [...(row.warnings ?? []), ...lessonSizeWarnings(row.blocks), ...lessonWarnings(row)];
  }
  function writtenLesson(row: LessonCard) {
    const warnings = writeWarnings(row);
    return {
      ...lessonLink(row),
      translation: row.translation ?? "original",
      ...(warnings.length > 0 && { warnings }),
    };
  }
  function lessonCard(
    row: LessonCard,
    topicSlug: string,
    options: { includeBlocks?: boolean; blockIds?: boolean; warn?: boolean; read?: boolean },
  ) {
    const warnings = options.warn ? writeWarnings(row) : [];
    const counts = lessonCharCounts(row.blocks);
    const summary = {
      id: row.id,
      title: row.title,
      summary: row.summary,
      topicSlug,
      position: row.position,
      blockCount: row.blocks.length,
      charCount: counts.textChars,
      textChars: counts.textChars,
      codeChars: counts.codeChars,
      updatedAt: row.updatedAt,
      language: row.language,
      revision: row.revision,
      translation: row.translation ?? "original",
      ...("readAt" in row ? { readAt: row.readAt } : {}),
      url: entityUrl(origin, "lessons", row.id),
      ...(warnings.length > 0 && { warnings }),
      ...(options.blockIds ? { blockIds: row.blocks.map((block) => block.id) } : {}),
    };
    if (!options.includeBlocks) return summary;
    return { ...lessonLink(row, options.read), ...summary };
  }
  async function publishLesson(
    row: LessonCard & {
      results?: { index: number; op: string; blockId: string }[];
      textCharsBefore?: number;
      codeCharsBefore?: number;
    },
    options: {
      includeBlocks?: boolean;
      blockIds?: boolean;
      dryRun?: boolean;
      results?: boolean;
    },
  ) {
    const { results, textCharsBefore, codeCharsBefore, ...lesson } = row;
    const topic = await data.getTopic(lesson.topicId);
    if (!topic) return writtenLesson(lesson);
    const card = lessonCard(lesson, topic.slug, {
      includeBlocks: options.includeBlocks,
      blockIds: options.blockIds,
      warn: true,
    });
    const metrics = lessonSizeMetrics(lesson.blocks);
    return {
      ...card,
      ...("diagnostics" in row && { diagnostics: row.diagnostics }),
      ...("diagnosticComparison" in row && {
        diagnosticComparison: row.diagnosticComparison,
        ...(!("pair" in row) && {
          changedQuestions: "changedQuestions" in row ? row.changedQuestions : [],
        }),
      }),
      ...("pair" in row && { pair: row.pair }),
      ...(options.results ? { results: results ?? [] } : {}),
      ...(options.dryRun ? { dryRun: true, codeBlockCount: metrics.codeBlocks } : {}),
      ...(options.dryRun && textCharsBefore !== undefined
        ? {
            textCharsBefore,
            textCharsAfter: metrics.textChars,
            codeCharsBefore,
            codeCharsAfter: metrics.codeChars,
          }
        : {}),
    };
  }
  const lessonParent = z
    .strictObject({
      topic: topicRef.optional(),
      ...TopicLookup.shape,
      language: TrackLanguage.optional(),
    })
    .superRefine(exactlyOneOf("topic", "id", "slug"));
  function parentTopic({ topic, id, slug }: z.infer<typeof lessonParent>) {
    if (topic) return resolveTopic(data, topic);
    return data.getTopic(catalogKey({ id, slug }));
  }
  const lesson = z.strictObject({
    title,
    summary,
    blocks: LessonBlockPayloads,
    terms: LessonTermInputs.optional(),
  });
  const lessonWriting = [
    "Before drafting or revising, read_guide teaching-plan. Solve contrasting cases and use check_teaching_plan. Verify the saved reading before scaling the approach.",
    "Teach one observable outcome in one coherent scenario. Connect the prerequisite to the next use. Show evidence such as a passage or a calculation. Choose a walkthrough, visual model, Comparison, experiment or practice first. No fixed Block order or required tip, recap, Diagram or Prediction. For an optional Board Block, use the exact versionId from a chosen public /b/ link with title and caption. Only its Owner can publish a Board in the app.",
    "Define unfamiliar words in the Lesson text and add them to the terms field. Show what changes under which condition, who acts and why. Keep the essential explanation visible in the Lesson feed without opening Code Notes or an API reference. Change one condition and ask for the reason without answer choices. Give feedback on the deciding distinction.",
    "Quiz prompts, option text and feedback use one line with only inline code, bold or italic markup. Only for a question about code, put its snippet in questions[i].code. Use { text, feedback? } options: explain each wrong choice in its feedback and the right answer in the question’s explanation. Keep authored order. Practice shuffles questions and options and keeps the option order on Re-ask. Refer to choices by content.",
    `The ${LESSON_TARGET_MINUTES.min}–${LESSON_TARGET_MINUTES.max} minutes reading band is descriptive. Keep prerequisites and causal steps even when a Lesson crosses a size advisory. Advisory thresholds are ${MAX_LESSON_BLOCKS} Blocks, ${MAX_LESSON_TEXT_LENGTH} text characters, ${MAX_LESSON_CODE_LENGTH} code characters and ${MAX_LESSON_CODE_BLOCKS} Code Blocks.`,
    exerciseWriting,
    codeWriting,
    "For the contract and Block formats, read startodel://guide/lessons-and-blocks or call read_guide with name lessons-and-blocks. To trace the handoff to the next Lesson, call read_guide with name teaching-review. For worked cases, use read_guide with name lesson-design. For voice, terminology and feedback, use read_guide with name editorial-standard.",
  ].join(" ");
  register(
    "create_lesson",
    `Create in topic (slug or UUID), id (Topic UUID) or slug. Omit afterLessonId or pass null to append, or name a Lesson in the same Topic to insert after it. To insert first, append then move_lesson without afterLessonId. Supply Block ids to keep them or omit to assign. Omit language to use the Topic’s. Pass track for a scoped authoring hint, includeBlocks for the full Lesson. Use dryRun to preview. The preview id is not reserved. ${lessonWriting}`,
    lessonParent.safeExtend({
      ...lesson.shape,
      track: trackRef.optional(),
      dryRun: z.boolean().optional(),
      afterLessonId: id.nullable().optional(),
      includeBlocks: z.boolean().optional(),
    }),
    async ({ topic, id, slug, track, afterLessonId, includeBlocks, dryRun, ...input }) => {
      const parent = await parentTopic({ topic, id, slug });
      if (!parent) return;
      const memberships = await data.tracksForTopic(parent.id);
      const selected = track
        ? (memberships.find((t) => t.id === track.toLowerCase()) ??
          memberships.find((t) => t.slug === track))
        : memberships.length === 1
          ? memberships[0]
          : undefined;
      if (track && !selected) return;
      const row = await data.createLesson({ ...input, topicId: parent.id, afterLessonId }, dryRun);
      if (!row) return;
      return {
        ...lessonCard(row, parent.slug, { includeBlocks, blockIds: true, warn: true }),
        ...(dryRun
          ? { dryRun: true }
          : { authoring: selected && (await authoringHint(data, selected.id)) }),
      };
    },
    undefined,
    lessonCardResult,
  );
  register(
    "move_lesson",
    `Move one Lesson. Identify it by lessonId or id. Omit topicId and topicSlug to reorder it inside its Topic. Pass one topicId or topicSlug to move it into another Topic of the same Owner. The Lesson id, Blocks and Translations stay. Lesson Progress and Quiz Attempts stay on that id. Pass afterLessonId to place it immediately after that Lesson in the destination Topic, or omit afterLessonId to move it to the start, matching move_lesson_block. Null is rejected. Moving a Lesson after itself inside its Topic leaves the order unchanged. A move does not change the Lesson revision, inside a Topic or across Topics, because the text and Blocks are unchanged and Translations stay current. Use expectedRevision to reject stale content edits and dryRun to preview. The revision cannot detect another move. The destination Topic's original language must match the Lesson's original language. A mismatch is rejected and nothing is written. If a Track Exercise links this Lesson and its Track lacks the destination Topic, the move writes nothing and lists the blocking Exercises. Relink them with update_track_exercise, then retry move_lesson. The Lesson then follows the destination Topic's readiness. A soft-lock open stays on the Topic it was recorded for and is not copied or cleared. language, when set, must be the Lesson's original language. Change structure only on the original. Returns a summary: id, title, topicSlug, position, url, blockCount, charCount, textChars and codeChars, plus updatedAt, language, revision and translation. charCount equals textChars. codeChars counts ${lessonCodeFields}. It does not include Block content. Pass includeBlocks true for the full Blocks. get_lesson reads one full Lesson.`,
    lessonLookup
      .safeExtend({
        expectedRevision,
        dryRun: z.boolean().optional(),
        afterLessonId: id.optional(),
        includeBlocks: z.boolean().optional(),
        language: TrackLanguage.optional(),
        topicId: id.optional(),
        topicSlug: TopicSlug.optional(),
      })
      .refine((ref) => !(ref.topicId && ref.topicSlug), "Supply at most one topicId or topicSlug"),
    async ({
      lessonId,
      id: lesson,
      expectedRevision,
      dryRun,
      afterLessonId,
      includeBlocks,
      language,
      topicId,
      topicSlug,
    }) => {
      const target = topicId
        ? await data.getTopic(topicId)
        : topicSlug
          ? await data.getTopicBySlug(topicSlug)
          : undefined;
      if ((topicId || topicSlug) && !target) return;
      const row = await data.moveLesson(lessonId ?? lesson!, afterLessonId, language, target?.id, {
        expectedRevision,
        dryRun,
      });
      if (!row) return;
      const presented = await data.presentLesson(row, language);
      const topic = target ?? (await data.getTopic(row.topicId));
      const card = topic
        ? lessonCard(presented, topic.slug, { includeBlocks })
        : lessonLink(presented);
      return { ...card, ...(dryRun && { dryRun: true }) };
    },
    undefined,
    lessonCardResult,
  );
  register(
    "delete_lesson",
    `Permanently delete one Lesson by lessonId or id. If any Track Exercise links it in unlockedBy or relatedLessons, nothing is deleted. Relink those Exercises with update_track_exercise or, only if intended, delete them first with delete_track_exercise. ${deleteProgressHelp} Read the Lesson revision with get_track_content. On success, removes that Lesson, its Translations, Lesson Progress, Quiz Attempts and Re-asks, older Lesson Exercise Attempts and Flags. Other Lessons in the Topic stay, and their positions become a contiguous sequence from 0. A Topic soft-lock open stays on the Topic. Mastery is not lowered. If the Lessons and Quizzes that remain already meet a higher level, Mastery can rise. Returns the deleted Lesson summary: id, title, topicSlug, position, blockCount, charCount, textChars, codeChars, updatedAt, language and revision. charCount equals textChars. codeChars counts ${lessonCodeFields}.`,
    lessonLookup.safeExtend(deleteOptions),
    async ({ lessonId, id: lesson, ...options }) => {
      const row = await data.deleteLesson(lessonId ?? lesson!, options);
      if (!row) return;
      const { topicSlug, ...lessonRow } = row;
      return lessonCard(lessonRow, topicSlug, {});
    },
  );
  register(
    "update_lesson",
    `Update by lessonId or id. Use expectedRevision to reject stale edits and dryRun to preview. ${lessonDiagnostics} Supplying blocks or terms replaces that list: retain existing ids. Use edit_lesson_blocks for a partial edit. Pass language for a Translation with original ids, structure and option order. To save both together, omit language or set it to the Original Language. Supply expectedRevision, original edits with explicit ids and a complete translation (language, title, blocks, summary and terms where present) for the proposed original. Code Block Translations can omit source, e.g. {id:"one",type:"code",language:"js",title:"Number"} or {id:"two",type:"code",entry:"main.js",files:[{path:"value.js"},{path:"main.js",notes:[{line:2,text:"Print"}]}]}. Preview with dryRun true. pair reports the proposed revision, sourceHash, Translation language, sourceRevision, status, translationHash and changedQuestions with zero-based questionIndex, beforeHash, afterHash and affectedAnswers. Apply with the same expectedRevision and translation.expectedHash set to pair.previousHash. A stale guard rejects both edits. ${lessonWriting}`,
    lessonLookup.safeExtend({
      ...lesson.partial().shape,
      blocks: LessonBlockUpdates.optional(),
      translation: z
        .strictObject({
          language: TranslationLanguage,
          title,
          summary,
          blocks: LessonBlockUpdates,
          terms: LessonTerms.optional(),
          expectedHash: z
            .string()
            .regex(/^[0-9a-f]{64}$/)
            .optional(),
        })
        .optional(),
      expectedRevision,
      dryRun: z.boolean().optional(),
      language: TrackLanguage.optional(),
    }),
    async ({ lessonId, id, language, expectedRevision, dryRun, translation, ...patch }) => {
      const row = await data.updateLesson(lessonId ?? id!, patch, language, {
        expectedRevision,
        dryRun,
        diagnostics: dryRun,
        translation,
      });
      if (row && dryRun) return publishLesson(row, { dryRun, blockIds: true });
      if (row) return writtenLesson(row);
    },
    undefined,
    lessonCardResult,
  );
  register(
    "get_lesson",
    "Read one full Lesson by lessonId or id. Returns the glossary (terms) and ordered Blocks, each with its stable id, including Board version IDs, Code Block prediction prompts, experiment instructions and interpretation, and authored Question Variants, before teaching or editing it. Other reads omit hidden tests, hidden Checks, onFail, hints, rubrics and solutions. Prefer update_lesson_block, insert_lesson_block, delete_lesson_block or move_lesson_block for a small fix. Pass language to read a Translation: original structure and code, translated text where it exists, and translation original, up_to_date, stale or missing. For the Owner, a Translation read also returns translationHash for translation.expectedHash on a paired update_lesson, including when missing. quizTranslationFallbacks identifies translated questions or variants that use original wording after a source mismatch, by blockId, questionIndex and optional variantIndex.",
    lessonLookup.safeExtend({ language: TrackLanguage.optional() }),
    async ({ lessonId, id, language }) => {
      const row = await data.getPresentedLesson(lessonId ?? id!, language);
      if (!row) return;
      return lessonLink(row, true);
    },
    { readOnlyHint: true },
    lessonResult,
  );
  register(
    "list_lessons",
    `Find a Topic's Lessons. Supply topic (slug or UUID), id (Topic UUID) or slug. Returns ordered summaries by default: id, title, topicSlug, position, blockCount, charCount, textChars, codeChars, updatedAt, readAt, language, revision and translation. charCount equals textChars, the learner-facing text length. codeChars counts ${lessonCodeFields}. Pass language to read translated titles, summaries and that text, with a translation status on each Lesson. Both counts use the Blocks in the requested language. Pass includeBlocks true for full Blocks. get_lesson reads one full Lesson.`,
    lessonParent.safeExtend({ includeBlocks: z.boolean().optional() }),
    async (ref) => {
      const parent = await parentTopic(ref);
      if (!parent) return;
      if (ref.language) assertRequestedLanguage(ref.language, [parent.language]);
      const rows = await data.listLessonRows(parent.id);
      const presented = await data.presentLessons(
        rows.map(({ lesson, readAt }) => ({ ...lesson, readAt })),
        ref.language,
      );
      return presented.map((row) =>
        lessonCard(row, parent.slug, { includeBlocks: ref.includeBlocks, read: true }),
      );
    },
    { readOnlyHint: true },
    z.object({ items: z.array(lessonCardResult) }),
  );
  registerTrackContent(register, data);
  registerLessonBlocks(register, data, writtenLesson, publishLesson);
}
