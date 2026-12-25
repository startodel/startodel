import { mcpCapabilities } from "../packages/core/src/mcp-scope.ts";
import { CompileErrorCodes, createParser } from "@intlify/message-compiler";
import { globSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { colorGroups } from "../apps/web/app/components/showcase/colour-groups.ts";

function flatten(messages, prefix = "", result = new Map()) {
  for (const [name, value] of Object.entries(messages)) {
    const key = prefix + name;
    if (value && typeof value === "object" && !Array.isArray(value))
      flatten(value, key + ".", result);
    else result.set(key, value);
  }
  return result;
}

export function checkMessages(ru, en, references, { allowUnused = false } = {}) {
  const locales = { ru: flatten(ru), en: flatten(en) };
  const keys = new Set([...locales.ru.keys(), ...locales.en.keys()]);
  const used = new Set(references);
  const errors = [];
  for (const key of keys) {
    for (const [lang, messages] of Object.entries(locales)) {
      const message = messages.get(key);
      if (!messages.has(key)) errors.push(lang + ": missing " + key);
      else if (typeof message !== "string" || !message.trim()) errors.push(lang + ": empty " + key);
      else if (message.includes("@")) {
        let invalidLink = false;
        createParser({
          onError(error) {
            if (
              error.code === CompileErrorCodes.INVALID_LINKED_FORMAT ||
              error.code === CompileErrorCodes.UNEXPECTED_EMPTY_LINKED_KEY
            )
              invalidLink = true;
          },
        }).parse(message);
        if (invalidLink)
          errors.push(lang + ": bare @ in " + key + " (write {'@'} for a literal @)");
      }
    }
    if (!allowUnused && !used.has(key)) errors.push("unused key " + key);
  }
  for (const key of used) if (!keys.has(key)) errors.push("unknown key " + key);
  return errors;
}

// Runtime enums used by the learner UI. Enumerating values also catches missing translations.
const masteryLevels = ["0", "1", "2", "3", "4"];
const visibility = ["private", "invite", "public"];
const families = {
  "oauth.access.": ["full", ...mcpCapabilities],
  "oauth.operation.": mcpCapabilities,
  "resetTrack.counts.": [
    "reads",
    "lessonQuizzes",
    "practiceQuizzes",
    "reasks",
    "exercises",
    "mastery",
    "unlocks",
    "scheduledReviews",
    "reviewResults",
    "grills",
    "questions",
  ],
  "home.": ["photo", "typescript", "english", "history"].flatMap((subject) =>
    [
      "first",
      "second",
      "topic",
      "fourth",
      "next",
      "lesson",
      "theory",
      "left",
      "right",
      "prompt",
      "a",
      "b",
      "c",
      "explanation",
    ].map((key) => subject + "." + key),
  ),
  "showcase.colourGroups.": colorGroups.flatMap(({ id }) => [id + ".title", id + ".note"]),
  "showcase.palette.": colorGroups.flatMap(({ tokens }) => tokens),
  "access.": [...visibility, "gated"],
  "visibility.hints.": visibility,
  "invite.": ["unused", "redeemed", "revoked"],
  "audit.axes.": ["accuracy", "clarity", "practice", "pacing", "style"],
  "audit.level.": ["unchecked", "green", "yellow", "red"],
  "audit.category.": ["facts", "code", "fluff", "gaps", "clarity"],
  "visibility.issues.": [
    "invite_needs_lesson",
    "audit_unchecked",
    "audit_yellow",
    "audit_red",
    "exercise_audit_unchecked",
    "exercise_audit_yellow",
    "exercise_audit_red",
    "public_slug_conflict",
    "cycle",
    "unknown_slug",
    "topic_without_lessons",
    "lesson_without_blocks",
    "quiz_empty",
    "quiz_too_few_options",
    "quiz_correct_index",
    "quiz_duplicate_options",
    "quiz_invalid_text",
    "quiz_option_position_reference",
    "quiz_term_not_taught",
    "invalid_content",
  ],
  "indexPrefix.": ["topic", "lesson", "block", "question"],
  "mastery.level": masteryLevels,
  "mastery.evidence": masteryLevels,
  "verdict.": ["strong", "partial", "weak"],
  "callout.": ["gotcha", "production", "tip"],
  "block.": [
    "theory",
    "code",
    "comparison",
    "diagram",
    "board",
    "callout",
    "link",
    "video",
    "quiz",
    "exercise",
  ],
  "topicState.": ["complete", "ready", "blocked"],
};
// Most showcase screens still use English sample copy. Check their catalog references too.
const showcase = [
  "apps/web/app/pages/design/",
  "apps/web/app/pages/design.vue",
  "apps/web/app/components/showcase/",
];
function inspect(options) {
  const load = (lang) =>
    JSON.parse(readFileSync("apps/web/i18n/locales/" + lang + ".json", "utf8"));
  const errors = [];
  const references = [];
  const web = createRequire(new URL("../apps/web/package.json", import.meta.url));
  const compiler = createRequire(web.resolve("@nuxtjs/i18n/package.json"))("@vue/compiler-sfc");
  for (const file of globSync("apps/web/{app,shared,server}/**/*.{vue,ts}")) {
    const reference = showcase.some((path) => file.startsWith(path));
    const progressSpecimen = file === "apps/web/app/components/showcase/screens/Progress.vue";
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/(?:\b(?:t|translate)\(\s*|\bkeypath=)(["'])([^"'\n]*)\1/g))
      references.push(match[2]);
    for (const match of source.matchAll(/\bt\(\s*`([\w.]+)\$\{/g)) {
      const values = families[match[1]];
      if (!values) errors.push(file + ": undocumented dynamic key " + match[1]);
      else for (const value of values) references.push(match[1] + value);
    }
    if (!file.endsWith(".vue") || (reference && !progressSpecimen)) continue;
    function visit(node) {
      if (
        node.type === 2 &&
        /\p{L}/u.test(node.content) &&
        !["S", "Startodel", "startodel", "Authorization:"].includes(node.content.trim())
      ) {
        errors.push(
          file + ":" + node.loc.start.line + ": untranslated text " + node.content.trim(),
        );
      }
      for (const prop of node.props ?? []) {
        if (
          prop.type === 6 &&
          ["aria-label", "title", "placeholder", "alt"].includes(prop.name) &&
          prop.value?.content.trim()
        ) {
          errors.push(file + ":" + prop.loc.start.line + ": untranslated " + prop.name);
        }
      }
      for (const child of node.children ?? []) visit(child);
    }
    const template = compiler.parse(source, { filename: file }).descriptor.template;
    if (template?.ast) visit(template.ast);
  }
  return [...errors, ...checkMessages(load("ru"), load("en"), references, options)];
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const errors = inspect({ allowUnused: process.argv.includes("--allow-unused") });
  if (errors.length) {
    console.error(errors.join("\n"));
    process.exitCode = 1;
  }
}
