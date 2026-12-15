import { ExerciseHintTier, ExerciseV2Input, type Block } from "./content.ts";
import { MAX_CODE_FILE_LENGTH } from "./lesson-limits.ts";
import { lessonMarkdownParser } from "./lesson-terms.ts";
import { NODE_RUNTIME, runtimeEntry } from "./runner.ts";

type LegacyExercise = Extract<Block, { type: "exercise"; prompt: string }>;
const markdown = lessonMarkdownParser();
const singleTask = ExerciseV2Input.options[0].shape;

function splitPrompt(prompt: string) {
  const tokens = markdown.parse(prompt, {});
  const first = tokens[0]?.type === "paragraph_open" ? tokens[1]?.content.trim() : "";
  const opening = first?.replace(/^(?:goal|цель):\s*/iu, "");
  const goal =
    opening && !/\n|[.!?]\s|:$|^(?:input|output|ввод|вывод)$/iu.test(opening) ? opening : undefined;
  const requirements = [];
  const examples = [];
  let input: string | undefined;
  for (const [i, token] of tokens.entries()) {
    if (token.type === "inline" && tokens[i - 2]?.type === "list_item_open" && token.level === 3)
      requirements.push(token.content.trim());
    if (token.type !== "fence" || token.level !== 0) continue;
    // Accept a fence tag or a separate label immediately before a plain text fence.
    const tag = token.info.trim();
    const label = /^(?:text|txt)?$/i.test(tag) ? (tokens[i - 2]?.content.trim() ?? "") : tag;
    if (input !== undefined && /^(?:output|вывод):?$/iu.test(label))
      examples.push({ input, output: token.content });
    input = /^(?:input|ввод):?$/iu.test(label) ? token.content : undefined;
  }
  return { goal, requirements, examples };
}

function splitSolution(block: LegacyExercise) {
  const solution = block.solution.replace(/\r\n?/g, "\n");
  if (block.kind === "explain") return { answer: solution, explanation: solution };
  const fences = markdown.parse(solution, {}).filter((token) => token.type === "fence");
  if (!fences.length) return { answer: solution, explanation: solution };
  const fence = fences[0]!;
  if (fences.length > 1 || !fence.map || fence.level) return { explanation: solution };
  const [start, end] = fence.map;
  const explanation = solution
    .split("\n")
    .toSpliced(start, end - start)
    .join("\n")
    .trim();
  return { answer: fence.content, language: fence.info, explanation };
}

export function draftExerciseMigration(block: LegacyExercise) {
  const notes = [
    "Keep this Block id only if the task stays the same.",
    "Review the opening goal, list items as requirements and labeled examples including final newlines. Check the original prompt for omitted details.",
    "Assumed no constraints and capstone false. Set capstone true above 15 minutes.",
  ];
  // A string such as "TODO" would pass nonempty text validation.
  function todo(path: string, message: string) {
    notes.push(`Complete ${path}. ${message}`);
    return { TODO: message };
  }
  const { goal, requirements, examples } = splitPrompt(block.prompt);
  const fields = singleTask.statement.shape;
  const kind = block.kind ?? "write";
  const write = kind === "write";
  const explain = kind === "explain";
  if (!block.kind) notes.push("Used the default kind write.");
  if ("requiredForPracticeCompletion" in block)
    notes.push("Dropped the ignored requiredForPracticeCompletion field.");

  const { answer, language, explanation } = splitSolution(block);
  // A prediction's solution fence describes stdout.
  const sourceLanguage = block.language ?? (write ? language : undefined);
  const entry = runtimeEntry(sourceLanguage || "js");
  const runtime = entry?.runtime ?? NODE_RUNTIME.id;
  const path = entry?.path ?? (explain ? "main.txt" : undefined);
  type DraftText = string | ReturnType<typeof todo>;
  const files: { path: DraftText; role: string; content: DraftText }[] = [];
  function addFile(
    name: string | undefined,
    role: "starter" | "readonly" | "solution",
    content?: string,
  ) {
    const key = `files[${files.length}]`;
    files.push({
      role,
      path:
        name ??
        todo(
          `${key}.path`,
          `Adapt the ${sourceLanguage} source to a supported program and choose a ${role} path.`,
        ),
      content:
        content !== undefined &&
        (role === "starter" || content.trim()) &&
        content.length <= MAX_CODE_FILE_LENGTH
          ? content
          : todo(
              `${key}.content`,
              `Supply one ${role} file within ${MAX_CODE_FILE_LENGTH} characters.`,
            ),
    });
  }
  if (!explain || block.starterCode) {
    const role = write ? "starter" : "readonly";
    if (path)
      notes.push(`Assumed ${path} for the ${role} file. Verify the file paths and language.`);
    addFile(path, role, block.starterCode);
  }
  addFile(
    write ? path?.replace("main", "solution") : explain ? "solution.md" : "solution.txt",
    "solution",
    answer,
  );
  if (write) notes.push(`Assumed ${runtime} and command test.`);
  if (explain)
    notes.push("Kept the model answer in solution.md and explanation. Keep checks empty.");
  else {
    notes.push(
      "Review the single fenced or raw solution as the answer and check the remaining Markdown explanation.",
    );
    if (!write)
      notes.push("For predict, verify exact stdout including newlines. Keep checks empty.");
  }

  const tiers = ExerciseHintTier.options;
  const original = block.hints ?? [];
  const hints = original.slice(0, tiers.length).map((hint, i) => {
    const text = i === tiers.length - 1 ? original.slice(i).join("\n\n") : hint;
    return {
      tier: tiers[i]!,
      text: singleTask.hints.element.shape.text.safeParse(text).success
        ? text
        : todo(`hints[${i}].text`, "Rewrite the original hints for this tier."),
    };
  });
  if (hints.length) notes.push("Review hints assigned to tiers in their original order.");
  if (original.length > tiers.length) notes.push("Merged extra hints into near-solution.");

  const draft = {
    type: block.type,
    id: block.id,
    ...(block.title && { title: block.title }),
    kind,
    introduction: todo("introduction", "Name the concept reinforced."),
    statement: {
      goal:
        goal && fields.goal.safeParse(goal).success
          ? goal
          : todo("statement.goal", "State one observable outcome."),
      requirements:
        requirements.length && fields.requirements.safeParse(requirements).success
          ? requirements
          : todo("statement.requirements", "List the requirements."),
      examples:
        examples.length && fields.examples.safeParse(examples).success
          ? examples
          : todo("statement.examples", "Supply input and output examples."),
      constraints: [],
      estimatedMinutes: todo("statement.estimatedMinutes", "Estimate the time in minutes."),
    },
    difficulty: todo("difficulty", "Choose easy, medium or hard."),
    capstone: false,
    ...(write && { runtime, command: "test" }),
    files,
    checks: write ? todo("checks", "Add visible tests in files and matching visible Checks.") : [],
    ...(explain && { rubric: todo("rubric", "Supply the criteria for self-assessment.") }),
    hints,
    explanation: explanation.trim() ? explanation : todo("explanation", "Explain the solution."),
  };
  return { draft, notes };
}
