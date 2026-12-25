import { canonicalHash } from "./content-audit.ts";
import { shufflePractice } from "./practice-queue.ts";
import { isCodeLanguage } from "./code-language.ts";
import type { ProfileLink } from "./public-profile.ts";
import type {
  Block,
  ExerciseV2,
  OrderItem,
  MigratedExercise,
  LessonTerms,
  TrackLanguage,
  TrackVisibility,
  TrackSources,
} from "./content.ts";
import type { LessonEffort } from "./lesson-effort.ts";
import { applyCodeTranslation, compatibleQuizQuestion } from "./translation.ts";
import type {
  LessonTranslationBlocks,
  TranslatedBlock,
  ReadingLanguages,
  TranslationStatus,
} from "./translation.ts";

type Quiz = Extract<Block, { type: "quiz" }>;
export type PublicQuizQuestion = Pick<Quiz["questions"][number], "prompt" | "code"> & {
  options: string[];
  lang?: string;
  explanationLang?: string;
};
export function publicQuizQuestion({
  prompt,
  options,
  code,
  lang,
  explanationLang,
}: PublicQuizQuestion): PublicQuizQuestion {
  return {
    prompt,
    options,
    ...(lang && { lang }),
    ...(explanationLang && { explanationLang }),
    ...(code && { code: { language: code.language, source: code.source } }),
  };
}

export function learnerQuizQuestion(
  question: Quiz["questions"][number] & Pick<PublicQuizQuestion, "lang" | "explanationLang">,
) {
  return publicQuizQuestion({
    ...question,
    options: (question.options ?? []).map((option) => option.text),
  });
}

export function publicLessonBlock(block: Block): PublicBlock {
  return block.type === "quiz"
    ? {
        type: block.type,
        id: block.id,
        title: block.title,
        questions: (block.questions ?? []).map(learnerQuizQuestion),
      }
    : publicBlock(block);
}

type SingleExercise = Extract<ExerciseV2, { kind: string }>;
type VisibleTask = Pick<SingleExercise, "kind" | "instructions" | "files"> & {
  mode?: "text" | "number";
  items?: OrderItem[];
  checks: Omit<SingleExercise["checks"][number], "onFail">[];
};
export type PublicExercise = Pick<
  ExerciseV2,
  | "type"
  | "id"
  | "title"
  | "introduction"
  | "statement"
  | "runtime"
  | "command"
  | "difficulty"
  | "capstone"
> &
  (VisibleTask | { steps: (VisibleTask & { id: string })[] });

export type PublicTrackExercise = Pick<
  ExerciseV2 | MigratedExercise,
  | "type"
  | "title"
  | "introduction"
  | "statement"
  | "runtime"
  | "command"
  | "difficulty"
  | "capstone"
> & { id: string } & (VisibleTask | { steps: (VisibleTask & { id: string })[] });

// Start from neutral IDs, never from a permutation of the key that a
// learner could invert. Both draws are stable across reloads and languages.
function shuffledItems(items: OrderItem[], seed: string, step?: string) {
  const neutral = items.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  let result = neutral;
  for (let round = 0; round < 2; round++) {
    const hash = canonicalHash({ seed, step, round });
    // At most nine draws of 24 bits each.
    result = shufflePractice(
      neutral,
      (n) => parseInt(hash.slice((n - 2) * 6, (n - 1) * 6), 16) % n,
    );
    if (result.some((item, i) => item.id !== items[i]!.id)) return result;
  }
  // Even two unlucky draws cannot return the key or loop forever.
  return [...result.slice(1), result[0]!];
}

