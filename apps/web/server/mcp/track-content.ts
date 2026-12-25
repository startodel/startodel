import {
  BlockId,
  ProbeProposal,
  LessonTerm,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_CODE_LENGTH,
  MAX_LESSON_TEXT_LENGTH,
  TopicSlug,
  TrackLanguage,
  TranslationLanguage,
  TranslationStatus,
  lessonSizeMetrics,
  lessonRubricContext,
  studyOrder,
  withoutExpectedOutput,
} from "@startodel/core";
import { z } from "zod";
import {
  id,
  lessonCardResult,
  limit,
  resolveTrack,
  trackLookup,
  type Register,
  type UserData,
} from "./register";
import { fieldGroups, projectLessonContent } from "./content-projection";
import { searchBlocks } from "./content-search";

const blockType = z.enum([
  "theory",
  "code",
  "comparison",
  "diagram",
  "board",
  "callout",
  "link",
  "video",
  "quiz",
]);
const reviewCursor = z.strictObject({
  offset: z.int().positive(),
  binding: z.string().regex(/^[0-9a-f]{64}$/),
});
export const reviewLearner = z.strictObject({
  audience: z.string().nullable(),
  lessons: z.array(
    z.strictObject({
      ref: z.string(),
      title: z.string(),
      blocks: z.array(
        z.strictObject({
          ref: z.string(),
          type: blockType,
          fields: z.record(z.string(), z.string()),
        }),
      ),
      terms: z.array(z.strictObject({ ref: z.string(), term: z.string(), definition: z.string() })),
    }),
  ),
});

const trackPage = trackLookup.safeExtend({
  language: TrackLanguage.optional(),
  blockTypes: z
    .array(blockType)
    .min(1)
    .max(9)
    .refine((types) => new Set(types).size === types.length, "Expected unique block types")
    .optional(),
  cursor: id.optional(),
  limit: limit.optional(),
});

const hash = z.string().optional();
const audit = z.enum(["unchecked", "green", "yellow", "red"]).optional();
const summaryFields = { summaryHash: hash, summaryAudit: audit };
const flowFields = { flowHash: hash, flowAudit: audit };
const auditedLesson = lessonCardResult.extend({
  rubricHash: hash,
  ...summaryFields,
  ...flowFields,
  terms: z.array(LessonTerm.extend({ hash, audit })).max(20).optional(),
});

// A normal page starts at a Topic. A dense Topic can continue at a match in a field.
function searchPosition(cursor?: string) {
  if (cursor === undefined || id.safeParse(cursor).success) return { topicId: cursor };
  const position = z
    .tuple([
      id,
      id,
      z.string().min(1).max(64),
      z.string().min(1).max(200),
      z.string().regex(/^\d{1,8}$/),
    ])
    .safeParse(cursor.split(":"));
  if (!position.success) throw new RangeError("Unknown cursor.");
  const [topicId, lessonId, blockId, patchPath, offset] = position.data;
  return { topicId, match: { lessonId, blockId, patchPath, offset: Number(offset) } };
}

function subjectStamp(
  finding?: { currentHash: string; checked: boolean; level: string | null } | null,
) {
  return finding
    ? { hash: finding.currentHash, audit: finding.checked ? finding.level! : "unchecked" }
    : undefined;
}

