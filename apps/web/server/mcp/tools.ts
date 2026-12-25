import { requestTrackReset } from "../lib/track-reset";
import { publicLinkFromTargets } from "../lib/public-link";
import { ownerPublicTrackLink } from "../lib/reading";
import { McpServer, type Implementation } from "@modelcontextprotocol/server";
import {
  TrackPublishError,
  InviteAuditError,
  AuditRubric,
  LessonRubricBatch,
  LessonRubricResult,
  LessonRubricSummary,
  BlockAudit,
  SubjectAudit,
  TrackVisibility,
  InviteCodeBatch,
  PublicSlugConflict,
  ProfilePatch,
  TrackLanguage,
  TrackLookup,
  TrackSlug,
  TrackSources,
  TrackAudience,
  TranslationLanguage,
} from "@startodel/core";
import { boardDetailsWritable } from "@startodel/db";
import { z } from "zod";
import { privateTrackPath } from "../../shared/locale";
import { serverIcons } from "../../shared/server-icons";
import {
  authoringHint,
  catalogKey,
  empty,
  expectedRevision,
  id,
  registerTools,
  trackRef,
  summary,
  title,
  type ToolCatalog,
  type UserData,
} from "./register";
import { registerBoardTools } from "./boards";
import { registerCatalog } from "./catalog";
import { registerPlatformTools, type PlatformStats } from "./platform";
import { registerTeachingPlan } from "./teaching-plan";
import { registerProbeValidity } from "./probe-validity";
import { registerProbeEvidence } from "./probe-evidence";
import { registerPractice } from "./practice";
import { deriveContractVersion, readGuide } from "./guide";
import { toolProfile, type Capability } from "./capabilities";
import { getGuide, guideFor } from "./capability-guide";

// Cache only the version. Every Owner gets fresh handlers bound to their own data.
const contractVersions = new Map<string, string>();

