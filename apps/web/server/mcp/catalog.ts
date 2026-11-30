import {
  LESSON_QUIZ_QUESTION_COUNT,
  LESSON_TARGET_MINUTES,
  LessonBlockInputs,
  MAX_LESSON_BLOCKS,
  MAX_LESSON_CODE_BLOCKS,
  MAX_LESSON_TEXT_LENGTH,
  TOPIC_LESSON_COUNT,
  TopicLookup,
  TopicSlug,
  lessonSizeWarnings,
} from "@startodel/core";
import { z } from "zod";
import { lessonWarnings } from "./lesson-warnings";
import { registerLessonBlocks } from "./lesson-blocks";
import { privateTrackPath } from "../../shared/locale";
import {
  catalogKey,
  entityUrl,
  id,
  lessonLookup,
  resolveTopic,
  resolveTrack,
  trackRef,
  summary,
  title,
  topicRef,
  type Register,
  type UserData,
} from "./register";

export function registerCatalog(register: Register, data: UserData, origin: string) {
  const topicInput = z.strictObject({ slug: TopicSlug, title, summary });
  const edge = z
    .strictObject({ from: TopicSlug, to: TopicSlug })
    .refine((e) => e.from !== e.to, "Expected distinct endpoints");
  register(
    "upsert_topics",
    "Create or revise up to 100 Topics, once per slug. Returns an object mapping each slug to its Topic ID. Omit summary to keep it, or supply null or an empty string to clear it.",
    z.strictObject({
      topics: z
        .array(topicInput)
        .min(1)
        .max(100)
        .refine(
          (rows) => new Set(rows.map((t) => t.slug)).size === rows.length,
          "Expected unique slugs",
        ),
    }),
    async ({ topics }) =>
      Object.fromEntries((await data.upsertTopics(topics)).map((t) => [t.slug, t.id])),
  );
  register(
    "list_topics",
    "Search your Topic Catalog by optional literal slug prefix. Returns Topics with lessonCount and Mastery levels (0 if unassessed).",
    z.strictObject({
      prefix: z
        .string()
        .max(120)
        .regex(/^[a-z0-9/-]*$/)
        .optional(),
    }),
    async ({ prefix }) =>
      (await data.listTopicsWithMastery(prefix)).map((topic) => ({
        ...topic,
        url: entityUrl(origin, "topics", topic.id),
      })),
  );
  register(
    "get_topic",
    "Inspect a Topic by exactly one slug or ID. Returns its Mastery, Lesson summaries, prerequisites and dependents.",
    TopicLookup,
    async (ref) => {
      const details = await data.getTopicDetails(catalogKey(ref));
      if (details)
        return {
          ...details,
          lessons: details.lessons.map(lessonLink),
          topic: { ...details.topic, url: entityUrl(origin, "topics", details.topic.id) },
        };
    },
  );
  register(
    "update_topic",
    "Revise the title or summary of an existing Topic across its Tracks. Identify it by exactly one id or slug. Omit summary to preserve it or pass null to clear it.",
    TopicLookup.safeExtend({ title: title.optional(), summary }),
    ({ id, slug, ...patch }) => data.updateTopic(catalogKey({ id, slug }), patch),
  );
  register(
    "delete_topic",
    "Permanently delete a Topic from your Topic Catalog and every Track by exactly one id or slug. Removes its memberships, prerequisite edges, Lessons, Lesson Progress, Quiz Attempts, Mastery, ReviewItem and linked Grill Questions. To remove only a membership, use detach_topic_from_track.",
    TopicLookup,
    (ref) => data.deleteTopic(catalogKey(ref)),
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
    "Put the ordered unique slugs first in the Track and retain other members in order. Returns memberships with Topic id, slug, title and zero-based position. Safe to repeat.",
    z.strictObject({
      trackId: id,
      slugs: z
        .array(TopicSlug)
        .min(1)
        .refine((s) => new Set(s).size === s.length, "Expected unique slugs"),
    }),
    ({ trackId, slugs }) => data.attachTopics(trackId, slugs),
  );
  register(
    "detach_topic_from_track",
    "Remove one membership by Track ID and Topic Slug. Returns the detached membership and preserves the Topic and its Lessons.",
    z.strictObject({ trackId: id, slug: TopicSlug }),
    async ({ trackId, slug }) => {
      const topic = await data.getTopicBySlug(slug);
      if (topic) return data.detachTopicFromTrack(trackId, topic.id);
    },
  );
  register(
    "get_track_graph",
    "Read a Track by track (slug or UUID) or trackId (UUID). Returns its canonical track.url, ordered Topics, Mastery, Lesson and read counts, internal edges and suggested Topics whose prerequisites all reached level 2.",
    z
      .strictObject({ trackId: id.optional(), track: trackRef.optional() })
      .refine((ref) => !!ref.trackId !== !!ref.track, "Supply exactly one trackId or track"),
    async ({ trackId, track }) => {
      const graph = track
        ? await resolveTrack(track, (key) => data.getTrackGraph(key))
        : await data.getTrackGraph(trackId!);
      if (!graph) return;
      const topics = new Map(graph.topics.map((t) => [t.id, t]));
      const edges = graph.edges.map((edge) => {
        const from = topics.get(edge.fromTopicId)!;
        const to = topics.get(edge.toTopicId)!;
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
        track: { ...graph.track, url: new URL(privateTrackPath(graph.track.slug), origin).href },
        topics: graph.topics.map((t) => ({ ...t, url: entityUrl(origin, "topics", t.id) })),
        edges,
      };
    },
  );
  const proposedEdge = z.strictObject({ from: TopicSlug, to: TopicSlug });
  register(
    "check_track",
    `Read a Track by track (slug or UUID) or trackId (UUID). Optional proposedEdges are prerequisite-to-dependent slug pairs, at most 200, validated as a dry run as if added, without writing. Returns ok and issues. ok is false when any issue has severity error. Warnings leave ok true. Each issue has code, severity (error or warning), slugs, topicId and lessonId when a Topic or Lesson is the subject, and a short English message. Graph errors are a cycle, with its path, and a proposed TopicEdge that references a slug not on the Track. Content errors are a Topic with no Lessons, a Lesson with no Blocks, and a Quiz question with a missing or out-of-range correctIndex, fewer than 2 options, or duplicate options. Graph warnings are a TopicEdge pointing backwards against Track order, a Topic after the first with no incoming prerequisite inside the Track, and a Topic unreachable from the Track's roots. Roots are Topics in the Track with no incoming TopicEdge. Content warnings are a Topic with fewer or more than ${TOPIC_LESSON_COUNT.min}–${TOPIC_LESSON_COUNT.max} Lessons (topic_lesson_count), correct answers skewed to one position in a Lesson or across the Track, a Lesson with no Quiz, a Lesson over the recommended size (${MAX_LESSON_BLOCKS} Blocks, ${MAX_LESSON_TEXT_LENGTH} characters of text, or ${MAX_LESSON_CODE_BLOCKS} Code Blocks), and an empty or very short Track description. A Topic with no Lessons is an error and does not also warn about the Lesson count. The graph check cannot judge meaning, only structure. Call it after building or editing a Track, and again before publishing. Fix every error. Fix every warning or justify it. Publishing is blocked while any issue is an error.`,
    z
      .strictObject({
        trackId: id.optional(),
        track: trackRef.optional(),
        proposedEdges: z.array(proposedEdge).max(200).optional(),
      })
      .refine((ref) => !!ref.trackId !== !!ref.track, "Supply exactly one trackId or track"),
    async ({ trackId, track, proposedEdges }) => {
      const report = track
        ? await resolveTrack(track, (key) => data.checkTrack(key, proposedEdges))
        : await data.checkTrack(trackId!, proposedEdges);
      if (!report) return;
      return { ok: report.ok, issues: report.issues };
    },
  );
  function lessonLink<T extends { id: string }>(row: T) {
    return { ...row, url: entityUrl(origin, "lessons", row.id) };
  }
  function writtenLesson(row: NonNullable<Awaited<ReturnType<UserData["getLesson"]>>>) {
    const warnings = [...lessonSizeWarnings(row.blocks), ...lessonWarnings(row)];
    return { ...lessonLink(row), ...(warnings.length > 0 && { warnings }) };
  }
  const lessonParent = z
    .strictObject({ topic: topicRef.optional(), ...TopicLookup.shape })
    .refine(
      (ref) => [ref.topic, ref.id, ref.slug].filter(Boolean).length === 1,
      "Supply exactly one topic, id or slug",
    );
  function parentTopic({ topic, id, slug }: z.infer<typeof lessonParent>) {
    if (topic) return resolveTopic(data, topic);
    return data.getTopic(catalogKey({ id, slug }));
  }
  const lesson = z.strictObject({ title, summary, blocks: LessonBlockInputs });
  const lessonWriting = [
    `The schema accepts up to 200 ordered Blocks with unique IDs. Teach one concept per Lesson, about ${LESSON_TARGET_MINUTES.min}–${LESSON_TARGET_MINUTES.max} minutes, with ${LESSON_QUIZ_QUESTION_COUNT.min}–${LESSON_QUIZ_QUESTION_COUNT.max} Quiz questions. A Topic holds ${TOPIC_LESSON_COUNT.min}–${TOPIC_LESSON_COUNT.max} Lessons. Recommended maximums are ${MAX_LESSON_BLOCKS} Blocks, ${MAX_LESSON_TEXT_LENGTH} characters of text and ${MAX_LESSON_CODE_BLOCKS} Code Blocks. Exceeding a maximum returns a soft warning and still saves the Lesson.`,
    "Use get_profile and what you already know to set depth, pace and prerequisite review. Teach the requested foundations with examples from the learner’s project or domain. Leave out another framework’s code, terminology and side-by-side comparisons unless the learner explicitly asks to compare in this conversation.",
    "Open with 5–10 lines of code or a concrete scenario before asking for a prediction in a quiz. Put an unscored reflection in a theory Block. Save the answer and its step-by-step explanation for a later theory Block.",
    "Teach one idea per theory Block, typically 60–100 words in one or two short paragraphs. Avoid one-line stubs. Include a substantive Callout. Reserve Callouts for a tip, gotcha, production caveat or takeaway. Name the non-obvious condition and, where relevant, how to detect or address it. Never put prediction questions, Quiz prompts or Exercise prompts in a Callout.",
    "Define jargon on first use. Cite dated or versioned primary sources with labelled links and keep background reading in Track Sources. Use short, direct sentences like a colleague at a whiteboard. Cut filler.",
    "Prefer explicit starterCode and language for a coding Exercise. Otherwise its first prompt fence supplies the starter and its language is inferred.",
    "For the sticky Lesson contents sidebar, set a short, descriptive title on major theory, callout and exercise Blocks. Use a filename for code when it fits. These titles are optional (max 120 characters). Without one, the sidebar uses a phrase from the body, or for code, its explanation or first line. A Quiz entry shows the question count and ignores its optional title. Link and video Blocks require a title.",
  ].join(" ");
  register(
    "create_lesson",
    `Create a Lesson in a Topic. Supply topic (slug or UUID), id (Topic UUID) or slug. Omit afterLessonId, or pass null, to append. Null does not mean the first position. Pass afterLessonId of a Lesson in the same Topic to insert the new Lesson immediately after it. To place a new Lesson first, append it and call move_lesson with afterLessonId omitted. Omit a Block id to assign one; an id you send is kept. Returns the full Lesson, including each Block id and its position, with its url and any Markdown or size warnings. ${lessonWriting}`,
    lessonParent.safeExtend({
      ...lesson.shape,
      afterLessonId: id.nullable().optional(),
    }),
    async ({ topic, id, slug, afterLessonId, ...input }) => {
      const parent = await parentTopic({ topic, id, slug });
      if (!parent) return;
      const row = await data.createLesson({ ...input, topicId: parent.id, afterLessonId });
      if (row) return writtenLesson(row);
    },
  );
  register(
    "move_lesson",
    "Move one Lesson within its Topic. Identify it by lessonId or id. Pass afterLessonId to place it immediately after that Lesson in the same Topic, or omit afterLessonId to move it to the start, matching move_lesson_block. Null is rejected. Moving a Lesson after itself leaves the order unchanged. The Lesson id, Blocks, Lesson Progress and Quiz Attempts stay. Returns the Lesson with its url and zero-based position.",
    lessonLookup.safeExtend({ afterLessonId: id.optional() }),
    async ({ lessonId, id: lesson, afterLessonId }) => {
      const row = await data.moveLesson(lessonId ?? lesson!, afterLessonId);
      if (row) return lessonLink(row);
    },
  );
  register(
    "update_lesson",
    `Patch a Lesson by lessonId or id. Supplying blocks replaces all Blocks. Omit a Block id to assign a new one; an id you send is kept. Prefer edit_lesson_blocks when several Blocks change. Prefer update_lesson_block, insert_lesson_block, delete_lesson_block or move_lesson_block when changing one Block. Returns the full updated Lesson with its url and any Markdown or size warnings. ${lessonWriting}`,
    lessonLookup.safeExtend(lesson.partial().shape),
    async ({ lessonId, id, ...patch }) => {
      const row = await data.updateLesson(lessonId ?? id!, patch);
      if (row) return writtenLesson(row);
    },
  );
  register(
    "get_lesson",
    "Read one full Lesson by lessonId or id. Returns ordered Blocks, each with its stable id, before teaching or editing it. Prefer update_lesson_block, insert_lesson_block, delete_lesson_block or move_lesson_block for a small fix.",
    lessonLookup,
    async ({ lessonId, id }) => {
      const row = await data.getLesson(lessonId ?? id!);
      if (row) return lessonLink(row);
    },
  );
  register(
    "list_lessons",
    "Find a Topic's Lessons. Supply topic (slug or UUID), id (Topic UUID) or slug. Returns ordered summaries with a zero-based position and read timestamps.",
    lessonParent,
    async (ref) => {
      const parent = await parentTopic(ref);
      if (parent) return (await data.listLessonSummaries(parent.id)).map(lessonLink);
    },
  );
  registerLessonBlocks(register, data, writtenLesson);
}
