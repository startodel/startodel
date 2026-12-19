import type { Token } from "markdown-it";
import { PYTHON_RUNTIME, runtimeEntry } from "./runner.ts";
import { newTeachingTerms } from "./quiz-terms.ts";
import { lessonMarkdownParser } from "./lesson-terms.ts";
import { MAX_NEW_TERMS_PER_BLOCK } from "./lesson-limits.ts";
import type { TrackCheckIssue } from "./track-check.ts";

const markdown = lessonMarkdownParser();

// Match one separator after the keyword. [^=]+ consumes any additional whitespace.
// The whole trimmed line must be the import. Python `from <module> import ...`
// is the same shared boilerplate as a JS import or require. A second statement
// on that line, such as an assertion after a semicolon, stays distinctive.
const testImport =
  /^(?:import\b|from\s+\S+\s+import\b|(?:const|let|var)\s[^=]+=\s*require\s*\()[^;]*(?:;\s*)?$/;

// Zero-argument constructor or collection setup, such as
// `const controller = new AbortController();` or `controller = AbortController()`.
// `new` marks a constructor. Without it, only a Capitalized call is setup, so
// `hiddenFixture()` and any call that passes arguments stay distinctive.
const zeroArgSetup =
  /^(?:(?:const|let|var)\s+)?[$\p{L}_][$\p{L}\p{N}_]*\s*=\s*(?:new\s+[$\p{L}_][$\p{L}\p{N}_]*|\p{Lu}[$\p{L}\p{N}_]*)\s*\(\s*\)\s*;?$/u;

// Generic unittest scaffolding. The whole trimmed line must match, so a header
// or hook with an assertion on the same line stays distinctive.
const unittestClass = /^class\s+[$\p{L}_][$\p{L}\p{N}_]*\s*\(\s*unittest\.TestCase\s*\)\s*:$/u;
const lifecycleHook = /^def\s+(?:setUp|tearDown)\(\s*self\s*\)\s*:$/u;

function isSharedTestBoilerplate(line: string) {
  return (
    testImport.test(line) ||
    zeroArgSetup.test(line) ||
    unittestClass.test(line) ||
    lifecycleHook.test(line)
  );
}

function distinctiveLines(source: string, extra?: (line: string) => boolean) {
  return source
    .split(/[\r\n]/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line.length >= 24 &&
        /[\p{L}\d]/u.test(line) &&
        !isSharedTestBoilerplate(line) &&
        (!extra || extra(line)),
    );
}

const braceOnly = /^[{}()[\];,]+$/;
const commentLine = /^(?:\/\/|#|\/\*|\*(?!\/))/;

export function distinctiveCodeLines(source: string) {
  return distinctiveLines(source, (line) => !braceOnly.test(line) && !commentLine.test(line));
}

export function distinctiveHiddenTestLines(source: string) {
  return distinctiveLines(source);
}

/** A Hidden Test line is copied only when one trimmed line of the visible text is that line. */
export function hiddenTestLineCopied(value: string, line: string) {
  return value.split(/[\r\n]/).some((row) => row.trim() === line);
}

// Match an author's promise to teach, including short references without a verb.
const forwardReferences = [
  /(?<!\p{L})(?:разбер[её]м|рассмотрим|объясним|проверим)(?:\s+(?:это|его|е[её]|их))?\s+(?:позже|позднее|отдельно|следующим|через\s+урок|в\s+(?:следующем\s+уроке|теме))(?!\p{L})/iu,
  /(?<!\p{L})(?:подробнее\s+позже|об\s+этом\s+в\s+следующем\s+уроке|верн[её]мся\s+к\s+этому)(?!\p{L})/iu,
  /(?<!сейчас\s)(?<!здесь\s)(?<!\p{L})подробн(?:о|ее)\s+разбер[её]м(?!\p{L})/iu,
  /\bwe(?:['’]ll|\s+will)\s+(?:cover|explain|discuss)\s+(?:this|it|that)\s+(?:later|in\s+the\s+next\s+lesson)\b/i,
  /\b(?:we(?:['’]ll|\s+will)\s+come\s+back\s+to|more\s+on\s+this\s+later|(?:explained|covered)\s+in\s+the\s+next\s+lesson)\b/i,
];

// Match directions, skipping descriptive uses like “workers run locally”.
const runDirections = [
  /^save\s+(?:(?:this|the|your|it)\s+)?(?:(?:code|example|program|snippet|computation)\s+)?(?:to|in|as)\s+(?:(?:a|the|another|separate)\s+)*file\b/i,
  /^run\s+(?:(?:it|this|the (?:code|example|program))\s+)?locally\b/i,
  /^copy\s+this(?=\s+(?:code|snippet|example|program|file|into\s+(?:your\s+)?node|(?:in)?to\s+a\s+file)\b|\s*(?:[.!:,]|$))/i,
  /^(?:run|save(?: as)?|запусти(?:те)?|сохрани(?:те)?(?: как)?)\s+(?:(?:node|python3?)\s+)?[\w./-]+\.(?:[cm]?[jt]s|py)(?=[\s;]|$)/i,
  /^сохрани(?:те)?\s+(?:(?:этот\s+)?модуль\s+как|вычисление\s+в\s+(?:отдельном\s+)?файле)(?!\p{L})/iu,
  /^(?:сохрани|скопируй)(?:те)?(?=\s+(?:(?:этот|этот же|весь)\s+)?(?:код|файл|пример|фрагмент|программу|в\s+(?:отдельный\s+)?файл)(?!\p{L})|\s*(?:[.!:,]|$))/iu,
  /^запусти(?:те)?\s+(?:(?:код|пример|программу)\s+)?(?:у себя|локально)(?!\p{L})/iu,
];

// Without a runnable example, generic directions can be handwritten or other
// offline activities. Look for code-specific wording in the matched direction.
const codeDirection = [
  /^(?:copy|save|run)\s+(?:(?:this|the|your)\s+)?(?:code|program)\b/i,
  /^copy\s+this\b.*\b(?:node(?:\.js)?|python)\s+repl\b/i,
  /^(?:сохрани|скопируй|запусти)(?:те)?\s+(?:(?:этот|этот же|весь)\s+)?(?:код|программу|модуль)(?!\p{L})/iu,
  /(?:^|\s)[\w./-]+\.(?:[cm]?[jt]s|py)(?=[\s;]|$)/i,
];

// Match direct questions and instructions, avoiding statements about a program's output.
const outputQuestions = [
  /^(?:(?:predict|guess)\s+)?what\s+(?:prints|will be printed|(?:will|does)\s+(?:(?:this|the)\s+)?(?:(?:following\s+)?(?:program|code|example|snippet)\s+)?(?:print|log|output))\b/i,
  /^(?:predict|guess)\s+(?:the\s+)?(?:output|print order|order of (?:the )?(?:lines|messages|logs))\b/i,
  /^write down the order(?:\s+of\s+(?:the\s+)?(?:lines|messages|logs)\b|\s+before\b|\s*$)/i,
  /^(?:(?:угадай|предскажи)(?:те)?,?\s+)?что\s+(?:выведет(?:ся)?|напечатает(?:ся)?)(?!\p{L})/iu,
  /^(?:угадай|предскажи)(?:те)?(?:\s+(?:вывод|результат|порядок)(?!\p{L})|\s*$)/iu,
  /^(?:до запуска\s+)?запиши(?:те)?\s+порядок(?:\s+(?:вывода|строк|сообщений)(?!\p{L})|\s*$)/iu,
];

// A plain example may be a fragment. Require an explicit prediction and a run to compare it with.
const deferredPredictions = [
  {
    prompt:
      /(?:^|[.!?:,] ?)(?:predict (?:the )?|write(?: down)? (?:the )?expected )(?:output|print order|order(?=[.,;:]| and | of (?:the )?(?:lines|messages|logs)\b))\b/i,
    compare:
      /\b(?:after running(?: it| the (?:code|program))?,? compare|compare(?: it)?(?: with the result)? after running|run(?: it| the (?:code|program))? and compare)\b/i,
  },
  {
    prompt:
      /(?:^|[.!?:,] ?)(?:перед запуском |до запуска )?(?:предскажи(?:те)?|запиши(?:те)? ожидаемый) (?:вывод|порядок(?=[.,;:]| и | (?:[\p{L}\d]+ )?(?:вывода|строк|сообщений)))(?!\p{L})/iu,
    compare:
      /(?<!\p{L})(?:после запуска,? сравни(?:те)?|сравни(?:те)?(?: его)? после запуска|запусти(?:те)?(?: код| программу)? и сравни(?:те)?)(?!\p{L})/iu,
  },
];

function asksForOutput(parts: Token[], runnable: boolean) {
  const text = proseText(parts).trim().replace(/\s+/g, " ");
  if (
    runnable &&
    text
      .split(/(?:[.!?:]|,(?=\s*(?:predict|guess|write down|угадай|предскажи|запиши)))\s*/iu)
      .some((part) => outputQuestions.some((pattern) => pattern.test(part)))
  )
    return true;
  return deferredPredictions.some(({ prompt, compare }) => {
    const request = prompt.exec(text);
    return request && compare.test(text.slice(request.index + request[0].length));
  });
}

function plainExample(block: Record<string, unknown>) {
  return (
    !block.runnable && typeof block.language === "string" && runtimeEntry(block.language)?.runtime
  );
}

function proseText(parts: Token[], includeInline?: RegExp) {
  return parts
    .map((t) => {
      if (t.type === "text" || (t.type === "code_inline" && includeInline?.test(t.content)))
        return t.content;
      return t.nesting ? "" : " ";
    })
    .join("");
}

function hasRunDirection(parts: Token[], hasRunnableCode: boolean) {
  if (
    parts.some(
      (part, i) =>
        part.type === "code_inline" &&
        /^(?:node|python3?)\s+\S+/.test(part.content) &&
        /(?:^|\s)(?:run|запусти(?:те)?)\s*$/iu.test(parts[i - 1]?.content ?? ""),
    )
  )
    return true;
  return proseText(parts, /^[\w./-]+\.(?:[cm]?[jt]s|py)$/i)
    .trim()
    .split(/(?:\.(?!\w)|[!?:,]|\b(?:then|and|please)\b)\s*/i)
    .some(
      (part) =>
        runDirections.some((pattern) => pattern.test(part)) &&
        (hasRunnableCode || codeDirection.some((pattern) => pattern.test(part))),
    );
}

function teachingText(block: Record<string, unknown> | undefined) {
  if (block?.type !== "theory" && block?.type !== "callout" && block?.type !== "code") return;
  const path = block.type === "code" ? "explanation" : "markdown";
  const source = block[path];
  if (typeof source !== "string") return;
  const tokens = markdown.parse(source, {});
  const paragraphs = tokens.flatMap((t) => (t.type === "inline" && t.children ? [t.children] : []));
  return { path, paragraphs, tokens };
}

// An ordered trace is an alternative to drawing the steps. Do not equate any
// paragraph, repeated filler, numbered code lines or a one-item list with a trace.
function hasSteps(tokens: Token[]) {
  const steps = new Set<string>();
  let inOrder = false;
  let step = "";
  for (const token of tokens) {
    if (token.type === "ordered_list_open" && token.level === 0) {
      inOrder = true;
      steps.clear();
    } else if (token.type === "ordered_list_close" && token.level === 0) inOrder = false;
    else if (inOrder && token.type === "inline") step += proseText(token.children ?? []).trim();
    else if (inOrder && token.type === "list_item_close" && token.level === 1) {
      if (step) steps.add(step);
      if (steps.size >= 2) return true;
      step = "";
    }
  }
  return false;
}

type BlockWarning = Pick<TrackCheckIssue, "code" | "blockId" | "patchPath" | "message"> & {
  blockIndex: number;
};

/** Advance the Topic’s vocabulary one Block at a time, after checking its teaching text. */
export function lessonTeachingIssues(
  blocks: (Record<string, unknown> | undefined)[],
  taught: Set<string>,
  byBlock: Set<string>[],
  declarations: ReadonlySet<string>,
) {
  const issues: BlockWarning[] = [];
  let workedSteps = false;
  const hasRunnableCode = blocks.some((b) => b?.type === "code" && b.runnable === true);
  const lastTheory = blocks.findLastIndex((b) => b?.type === "theory");
  const endsWithRecap = blocks.slice(lastTheory + 1).every((b) => b?.type === "quiz");
  for (const [index, block] of blocks.entries()) {
    if (!block) continue;
    const location = {
      blockId: typeof block.id === "string" ? block.id : undefined,
      blockIndex: index,
    };
    const runtime = block.type === "code" && plainExample(block);
    if (runtime)
      issues.push({
        code: "code_not_runnable_when_runtime_available",
        ...location,
        patchPath: "runnable",
        message:
          runtime === PYTHON_RUNTIME.id
            ? `For a self-contained Python example, set runnable to true and runtime to ${runtime} to enable Run.`
            : `For a self-contained Node example, set runnable to true and runtime to ${runtime} to enable Run and Language Intelligence.`,
      });
    const text = teachingText(block);
    if (text) {
      if (block.type === "theory") workedSteps ||= hasSteps(text.tokens);
      if (
        text.path === "markdown" &&
        [blocks[index - 1], blocks[index + 1]].some(
          (b) =>
            b?.type === "code" &&
            !b.prediction &&
            (b.runnable === true || plainExample(b)) &&
            text.paragraphs.some((parts) => asksForOutput(parts, b.runnable === true)),
        )
      )
        issues.push({
          code: "prediction_in_prose",
          ...location,
          patchPath: text.path,
          message: "Use prediction on a runnable Code Block for this output question.",
        });
      if (block.type === "theory" && blocks[index - 1]?.type === "code") {
        const markers = text.paragraphs
          .map((parts) => proseText(parts))
          .join("\n")
          .match(/(?<![\p{L}\p{N}_])(?:lines?|строк[аи])\s+\d+(?![\p{L}\p{N}_])/giu);
        if (markers && markers.length >= 2)
          issues.push({
            code: "code_retold_in_following_theory",
            ...location,
            patchPath: "markdown",
            message:
              "Move the walkthrough into Code Notes on the preceding Code Block. Keep the idea and mental model in Theory.",
          });
      }
      const terms = newTeachingTerms(
        text.paragraphs,
        taught,
        declarations,
        block.type === "code" ? block.language : undefined,
      );
      if (terms.length > MAX_NEW_TERMS_PER_BLOCK)
        issues.push({
          code: "block_too_many_new_terms",
          ...location,
          patchPath: text.path,
          message: `Introduce these new terms across separate Blocks: ${terms.join(", ")}.`,
        });

      if (
        block.type !== "callout" &&
        text.paragraphs.some((parts) => hasRunDirection(parts, hasRunnableCode))
      )
        issues.push({
          code: "run_instruction_in_prose",
          ...location,
          patchPath: text.path,
          message: "Remove local setup and run instructions. Use Run in the Code Block.",
        });
      if (
        !(index === lastTheory && endsWithRecap) &&
        text.paragraphs.some((parts) => {
          const prose = proseText(parts);
          return forwardReferences.some((pattern) => pattern.test(prose));
        })
      )
        issues.push({
          code: "teaching_forward_reference",
          ...location,
          patchPath: text.path,
          message: "Explain the point here or remove the reference to a later Lesson.",
        });
    }
    for (const word of byBlock[index]!) taught.add(word);
    if (block.type === "code" && block.runnable === true) {
      if (block.mode === "predict-output" && !block.prediction)
        issues.push({
          code: "predict_output_without_prediction",
          ...location,
          patchPath: "prediction",
          message: "Add a prediction question about stdout for predict-output mode.",
        });
      if (block.prediction && (block.mode === "run-only" || block.mode === "edit-code"))
        issues.push({
          code: "prediction_mode_conflict",
          ...location,
          patchPath: "mode",
          message: `Change mode to predict-output or remove the prediction hidden by ${block.mode}.`,
        });
      const files = Array.isArray(block.files) ? block.files : undefined;
      for (const [i, source] of (files ?? [block]).entries()) {
        if (Array.isArray(source?.notes) && source.notes.length) continue;
        issues.push({
          code: "code_without_trace",
          ...location,
          patchPath: files ? `files[${i}].notes` : "notes",
          message: "Add Code Notes that connect each unfamiliar operation to its effect.",
        });
      }
    }
  }
  return { issues, workedSteps };
}