/** Allowlist for Session, public, enrolled MCP, and write responses. Safe to reapply. */
export function publicExercise(
  block: PublicExercise,
  exclude?: readonly string[],
  seed?: string,
): PublicExercise;
export function publicExercise(
  block: PublicTrackExercise,
  exclude?: readonly string[],
  seed?: string,
): PublicTrackExercise;
export function publicExercise(
  block: PublicTrackExercise,
  exclude: readonly string[] = [],
  seed = "",
): PublicTrackExercise {
  const { type, id, title, introduction, statement, difficulty, capstone, runtime, command } =
    block;
  const shared = {
    type,
    id,
    title,
    introduction,
    statement,
    difficulty,
    capstone,
    runtime,
    command,
  };
  function visible(task: VisibleTask, step?: string) {
    const { kind, instructions, files, checks, mode, items } = task;
    // Private tasks always have hints (including []); a public task has
    // already been shuffled. Pick only the public fields in either case.
    const shown =
      kind === "order" && items
        ? "hints" in task
          ? shuffledItems(items, seed, step)
          : items
        : undefined;
    return {
      kind,
      ...(kind === "answer" && { mode }),
      ...(shown && { items: shown.map(({ id, text }) => ({ id, text })) }),
      instructions,
      files: files.filter((file) =>
        file.role === "starter"
          ? !exclude.includes("starterCode")
          : (file.role === "readonly" || file.role === "test") && !exclude.includes("code"),
      ),
      checks: checks
        .filter((check) => check.visibility === "visible")
        .map(({ id, title, visibility }) => ({ id, title, visibility })),
    };
  }
  return "steps" in block
    ? { ...shared, steps: block.steps.map((step) => ({ id: step.id, ...visible(step, step.id) })) }
    : { ...shared, ...visible(block) };
}

export type PublicBlock<Q extends PublicQuizQuestion = PublicQuizQuestion> =
  | Exclude<Block, { type: "quiz" | "code" }>
  | Omit<Extract<Block, { type: "code" }>, "expectedOutput">
  | (Omit<Quiz, "questions"> & {
      questions: Q[];
    });

/** Strip the author check after applying Translations, which need the original Block Hash. */
export function withoutExpectedOutput(block: Block): Block {
  if (block.type !== "code" || block.expectedOutput === undefined) return block;
  const { expectedOutput: _output, ...visible } = block;
  return visible;
}

export function publicBlock(block: PublicBlock): PublicBlock {
  const { id, type, title } = block;
  switch (type) {
    case "quiz":
      return {
        type,
        id,
        title,
        questions: block.questions.map(publicQuizQuestion),
      };
    case "theory":
      return { type, id, title, markdown: block.markdown };
    case "callout":
      return { type, id, title, variant: block.variant, markdown: block.markdown };
    case "code":
      return {
        type,
        id,
        title,
        code: block.code,
        notes: block.notes,
        files: block.files?.map(({ path, code, notes }) => ({ path, code, notes })),
        entry: block.entry,
        runnable: block.runnable,
        runtime: block.runtime,
        mode: block.mode,
        prediction: block.prediction,
        ...(block.experiment && {
          experiment: {
            instructions: block.experiment.instructions,
            interpretation: block.experiment.interpretation,
          },
        }),
        language: block.language,
        explanation: block.explanation,
      };
    case "comparison":
      return {
        type,
        id,
        title,
        beforeTitle: block.beforeTitle,
        afterTitle: block.afterTitle,
        before: block.before,
        after: block.after,
        language: block.language,
        labels: block.labels,
        explanation: block.explanation,
      };
    case "board":
      return { type, id, title: block.title, caption: block.caption, versionId: block.versionId };
    case "diagram":
      return { type, id, title: block.title, caption: block.caption, source: block.source };
    case "link":
    case "video":
      return { type, id, title: block.title, url: block.url, note: block.note };
  }
}

function withTitle<T extends { title?: string }>(block: T, title: string | null | undefined): T {
  return title == null ? block : { ...block, title };
}

/** Translated learner-facing text on an already public Block. Answer keys stay omitted. */
export function overlayPublicBlocks(
  blocks: PublicBlock<PublicQuizQuestion & { sourceHash?: string }>[],
  translated: LessonTranslationBlocks | null | undefined,
  current = false,
  languages?: ReadingLanguages,
): PublicBlock[] {
  return blocks.map((block) => {
    const overlay = translated?.[block.id];
    return publicBlock(
      overlayPublicBlock(
        block,
        overlay?.type === block.type ? overlay : { type: block.type },
        current,
        languages,
      ),
    );
  });
}

