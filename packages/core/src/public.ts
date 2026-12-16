import type { ProfileLink } from "./public-profile.ts";
import type {
  Block,
  ExerciseV2,
  MigratedExercise,
  LessonTerms,
  TrackLanguage,
  TrackVisibility,
  TrackSources,
} from "./content.ts";
import type { LessonEffort } from "./lesson-effort.ts";
import {
  applyExerciseTranslation,
  applyCodeTranslation,
  compatibleQuizQuestion,
} from "./translation.ts";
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

/** Allowlist for Session, public, enrolled MCP, and write responses. Safe to reapply. */
export function publicExercise(block: PublicExercise, exclude?: readonly string[]): PublicExercise;
export function publicExercise(
  block: PublicTrackExercise,
  exclude?: readonly string[],
): PublicTrackExercise;
export function publicExercise(
  block: PublicTrackExercise,
  exclude: readonly string[] = [],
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
  function visible({ kind, instructions, files, checks }: VisibleTask) {
    return {
      kind,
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
    ? { ...shared, steps: block.steps.map((step) => ({ id: step.id, ...visible(step) })) }
    : { ...shared, ...visible(block) };
}

export function withoutPrivateExercise(block: Block) {
  return block.type === "exercise" && "statement" in block ? publicExercise(block) : block;
}

export type PublicBlock<Q extends PublicQuizQuestion = PublicQuizQuestion> =
  | Exclude<Block, { type: "quiz" | "exercise" | "code" }>
  | Omit<Extract<Block, { type: "code" }>, "expectedOutput">
  | PublicExercise
  | Omit<Extract<Block, { type: "exercise"; prompt: string }>, "solution">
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
    case "exercise":
      if ("statement" in block) return publicExercise(block);
      return {
        type,
        id,
        title,
        kind: block.kind,
        requiredForPracticeCompletion: block.requiredForPracticeCompletion,
        prompt: block.prompt,
        hints: block.hints,
        starterCode: block.starterCode,
        language: block.language,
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
        language: block.language,
        explanation: block.explanation,
      };
    case "comparison":
      return {
        type,
        id,
        title,
        before: block.before,
        after: block.after,
        language: block.language,
        labels: block.labels,
        explanation: block.explanation,
      };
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

function isAuthoredExercise(block: PublicExercise): block is ExerciseV2 {
  return "steps" in block ? block.steps.every((step) => "hints" in step) : "hints" in block;
}

function overlayPublicBlock(
  block: PublicBlock<PublicQuizQuestion & { sourceHash?: string }>,
  translated: TranslatedBlock,
  current: boolean,
  languages?: ReadingLanguages,
): PublicBlock {
  if (block.type === "code") return applyCodeTranslation(block, translated);
  if (block.type === "exercise" && "statement" in block) {
    // Like Code Blocks, the SQL preview retains the original until source alignment.
    return isAuthoredExercise(block) ? applyExerciseTranslation(block, translated) : block;
  }
  const titled = withTitle(block, translated.title);
  switch (titled.type) {
    case "theory":
      return translated.markdown == null ? titled : { ...titled, markdown: translated.markdown };
    case "comparison":
      return {
        ...(translated.explanation == null
          ? titled
          : { ...titled, explanation: translated.explanation }),
        ...(titled.language === "text" && translated.before != null
          ? { before: translated.before }
          : {}),
        ...(titled.language === "text" && translated.after != null
          ? { after: translated.after }
          : {}),
      };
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
    case "exercise":
      return {
        ...titled,
        ...(translated.prompt != null ? { prompt: translated.prompt } : {}),
        ...(translated.hints != null ? { hints: translated.hints } : {}),
      };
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