export function registerTrackContent(register: Register, data: UserData) {
  async function loadPage({
    trackId,
    track,
    cursor,
    limit: pageSize,
    topicSlugs,
    language,
  }: z.infer<typeof trackPage> & { topicSlugs?: string[] }) {
    const graph = track
      ? await resolveTrack(track, (key) => data.getTrackGraph(key))
      : await data.getTrackGraph(trackId!);
    if (!graph) return;
    if (
      language &&
      !graph.track.availableLanguages.includes(language) &&
      (graph.track.enrolled || !TranslationLanguage.safeParse(language).success)
    )
      throw new RangeError("Language is not an Available Language of this Track");
    if (topicSlugs) {
      const known = new Set(graph.topics.map((topic) => topic.slug));
      const missing = topicSlugs.filter((slug) => !known.has(slug));
      if (missing.length) throw new RangeError("Unknown Topic slugs: " + missing.join(", "));
    }
    const ordered = studyOrder(
      graph.topics,
      graph.edges.map((edge) => ({
        from: edge.fromTopicId,
        to: edge.toTopicId,
      })),
    );
    const selected = topicSlugs
      ? ordered.filter((topic) => topicSlugs.includes(topic.slug))
      : ordered;
    let start = 0;
    if (cursor) {
      start = selected.findIndex((topic) => topic.id === cursor);
      if (start < 0) throw new RangeError("Unknown cursor.");
    }
    const end =
      pageSize === undefined ? selected.length : Math.min(selected.length, start + pageSize);
    const page = selected.slice(start, end);
    const originals = await data.listLessonContent(page.map((topic) => topic.id));
    const rows = language
      ? await data.presentLessons(originals, language, graph.track.id)
      : originals;
    const byTopic = Map.groupBy(rows, (row) => row.topicId);
    return { graph, page, byTopic, nextCursor: selected[end]?.id };
  }
  register(
    "get_lesson_review_view",
    "Read an owned Lesson before or after a stable Block, in the requested or Primary Language. Give only learner to the reviewer. Includes all example tabs, pre-Run explanations, experiment instructions without interpretation and first Quiz prompts without choices. Check admin.partial, issues and language. Follow admin.nextCursor as cursor for older prerequisite pages only. Restart after changes. To bind specific earlier instruction instead, supply up to six earlierLessonIds in reading order without cursor. Use only a boundary page for probes. Keep its selector and admin.snapshot. Cite ref, field and UTF-16 offsets. See content-audit.",
    z.strictObject({
      trackId: id,
      lessonId: id,
      blockId: BlockId,
      side: z.enum(["before", "after"]),
      language: TrackLanguage.optional(),
      earlierLessonIds: ProbeProposal.shape.earlierLessonIds,
      cursor: reviewCursor.optional(),
    }),
    (args) => data.getLessonReviewView(args),
    { readOnlyHint: true },
    z.strictObject({
      admin: z.strictObject({
        version: z.literal(2),
        profile: z.literal("cold-narrow"),
        trackId: id,
        lessonId: id,
        blockId: BlockId,
        side: z.enum(["before", "after"]),
        primaryLanguage: TrackLanguage,
        audienceLanguage: TrackLanguage,
        trackRevision: z.int(),
        trackTranslation: TranslationStatus,
        trackTranslationSourceRevision: z.int().optional(),
        dependencies: z.string(),
        earlierLessonIds: ProbeProposal.shape.earlierLessonIds,
        earlierLessonCount: z.int().nonnegative(),
        omittedEarlierLessons: z.int().nonnegative(),
        oversizedLessonIds: z.array(id),
        historyOnly: z.boolean(),
        scan: z.string().optional(),
        nextCursor: reviewCursor.optional(),
        snapshot: z.string(),
        partial: z.boolean(),
        issues: z.array(z.string()),
        requestedLanguage: TrackLanguage,
        readingLanguage: TrackLanguage,
        available: z.boolean(),
        visible: z.boolean(),
        lessons: z.array(
          z.strictObject({
            ref: z.string(),
            lessonId: id,
            topicId: id,
            position: z.int(),
            revision: z.int(),
            originalLanguage: TrackLanguage,
            translation: TranslationStatus,
            translationSourceRevision: z.int().optional(),
            fallbacks: z.array(z.string()),
            unsupportedDiagrams: z.array(z.string()),
            blockIds: z.record(z.string(), BlockId),
            termIds: z.record(z.string(), BlockId),
          }),
        ),
      }),
      learner: reviewLearner,
    }),
  );
  register(
    "get_track_content",
    "Read every Lesson on one Track in a single call. Pass exactly one of track (slug or UUID) or trackId (UUID). Returns the Track id, revision, slug, title, description and audience, then Topics in teaching order. Each Topic has id, revision, slug, title, an optional one-sentence summary of its problem or core mental model, objectives (3–6 verifiable outcomes distinct from the summary), position and Lessons. Each Lesson has id, revision, updatedAt, title, position, summary when one is set, Terms, Blocks, and whole-Lesson textChars, codeChars, blockCount and codeBlockCount. Pass language for translated text, including an unpublished draft if you own the Track. Omit language for the original content with owner-only audit fields. The Track has textHash and textAudit for its title, description and audience. A Topic with a summary or objectives has summaryHash and summaryAudit for its title, summary and ordered objectives. A Lesson with a summary has summaryHash and summaryAudit for the summary alone. Each Topic has flowHash and flowAudit for its ordered Lessons and objectives. A page covering all Topics also includes the Track’s flowHash and flowAudit for its text, Topic order and prerequisites. Use get_track_audit for the Track flow when paging and get_track_graph for the edges. A Lesson with Blocks has flowHash and flowAudit for its title and ordered Blocks. Each Term and Block has its own hash and audit. For record_lesson_rubrics inspect the full original Lesson and copy its revision and audience-specific rubricHash. Audit states are unchecked, green, yellow or red. Omit all these read-only fields when sending edits. Every page includes the per-Lesson size advisory thresholds under the same keys in limits. The counts always cover all stored Blocks. Use exclude to drop solutions (Expected Output, experiment interpretation and Quiz answers and feedback), code (Code source, Quiz question snippets, code Comparison sides and Diagram source), or links (Link and Video URLs and Board version IDs). Set format to markdown for Markdown at each level: the Track description and audience, each Topic summary and objectives list, and each Lesson with Block anchors, Quiz lists and fenced code. For a Quiz such as “What will this print?”, JSON includes questions[i].code with language and source. Markdown fences the snippet between prompt and options. Both formats include explicit Code Block modes, prediction prompts and experiment text. JSON with full Blocks is the default. This is the same private read as list_lessons with includeBlocks: Quiz answers are included. Only the Owner receives expectedOutput in original JSON. Markdown, Enrollments and solution exclusions omit private v2 fields. An active Enrollment gives read access to the author’s current Lessons. Use it to proofread or audit a Track instead of calling list_lessons once per Topic. Pass topicSlugs to keep only those member Topics, still in teaching order. An unknown slug is rejected. Pass blockTypes to keep only those Block types, for example quiz. Lessons and Topics with no remaining Blocks are omitted. Pass limit from 1 to 100 to page by Topic. limit counts Topics before the Block filter, so a page can be empty when none of those Topics have a matching Block. When more Topics remain, the response includes nextCursor, a Topic id. Pass it as cursor to continue. Omit limit to return every selected Topic.",
    trackPage.safeExtend({
      exclude: z.array(z.enum(fieldGroups)).max(fieldGroups.length).optional(),
      format: z.enum(["json", "markdown"]).optional(),
      topicSlugs: z
        .array(TopicSlug)
        .min(1)
        .max(100)
        .refine((slugs) => new Set(slugs).size === slugs.length, "Expected unique slugs")
        .optional(),
    }),
    async (args) => {
      const loaded = await loadPage(args);
      if (!loaded) return;
      const { graph, page, byTopic, nextCursor } = loaded;
      const track = args.language
        ? await data.presentTrack(graph.track, args.language)
        : graph.track;
      const topicRows = args.language
        ? await data.presentTopics(page, args.language, track.id)
        : page;
      // Hashes attest to original text, not the presented Translation.
      const auditOriginal = !track.enrolled && !args.language;
      const lessonRows = [...byTopic.values()].flat();
      const subjects = !auditOriginal
        ? undefined
        : await data.subjectVerdicts(
            track.id,
            page.map((t) => t.id),
            lessonRows.map((l) => l.id),
          );
      const audits = !auditOriginal ? [] : await data.lessonBlockAudits(lessonRows);
      // Only a complete page can supply the Track hash. Use membership order before studyOrder.
      const complete = page.length === graph.topics.length;
      const flows = subjects?.flows(complete ? graph.topics : page, lessonRows);
      const external = auditOriginal ? await data.externalPrerequisites(track.id) : undefined;
      const trackFlow =
        complete && flows && external
          ? subjectStamp(await flows.track(track, graph.edges, external))
          : undefined;
      const byLesson = new Map(
        audits.map((lesson) => [
          lesson.id,
          new Map(lesson.blocks.map((b) => [b.blockId, { hash: b.hash, audit: b.level }])),
        ]),
      );
      const rubricContext = auditOriginal
        ? lessonRubricContext(
            graph.track,
            graph.topics,
            graph.edges,
            complete ? lessonRows : await data.lessonRubricVersions(track.id),
            external,
          )
        : undefined;
      const types = args.blockTypes;
      const topics = topicRows.flatMap((topic) => {
        const lessons = (byTopic.get(topic.id) ?? []).flatMap((row) => {
          const blocks = types
            ? row.blocks.filter((block) => types.includes(block.type))
            : row.blocks;
          if (types && blocks.length === 0) return [];
          const lessonSummary = subjectStamp(subjects?.lesson(row));
          const flow = subjectStamp(subjects?.flow(row));
          const terms = subjects
            ? row.terms.map((term) => ({ ...term, ...subjectStamp(subjects.term(row.id, term)) }))
            : row.terms;
          const metrics = lessonSizeMetrics(row.blocks);
          return [
            {
              id: row.id,
              title: row.title,
              position: row.position,
              revision: row.revision,
              rubricHash: rubricContext?.hash(row),
              updatedAt: row.updatedAt,
              ...(row.summary ? { summary: row.summary } : {}),
              textChars: metrics.textChars,
              codeChars: metrics.codeChars,
              blockCount: metrics.blocks,
              codeBlockCount: metrics.codeBlocks,
              summaryHash: lessonSummary?.hash,
              summaryAudit: lessonSummary?.audit,
              flowHash: flow?.hash,
              flowAudit: flow?.audit,
              ...projectLessonContent(
                { ...row, terms },
                track.enrolled || (args.language !== undefined && args.language !== row.language)
                  ? blocks.map(withoutExpectedOutput)
                  : blocks,
                args,
                byLesson.get(row.id),
                lessonSummary,
                flow,
              ),
            },
          ];
        });
        if (types && lessons.length === 0) return [];
        const topicSummary = subjectStamp(subjects?.topic(topic));
        const topicFlow = subjectStamp(flows?.topics.get(topic.id));
        return [
          {
            id: topic.id,
            slug: topic.slug,
            title: topic.title,
            revision: topic.revision,
            position: topic.position,
            ...(topic.summary && { summary: topic.summary }),
            objectives: topic.objectives,
            ...(args.format === "markdown" && {
              markdown: [
                `## ${topic.title}`,
                topic.summary,
                topic.objectives.map((item) => `- ${item}`).join("\n"),
              ]
                .filter(Boolean)
                .join("\n\n"),
            }),
            summaryHash: topicSummary?.hash,
            summaryAudit: topicSummary?.audit,
            flowHash: topicFlow?.hash,
            flowAudit: topicFlow?.audit,
            lessons,
          },
        ];
      });
      const trackText = subjectStamp(subjects?.track(track));
      return {
        id: track.id,
        slug: track.slug,
        title: track.title,
        revision: track.revision,
        description: track.description,
        audience: track.audience,
        ...(args.format === "markdown" && {
          markdown: [`# ${track.title}`, track.description, track.audience]
            .filter(Boolean)
            .join("\n\n"),
        }),
        textHash: trackText?.hash,
        textAudit: trackText?.audit,
        flowHash: trackFlow?.hash,
        flowAudit: trackFlow?.audit,
        limits: {
          textChars: MAX_LESSON_TEXT_LENGTH,
          codeChars: MAX_LESSON_CODE_LENGTH,
          blockCount: MAX_LESSON_BLOCKS,
          codeBlockCount: MAX_LESSON_CODE_BLOCKS,
        },
        topics,
        ...(nextCursor ? { nextCursor } : {}),
      };
    },
    { readOnlyHint: true },
    z.looseObject({
      revision: z.int(),
      audience: z.string().nullable(),
      markdown: z.string().optional(),
      textHash: hash,
      textAudit: audit,
      ...flowFields,
      topics: z.array(
        z.looseObject({
          revision: z.int(),
          objectives: z.array(z.string()),
          markdown: z.string().optional(),
          ...summaryFields,
          ...flowFields,
          lessons: z.array(auditedLesson),
        }),
      ),
    }),
  );
  register(
    "search_track_content",
    "Find occurrences in the Blocks of a Track you own or study, including Quiz answers. Pass track or trackId and query. Matching is literal and case-insensitive by default. Set caseSensitive for exact case or regex for a Unicode regular expression (up to 256 characters, 100 ms per page). Empty matches are skipped. Use fields (text, code) or blockTypes to narrow the search. Field groups follow the Lesson character counters. For a Quiz such as “What will this print?”, fields [code] searches questions[i].code.source and fields [text] searches the prompt, option text, feedback and explanation. Pass language to search an Available Language with original text as fallback. Owners can also search their draft Translations. Each match includes lessonId, topicSlug, blockId, blockType, patchPath, snippet and a zero-based UTF-16 offset in the field. Page by Topic with limit and cursor exactly as in get_track_content. Pages with over 10000 matches also return nextCursor to continue within a Topic. Read-only.",
    trackPage
      .safeExtend({
        cursor: z.string().min(1).max(512).optional(),
        query: z.string().min(1).max(50_000),
        regex: z.boolean().optional(),
        caseSensitive: z.boolean().optional(),
        fields: z
          .array(z.enum(["text", "code"]))
          .min(1)
          .max(2)
          .optional(),
      })
      .refine(
        (args) => !args.regex || args.query.length <= 256,
        "Regex query exceeds 256 characters",
      ),
    async (args) => {
      const start = searchPosition(args.cursor);
      const loaded = await loadPage({ ...args, cursor: start.topicId });
      if (!loaded) return;
      const { page, byTopic, nextCursor } = loaded;
      const result = searchBlocks(
        page.flatMap((topic) =>
          (byTopic.get(topic.id) ?? []).map((lesson) => ({
            topicId: topic.id,
            topicSlug: topic.slug,
            lessonId: lesson.id,
            blocks: lesson.blocks,
          })),
        ),
        args,
        start.match,
      );
      return { matches: result.matches, nextCursor: result.nextCursor ?? nextCursor };
    },
    { readOnlyHint: true },
  );
}
