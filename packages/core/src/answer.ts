import type { ExerciseTask, OrderItem } from "./content.ts";

export function normalizeAnswer(input: string) {
  // Scan once from the right, even for long punctuation runs inside an answer.
  const letters = Array.from(input.normalize("NFC").toLowerCase().replaceAll("ё", "е"));
  while (letters.length && /[\p{P}\s]/u.test(letters.at(-1)!)) letters.pop();
  return letters.join("").trimStart().replace(/\s+/gu, " ");
}

// Align decimal places before comparing. Binary subtraction can otherwise reject
// a boundary (0.4 - 0.3 > 0.1) or round a just-outside submission onto it.
function decimal(text: string) {
  const [digits, exponent = "0"] = text.split("e");
  const point = digits!.indexOf(".");
  const scale = (point === -1 ? 0 : digits!.length - point - 1) - Number(exponent);
  return { units: BigInt(digits!.replace(".", "")), scale };
}

export function acceptsAnswer(task: Extract<ExerciseTask, { kind: "answer" }>, input: string) {
  if (task.mode === "text") {
    const response = normalizeAnswer(input);
    return !!response && !!task.acceptedAnswers?.some((key) => normalizeAnswer(key) === response);
  }
  const number = input.trim().replace(",", ".");
  if (
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(number) ||
    task.value === undefined ||
    task.tolerance === undefined
  )
    return false;
  const response = decimal(number);
  const target = decimal(String(task.value));
  const tolerance = decimal(String(task.tolerance));
  const scale = Math.max(response.scale, target.scale, tolerance.scale);
  const aligned = (n: ReturnType<typeof decimal>) =>
    n.units * BigInt(10) ** BigInt(scale - n.scale);
  const difference = aligned(response) - aligned(target);
  return (difference < BigInt(0) ? -difference : difference) <= aligned(tolerance);
}

// Shared by the server, key-preserving edits and Translation overlays.
// Never return a partial match: a malformed submission is not an Attempt.
export function itemsInOrder(items: OrderItem[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  if (
    items.length !== ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !byId.has(id))
  )
    throw new RangeError("Supply each item id exactly once.");
  return ids.map((id) => byId.get(id)!);
}