export function createToolServer(
  data: UserData,
  origin: string,
  platform: PlatformStats | undefined,
  connectionId?: string,
  capabilities?: readonly Capability[],
) {
  const profile = toolProfile(capabilities, !!platform);
  const { sections, instructions } = guideFor(profile);
  // initialize reads this object when the request is handled. The version is filled in
  // after registration, because the hash covers every Tool on this catalog.
  const serverInfo: Implementation = {
    name: "Startodel",
    version: "1.0.0",
    icons: serverIcons(origin),
  };
  const server = new McpServer(serverInfo, { instructions });
  // The Board rollout changes the advertised apply_board_ops description.
  const writableDetails = profile.allows("apply_board_ops") && boardDetailsWritable();
  const key = profile.key + ":" + writableDetails;
  const cachedVersion = contractVersions.get(key);
  const catalog: ToolCatalog = {};
  const register = registerTools(server, profile, cachedVersion ? undefined : catalog);
  register(
    "get_profile",
    "Read the Profile before planning a Track. Includes the GitHub login, preferred UI language (ru, en or null) and any stored questionnaire answers. Confirm the Owner’s goal, prior knowledge of the subject and learning language. Choose the starting Topic, pace and examples accordingly. Stack and developer experience are optional software context, not subject proficiency. For a Track written for others, use its audience field.",
    empty,
    () => data.getProfileWithLogin(),
    { readOnlyHint: true },
  );
  register(
    "update_profile",
    "Save confirmed Profile fields. Set preferredLanguage to ru or en, or null to clear it. Supplied lists replace their contents. Stored questionnaire answers stay readable and are not required. Returns the updated Profile.",
    ProfilePatch.omit({ onboardedAt: true }).extend({ markOnboarded: z.boolean().optional() }),
    async ({ markOnboarded: _retired, ...patch }) => data.updateProfile(patch),
  );
  type Track = Awaited<ReturnType<UserData["createTrack"]>> & {
    translation?: string;
  };
  async function trackLinks(track: Track, requested?: string) {
    return linkedTrack(track, await ownerPublicTrackLink(track, requested));
  }
  function linkedTrack(track: Track, link?: { to: string }) {
    return {
      ...track,
      translation: track.translation ?? "original",
      url: new URL(privateTrackPath(track.slug), origin).href,
      ...(link && { publicUrl: new URL(link.to, origin).href }),
    };
  }
  register(
    "list_tracks",
    "List your Tracks, including IDs, content language and sources, to choose what to study.",
    empty,
    async () => {
      const tracks = await data.listTracks();
      return Promise.all(tracks.map((track) => trackLinks(track)));
    },
    { readOnlyHint: true },
  );
  register(
    "get_track",
    "Read one of your Tracks by exactly one UUID id or Track slug. Returns its content language, canonical url and a publicUrl for the visible public version. Pass language to read a Translation in ru or en. The result includes translation: original, up_to_date, stale or missing, and falls back to the original text.",
    TrackLookup.safeExtend({ language: TrackLanguage.optional() }),
    async (ref) => {
      const track = await data.getTrack(catalogKey(ref));
      if (!track) return;
      const viewed = await data.presentTrack(track, ref.language);
      return trackLinks(viewed, ref.language);
    },
    { readOnlyHint: true },
  );
  register(
    "request_track_reset",
    "Preview a fresh start for the signed-in learner's own progress on one owned or actively enrolled Track. Pass trackId from list_tracks. Returns learner, track, counts and conflicts. Shared Topics or slugs (including left Tracks), independent or earlier progress and ambiguous Exercise or Grill history block reset. Only ready includes a ten-minute confirmationUrl. Show the learner the affected counts and link. Only the learner may open it and approve in Startodel. Never follow or submit it for them. Empty or blocked previews have no link. No learning state changes.",
    z.strictObject({ trackId: id }),
    ({ trackId }) => requestTrackReset(data, trackId, origin),
    { readOnlyHint: true },
  );
  register(
    "get_track_analytics",
    'Read Author Analytics for your original Track by id or slug. Read exerciseCompletion (share of all current Exercises attempted) per Topic. Inspect Re-ask counts, recovered counts and recovery rates alongside first-attempt accuracy, don’t-know and confident-wrong rates per question and across the Track. Pass breakdown: "lesson" to add lessons in study order with read counts, Quiz results, latest Exercise assessments and open Flags. Pass enrollmentId without breakdown for one learner’s answers, reported Confidence and Exercise Attempts with feedback, reported method, evidence, assessment time, serverVerified and version status.',
    TrackLookup.safeExtend({
      enrollmentId: id.optional(),
      breakdown: z.literal("lesson").optional(),
    }).refine(({ enrollmentId, breakdown }) => !(enrollmentId && breakdown), {
      message: "Use breakdown only on the Track overview, without enrollmentId.",
    }),
    async ({ enrollmentId, breakdown, ...ref }) =>
      enrollmentId
        ? data.getLearnerAnalytics(catalogKey(ref), enrollmentId)
        : data.getTrackAnalytics(catalogKey(ref), breakdown),
    { readOnlyHint: true },
    z.looseObject({
      topics: z.array(
        z.looseObject({
          id,
          exerciseCompletion: z.number().nullish(),
        }),
      ),
      learners: z.array(z.looseObject({ id })).optional(),
      learner: z.looseObject({ id }).optional(),
    }),
  );
  const audienceHelp =
    "Write audience as one plain-text line naming who learns, what they already know and what is new.";
  const track = z.strictObject({
    title,
    slug: TrackSlug.optional(),
    language: TrackLanguage.optional(),
    description: summary,
    audience: TrackAudience.describe(audienceHelp),
    sources: TrackSources.optional(),
  });
  const sourceHelp =
    "Sources are optional. Put up to 20 HTTP(S) links to readings, primary sources, editions or documentation in sources.docs. Give the relevant date, edition or version in the Link Block. Use sources.repo only for a relevant GitHub repository.";
  const trackDescription = `Open the description with one or two outcome sentences (up to 200 characters total). After a blank line add a plain Markdown list of two to six outcomes. ${audienceHelp} Ask the author if unclear.`;
  register(
    "create_track",
    `Create a Track for a learning goal. Set language explicitly when you know the content language (lowercase tag such as pt-br). That language is the Primary Language. Available Languages start as that language alone. Suggest the other Translation Language and set availableLanguages with update_track only after you and the learner agree. The app never translates. ${trackDescription} ${sourceHelp} Returns the Track with an authoring hint. A new Track has zero Topics: save and attach its roadmap next.`,
    track,
    async (input) => {
      const track = await data.createTrack(input);
      return { ...(await trackLinks(track)), authoring: await authoringHint(data, track.id) };
    },
  );
  register(
    "update_track",
    `Revise a Track by id or slug. Use expectedRevision to reject stale edits and dryRun to preview. Both check the original revision, including for Translations. Omit audience to keep it or pass null or an empty string to clear it. With id, slug renames the Track. Set language when correcting the Primary Language. ${trackDescription} ${sourceHelp} Supplied sources replace previous sources. availableLanguages always includes the Primary Language; other entries are ru or en. Suggest the other Translation Language and set availableLanguages only after you and the learner agree. The app never translates. translation writes the Track title, description and audience in another language. Pass null for all three fields to remove that Track Translation. Changing the Primary Language to a language that still has a Track Translation is rejected. After you edit original text, call get_translation_status, refresh each Stale Translation, then call check_track. Fix every missing Translation and Stale Translation warning or justify it. Returns the updated Track.`,
    track
      .partial()
      .extend({
        id: id.optional(),
        expectedRevision,
        dryRun: z.boolean().optional(),
        availableLanguages: z.array(TrackLanguage).min(1).max(8).optional(),
        translation: z
          .strictObject({
            language: TranslationLanguage,
            title: title.nullable().optional(),
            description: summary,
            audience: TrackAudience.describe(audienceHelp),
          })
          .optional(),
      })
      .refine((ref) => !!(ref.id || ref.slug), "Supply a Track id or slug"),
    async ({ id, slug, dryRun, expectedRevision, ...patch }) => {
      const updated = await data.updateTrackDetails(
        catalogKey({ id, slug }),
        { ...patch, slug: id ? slug : undefined },
        { dryRun, expectedRevision },
      );
      if (!updated) return;
      const link = publicLinkFromTargets(
        updated.targets,
        patch.translation?.language ?? updated.track.language,
      );
      return { ...linkedTrack(updated.track, link), ...(dryRun && { dryRun: true }) };
    },
  );
  register(
    "delete_track",
    "Delete your Track by exactly one id or slug. Removes memberships, Track Translations, Enrollments (including left or revoked), Track Exercises with their Translations, Lesson links, migration sources, Attempts and outcomes, learner Flags, invite codes and audits. Detaches GrillSessions and older Lesson Exercise Attempts. All Topics stay in your Topic Catalog with their Lessons, Lesson Progress, Quiz Attempts and prerequisite edges. With no Enrollments, Track Exercise Attempts or Flags, deletion is immediate, even with reveal-only outcomes. Otherwise nothing changes: share the distinct learner and row counts with the author, including the Owner's own data. Only after explicit confirmation, repeat with confirmDeleteTrack: true (default false) and the current expectedRevision from get_track or get_track_content. A stale revision always fails.",
    TrackLookup.safeExtend({ expectedRevision, confirmDeleteTrack: z.boolean().optional() }),
    ({ expectedRevision, confirmDeleteTrack, ...ref }) =>
      data.deleteTrack(catalogKey(ref), { expectedRevision, confirmDeleteTrack }),
  );
  register(
    "set_track_visibility",
    "Change visibility only at the user’s explicit request. Both invite and public require current Terms Acceptance in the Startodel app. Moving to invite also needs a Lesson and green audits on every current Lesson Block and Track Exercise. Moving to invite or public runs the static checks and does not verify Expected Output. It is blocked while any issue has severity error. Warnings do not block. Call check_track and fix every error before publishing.",
    z.strictObject({ trackId: id, visibility: TrackVisibility }),
    async ({ trackId, visibility }) => {
      try {
        return await data.setTrackVisibility(trackId, visibility);
      } catch (error) {
        if (
          error instanceof InviteAuditError ||
          error instanceof TrackPublishError ||
          error instanceof PublicSlugConflict
        )
          throw error;
        if (error instanceof RangeError) {
          const track = await data.getTrack(trackId);
          if (!track) return;
          throw new RangeError(
            `${error.message} Ask them to open ${new URL(privateTrackPath(track.slug), origin).href} and accept the terms for the requested visibility.`,
          );
        }
        throw error;
      }
    },
  );
  register(
    "issue_invite_codes",
    "Issue a labeled batch for your Track. Deliver the codes when issued. Plaintext is returned only once.",
    InviteCodeBatch.extend({ trackId: id }),
    ({ trackId, ...batch }) => data.issueInviteCodes(trackId, batch),
  );
  register(
    "list_invite_codes",
    "List your Track’s code tails, batch labels, status and redeemers.",
    z.strictObject({ trackId: id }),
    ({ trackId }) => data.listInviteCodes(trackId),
    { readOnlyHint: true },
  );
  register(
    "revoke_invite_code",
    "Revoke a code on your Track. Revoking a redeemed code ends that learner’s access. Study history is preserved. Revoking an unused code only makes the code unredeemable.",
    z.strictObject({ trackId: id, codeId: id }),
    ({ trackId, codeId }) => data.revokeInviteCode(trackId, codeId),
  );
  const auditTrack = z.strictObject({ trackId: id });
  register(
    "start_audit_run",
    "Start a Content Audit of your Track before recording Block Audits, Subject Audits and Lesson rubrics. This pins the original Track version for a whole-Track grade. Follow read_guide with name content-audit. First follow teaching-review in audience order. Use get_lesson_review_view and challenged probe packets for cold reads. An export with solutions excluded can leak answers. Review all handoffs and unresolved evidence before grading.",
    auditTrack,
    ({ trackId }) => data.startAuditRun(trackId, connectionId),
  );
  register(
    "record_block_audits",
    "Record one result per Lesson Block or Track Exercise per Audit Run. For a Lesson Block, pass lessonId, blockId and hash from get_track_content. For a Track Exercise, pass exerciseId and its auditHash from list_track_exercises or get_track_exercise as hash. You can mix targets in one batch. For yellow or red, give the most important category and a comment. Use clarity for a correct Block whose explanation, pacing or prerequisites are unclear for the Track audience. A stale hash rejects the entire batch.",
    z.strictObject({ runId: id, audits: z.array(BlockAudit).min(1) }),
    ({ runId, audits }) => data.recordBlockAudits(runId, audits),
  );
  const topicAuditHelp =
    "For topic_summary, check for one short plain-text sentence naming the problem or core mental model and 3–6 distinct, verifiable plain-text objectives that do not repeat it.";
  register(
    "record_subject_audits",
    `Record one Subject Audit per subject per open Audit Run on your Track. Pass the kind, its target IDs and hash from get_track_content. Use the Track’s textHash, the Topic or Lesson’s summaryHash, or the Term’s hash. For lesson_flow, topic_flow or track_flow use the matching lessonId, topicId or trackId and its flowHash. When paging, use subjects.trackFlow.currentHash from get_track_audit and verify it stayed current throughout the inspection. A stale hash rejects the whole batch. Yellow and red require a category and correction in comment. Use clarity for a correct but unclear subject. For lesson_flow inspect how the ordered Blocks build on each other. For topic_flow cite the earliest broken handoff or how the Lessons build the required capability. For track_flow trace it across Topic boundaries without optional Exercises. Record the five Lesson scores and their evidence separately with record_lesson_rubrics. ${topicAuditHelp} Subject Audits are advisory for invite visibility.`,
    z.strictObject({ runId: id, audits: z.array(SubjectAudit).min(1).describe(topicAuditHelp) }),
    ({ runId, audits }) => data.recordSubjectAudits(runId, audits),
  );
  register(
    "record_lesson_rubrics",
    "Record editorial assessments for 1–25 original Lessons on your Track, once per Lesson per open Audit Run. Read get_track_content without filters or language. Copy each Lesson’s id as lessonId, revision as revision and rubricHash as hash. In rubric score accuracy, clarity, practice, pacing and style from 1 to 5. Practice concerns the Lesson’s own example, Quiz or experiment, independent of Track Exercises. Even for a 5, cite evidence.blockId, name the transferable distinction in evidence.distinction and give evidence.changedCase with the expected result and reasoning. Use up to 500 characters per evidence text or correction. For every axis including 4 and 5 give findings[axis] with blockId and a distinct comment justifying that score (240 characters max). Below 4 name the gap and supply correction. Citations may repeat. To cite a transition add its adjacent nextBlockId. Use learnerFlags in get_track_audit as additional context. Any invalid or stale entry rejects the batch.",
    z.strictObject({ runId: id, rubrics: LessonRubricBatch }),
    ({ runId, rubrics }) => data.recordLessonRubrics(runId, rubrics),
    { readOnlyHint: false },
    z.strictObject({ recorded: z.int().positive() }),
  );
  registerTeachingPlan(register, data);
  registerProbeValidity(register, data);
  registerProbeEvidence(register, data);
  register(
    "finish_audit_run",
    "Close an Audit Run after recording its results. Optionally grade the whole Track with rubric. Use record_lesson_rubrics for individual Lessons before closing. read_guide with name flagship-standard defines all five scores.",
    z.strictObject({ runId: id, rubric: AuditRubric.optional() }),
    ({ runId, rubric }) => data.finishAuditRun(runId, rubric),
  );
  register(
    "get_track_audit",
    "Read your Track’s invite readiness, current Block Hashes, audit levels, comments and affected answer counts by Lesson. The exercises array lists Track Exercises by position, with Exercise ID, title, opaque server-keyed digest of the stored body and latest findings. Each Lesson’s learnerFlags counts open unclear and too-hard Flags on this Track across the whole Lesson and its Blocks, including zero counts. Use list_flags to read them as clarity evidence. Subject results appear in subjects.track (text), subjects.topics (summaries), subjects.trackFlow, subjects.topicFlows and subjects.lessons (summary, flow and terms). Topic flow findings belong to this Track. Each has currentHash, the latest inspected hash, checked, level, category and comment. subjects.counts totals current green, yellow, red and unchecked subjects. Each lessons[].rubric has status current, missing or stale and currentHash. rubricScope is original for all grades. See each Lesson’s originalLanguage. Translated prose is ungraded. An earlier Lesson revision in the same Topic or a prerequisite Topic invalidates dependent grades. Only current results include five editorial scores, weakAxes below 4, evidence and cited findings for all five axes. lessonRubrics summarizes counts and current scores by axis, with up to five weakest Lessons below 4. latestRubric is the newest finished whole-Track grade, or null. It is stale if the run lacks a matching content snapshot or any current audit is not green.",
    auditTrack,
    ({ trackId }) => data.getTrackAudit(trackId),
    { readOnlyHint: true },
    z.looseObject({
      rubricScope: z.literal("original"),
      lessons: z.array(
        z.looseObject({
          id,
          topicId: id,
          originalLanguage: z.string(),
          revision: z.int().positive(),
          rubric: LessonRubricResult,
        }),
      ),
      lessonRubrics: LessonRubricSummary,
    }),
  );
  register(
    "list_audit_runs",
    "Read the history of Content Audits on your Track, newest first, with lessonRubricCount, subjectAuditCount and the whole-Track rubric (null if not graded) for each run.",
    auditTrack,
    ({ trackId }) => data.listAuditRuns(trackId),
    { readOnlyHint: true },
  );
  registerBoardTools(register, data, origin, writableDetails);
  if (platform) registerPlatformTools(register, platform);
  registerCatalog(register, data, origin);
  registerPractice(register, data, origin);
  register(
    "get_guide",
    profile.full
      ? 'Call first and after a learning step. If contractVersion changed, list Tools again. In mode "learn" (default), pass track (UUID or slug) for study, Review and GrillSession next steps within that Track or omit it for the overall guide. In learn mode, this call creates any missing level-1 ReviewItems (due now) for owned Topics at Mastery 1 whose Lessons are all read and that have a Quiz. A study step with unread material includes topicId and lessonId. learnerContext describes the token Owner. Only for programming, it can include stack, experience, yearsOfExperience and a software levelHint. Confirm prior knowledge of the specific subject. In mode "author", pass track for empty Topics, open Flags, unchecked or stale Subject Audits and current yellow or red findings. If the guide cannot verify all candidate hashes within its reading limit, it points to get_track_audit without giving partial counts. Use get_track_audit to review Topic and Track flow before check_track. Before drafting or editing, read teaching-plan via read_guide and use check_teaching_plan. Before grading, follow teaching-review and resume list_track_probes and get_probe_evidence even with green audits. The editorial readiness step points to get_track_scorecard for teaching.core and all editorial.issues and get_track_audit for current grades. The guide itself does not verify rubric freshness. For a full rebuild use read_guide with name rebuild-track even when all Topics have Lessons. Omit track to choose a Track you own. Enrollments get read-only guidance. For an owned Track, authoring includes totalTopics, emptyTopics and the first five empty Topics in Track order under nextTopics. Use the Track audience field for other learners and ask the author if unclear.'
      : instructions,
    z.strictObject({
      ...(profile.allows("get_track") ? { track: trackRef.optional() } : {}),
      mode: z.enum(profile.modes).optional(),
    }),
    ({ track, mode }) =>
      getGuide(
        data,
        profile,
        sections,
        contractVersion,
        typeof track === "string" ? track : undefined,
        mode,
      ),
    { readOnlyHint: true },
  );
  register(
    "read_guide",
    "List guide chapters and worked references. Pass a short name, section id or full guide URI to read its Markdown.",
    z.strictObject({ name: z.string().optional() }),
    async ({ name }) => readGuide(sections, name),
    { readOnlyHint: true },
  );
  const contractVersion = cachedVersion ?? deriveContractVersion(catalog, sections);
  if (!cachedVersion) contractVersions.set(key, contractVersion);
  serverInfo.version = `1.0.0+${contractVersion}`;
  for (const section of sections) {
    server.registerResource(
      section.id,
      section.uri,
      { title: section.title, mimeType: "text/markdown" },
      async (uri) => ({
        contents: [{ uri: uri.href, mimeType: "text/markdown", text: section.body }],
      }),
    );
  }
  return server;
}