function overlayPublicBlock(
  block: PublicBlock<PublicQuizQuestion & { sourceHash?: string }>,
  translated: TranslatedBlock,
  current: boolean,
  languages?: ReadingLanguages,
): PublicBlock {
  if (block.type === "code") return applyCodeTranslation(block, translated);
  const titled = withTitle(block, translated.title);
  switch (titled.type) {
    case "theory":
      return translated.markdown == null ? titled : { ...titled, markdown: translated.markdown };
    case "comparison":
      return {
        ...(translated.explanation == null
          ? titled
          : { ...titled, explanation: translated.explanation }),
        ...(translated.beforeTitle != null ? { beforeTitle: translated.beforeTitle } : {}),
        ...(translated.afterTitle != null ? { afterTitle: translated.afterTitle } : {}),
        ...(!isCodeLanguage(titled.language) && translated.before != null
          ? { before: translated.before }
          : {}),
        ...(!isCodeLanguage(titled.language) && translated.after != null
          ? { after: translated.after }
          : {}),
      };
    case "board":
      return translated.caption == null ? titled : { ...titled, caption: translated.caption };
    case "diagram":
      return {
        ...titled,
        ...(translated.caption != null ? { caption: translated.caption } : {}),
        ...(translated.source != null ? { source: translated.source } : {}),
      };
    case "callout":
      return translated.markdown == null ? titled : { ...titled, markdown: translated.markdown };
    case "link":
    case "video":
      return translated.note == null ? titled : { ...titled, note: translated.note };
    case "quiz": {
      const questions = translated.questions;
      return {
        ...titled,
        questions: titled.questions.map((question, index) => {
          const text = compatibleQuizQuestion(
            question,
            question.sourceHash,
            questions?.[index],
            current && questions?.length === titled.questions.length,
          );
          return {
            ...question,
            ...(text && {
              prompt: text.prompt,
              options: text.options.map((option) => option.text),
            }),
            ...(languages && { lang: text ? languages.reading : languages.original }),
          };
        }),
      };
    }
  }
}

export interface PublicAuthor {
  login: string;
  name: string | null;
  avatarUrl: string | null;
}
export interface PublicTrackSummary {
  language: TrackLanguage;
  title: string;
  description: string | null;
  audience: string | null;
  slug: string;
  /** Visible Languages. Public lists and filters use this, not only the Primary Language. */
  visibleLanguages: string[];
  createdAt: Date;
  updatedAt: Date;
}
export interface PublicProfile extends PublicAuthor {
  headline: string | null;
  bio: string | null;
  links: ProfileLink[];
  tracks: (PublicTrackSummary & { topicCount: number; pinOrder: number | null })[];
  heatmap?: { through: string; days: { date: string; count: number }[]; total: number };
  learningProgress?: { title: string; slug: string; language: string; counts: number[] }[];
}
export interface PublicLessonSummary {
  id: string;
  title: string;
  summary: string | null;
  position: number;
  /** The Lesson's original language. */
  originalLanguage: string;
  /** Status of the page's Reading Language for this Lesson. */
  translation: TranslationStatus;
  /** Languages, other than the original, that have a Translation row. A stale row is included. */
  translationLanguages: string[];
  /** Study time and practice, counted from the original Blocks. */
  effort: LessonEffort;
}
export interface PublicTopic {
  slug: string;
  title: string;
  summary: string | null;
  position: number;
  originalLanguage: string;
  translation: TranslationStatus;
  lessons: PublicLessonSummary[];
}
export interface PublicTrack extends PublicTrackSummary {
  visibility: TrackVisibility;
  sources: TrackSources;
  author: PublicAuthor & { profileEnabled: boolean };
  topics: PublicTopic[];
  edges: { from: string; to: string }[];
  availableLanguages: string[];
  readingLanguage: string;
  shownLanguage: string;
  translation: TranslationStatus;
}
export interface PublicLesson extends PublicLessonSummary {
  visibility: TrackVisibility;
  login: string;
  topic: string;
  profileEnabled: boolean;
  topicTitle: string;
  topicOrdinal: number;
  lessonOrdinal: number;
  trackTitle: string;
  /** Primary Language of the Track this Lesson was opened from. */
  language: TrackLanguage;
  readingLanguage: string;
  shownLanguage: string;
  /** Language of the Track title shown on this page. */
  trackShownLanguage: string;
  availableLanguages: string[];
  visibleLanguages: string[];
  blocks: PublicBlock[];
  terms: LessonTerms;
}

/** Public projection used by the OBS widget. No account or content resource IDs. */
export type OverlayEventKind =
  | "lesson_read"
  | "quiz_passed"
  | "exercise_solved"
  | "track_joined"
  | "new_learner";
export type OverlayEvent = {
  id: string;
  kind: OverlayEventKind;
  handle: string | null;
  trackTitle: string | null;
  itemTitle: string | null;
  detail: string | null;
  at: string;
};
export type PublicOverlay = {
  generatedAt: string;
  metrics: { onlineNow: number; newcomers24h: number; completions24h: number };
  feed: OverlayEvent[];
};
