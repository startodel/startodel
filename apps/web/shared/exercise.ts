import { publicExercise, type PublicExercise } from "@startodel/core";

export function fenced(source: string, language?: string): string;
export function fenced(source: string | undefined, language?: string): string | undefined;
export function fenced(source: string | undefined, language = "") {
  if (source === undefined) return;
  let length = 3;
  for (const match of source.matchAll(/`+/g)) length = Math.max(length, match[0].length + 1);
  const marker = "`".repeat(length);
  const info = /^[\w+#.-]+$/.test(language) ? language : "";
  return `${marker}${info}\n${source}\n${marker}`;
}

/** Read-only content for the Solve panel and Public Lessons. Fence file contents as data. */
export function exerciseMarkdown(exercise: PublicExercise) {
  const block = publicExercise(exercise);
  const { goal, requirements, examples, constraints } = block.statement;
  const parts = [
    block.introduction,
    goal,
    ...requirements.map((r) => "- " + r),
    ...examples.map(({ input, output }) => fenced(input + " → " + output)),
    ...constraints.map((c) => "- " + c),
  ];
  for (const task of "steps" in block ? block.steps : [block]) {
    if (task.instructions) parts.push(task.instructions);
    for (const file of task.files) parts.push(file.path, fenced(file.content));
    for (const check of task.checks) parts.push("- " + check.title);
  }
  return parts.join("\n\n");
}
