# 25. Content checks before publishing a Track

## Status

Accepted. Extends [ADR 0023](0023-track-graph-checks.md). The Topic Lesson-count warning is an amendment below.

## Context

`check_track` reported Track Graph structure only. A Track could still be published with a Topic that has no Lessons, a Lesson that has no Blocks, or a Quiz whose `correctIndex` or options would not teach the question. Filling one Track also put a whole Topic into a single Lesson, and several Quiz answers landed on the same option. The Lesson schema already rejects some of those Quiz shapes on write. Rows saved earlier, and duplicate options, which the schema allows, still need a read-time check. Publishing has to use that same check. A Track that is already public stays public.

## Decision

`checkTrack` in `@startodel/core` runs `checkTrackGraph` and then checks the Track's Lessons and description. `check_track` returns one `issues` list. Each issue has `code`, `severity`, `slugs`, a short English `message`, and `topicId` and `lessonId` when a Topic or Lesson is the subject. `ok` is false when any issue is an error. Warnings leave `ok` true.

Content errors are a Topic with no Lessons, a Lesson with no Blocks, and a Quiz question with a missing or out-of-range `correctIndex`, fewer than two options, or duplicate options. Content warnings are correct answers skewed to one `correctIndex` inside a Lesson and across the Track, a Lesson with Blocks and no Quiz, a Lesson over the recommended size, and an empty or very short Track description. Skew starts at four in-range answers when one index holds at least three quarters of them. Size limits and the description minimum are named constants in `@startodel/core`: 12 Blocks, 6,000 characters of learner-facing text, 6,000 characters of code, 3 Code Blocks, and 40 characters of description.

The same constants describe authoring. One Lesson teaches one concept and takes about 5–10 minutes. A Lesson has 2 to 4 Quiz questions. `create_lesson` and `update_lesson` append non-blocking size warnings when a saved Lesson exceeds the Block count, text length, code length or Code Block count. The Lesson is still stored. A Block edit can pass `failOnWarning` to reject growth beyond a size limit, as [ADR 0024](0024-lesson-block-edits.md) describes. The default still saves and warns. The check reads the stored Blocks array, including a Block id assigned by [ADR 0024](0024-lesson-block-edits.md). A question-level Quiz issue carries `lessonId`, `blockId`, zero-based `questionIndex`, and `patchPath` for `edit_lesson_blocks`. An option-specific issue also carries zero-based `optionIndex`. A duplicate prompt points to the later occurrence. An empty Quiz points to `questions` and omits the question index. Human messages number questions from one.

## Amendment — Prose and code are counted separately

`textChars` is the learner-facing prose in one Lesson. `codeChars` counts Code Block `code` (including comments), Exercise `starterCode` and `solution`, and Comparison `before` and `after` for code languages. The recommended maximum for each is 6,000 characters: `MAX_LESSON_TEXT_LENGTH` and `MAX_LESSON_CODE_LENGTH`. `charCount` on a Lesson summary equals `textChars`.

Block titles and explanations, Exercise prompts and hints, both sides of a Comparison with `language: "text"`, diagram `source` and Markdown fences inside prose count toward `textChars`. Only Blocks of type `code` count toward the three-Code-Block limit.

`lesson_text_too_long` warns when prose exceeds 6,000 characters. `lesson_code_too_long` warns when code exceeds 6,000 characters. Either warning leaves `ok` true. `failOnWarning` rejects a dry run or write when either count grows and ends above its limit, using that warning text. A Lesson can carry a long commented example without spending the prose limit, and a long explanation still spends the prose limit.

Making a Track public runs `checkTrack` on the stored graph, Lessons and description. The Session handler and `set_track_visibility` share one database transaction that locks the Track, its memberships, member Topics and their Lessons through validation and the visibility change. Both refuse the change when `ok` is false and return the error messages. Warnings do not block. A Track that is already public is left public, including when `set_track_visibility` is called again with `visibility: "public"` as in [ADR 0045](0045-author-mode.md). The check does not judge whether a prerequisite or a sentence is the right one.

## Consequences

Call `check_track` after building or editing a Track, and again before publishing. During the roadmap, Topics with no Lessons are expected errors until Lessons are written. Fix every error before publishing. Fix every warning or justify it. Graph cycles are still rejected on write by [ADR 0023](0023-track-graph-checks.md). Tools return English issue messages. The Session API also returns issue codes and parameters, which the publishing dialog formats in the active interface language.

## Amendment — Topic Lesson count

`TOPIC_LESSON_COUNT` in `@startodel/core` is the recommended range, 2–6 Lessons per Topic. In the roadmap, plan 3–6 observable objectives per Topic (verb + object) and group related objectives into Lessons. Each objective needs teaching, an example, practice and a Quiz. The four-Lesson stream roles Topic compressed role selection, creating a source, handling callbacks, distinguishing modes and limiting a buffer. Allowing six gives an objective its own Lesson when a larger cluster would crowd out its trace or practice. `check_track` adds a warning `topic_lesson_count` when a Topic has at least one Lesson and that count is outside the range. The message names the Topic slug, the count and the range, and the issue carries `topicId`. A Topic with no Lessons keeps the error `topic_without_lessons` and does not also receive this warning. The warning leaves `ok` true. `set_track_visibility` and the HTTP publish handler still block only on errors, so this warning does not block publishing.

## Amendment — Quiz quality warnings

`check_track` adds non-blocking warnings for Quiz answers a learner can guess without reading the Lesson. `ok` stays true when these are the only issues. Publishing still blocks only on errors.

`quiz_correct_longer` warns when the correct option, after trimming, is strictly longer than 1.3 times the average trimmed distractor and at least 15 characters longer than that average. At least one trimmed option must reach 30 characters. The message names the Lesson, Block, question number and both lengths.

`answer_skew_track` still warns when at least 4 in-range answers put at least three quarters on one `correctIndex`. It also warns when at least 10 in-range answers put more than 40% on one index and that share beats an even split of the widest question in the count. A two-option Quiz is even at one half, so a fair split does not warn. `answer_skew_lesson` stays at three quarters of at least 4 answers.

`quiz_duplicate_question` warns when a question prompt matches, or nearly matches, a prompt in another Lesson. Text is compared after Unicode normalization, lowercasing, and replacing punctuation with spaces. An exact match warns at any non-empty length. A near match warns when both prompts have at least 24 characters and their character-bigram Dice coefficient is at least 0.9. The message names both Lessons, Blocks and question numbers. Repeating a prompt inside one Lesson does not warn.

Duplicate options inside one question stay the error `quiz_duplicate_options`. That error already names the Lesson, Block and question, and it still blocks publishing. The thresholds are named constants in `@startodel/core`.

## Amendment — Standalone Practice Quiz questions

A Practice Quiz shuffles a Topic’s questions and shows each one without the surrounding Lesson. For a question without a nonempty `code.source`, `quiz_question_needs_code` checks the Quiz position and the question wording. It warns if the Quiz immediately follows a Code Block or Comparison Block, or if the prompt, a Question Variant or an option refers to a surrounding example in English or Russian. For JavaScript and TypeScript examples, including JSX and TSX, it also warns if the prompt, a Question Variant or an option names a top-level declaration from an earlier Code Block or either side of an earlier Comparison Block in the same Lesson. The check matches whole, case-sensitive names from `const`, `let` and `var` bindings (including destructuring), function declarations and class declarations. It skips single letters. For other languages, only the Quiz position and references to a surrounding example can trigger the warning. A Question Variant inherits the question’s snippet unless it supplies its own. The check skips a Question Variant prompt shown with a nonempty snippet. It reports one warning per question at `questions[i].code`. The author can attach the snippet or rewrite the question to stand alone. This warning leaves `ok` true and allows publishing.

## Amendment — Quiz terms taught in the Lesson

Use the Lesson’s own wording in every Quiz prompt, option and authored Question Variant. If a Lesson teaches “network socket”, keep that phrase in the Quiz. Introduce “TCP socket” in the Lesson or its glossary before asking about it.

`check_track` compares the original wording against the current Lesson, earlier Lessons by position in the same Topic, and every Lesson of its direct and transitive prerequisite Topics inside the Track. As in the graph check, proposed TopicEdges between member Topics count for the dry run. Track order alone does not establish a prerequisite. It reads Block titles, rendered teaching prose, Code and Comparison examples, Exercise prompts, hints, starter code and solutions, Diagram captions and labels, resource notes, and glossary names, aliases and definitions. The shared Markdown parser supplies visible text, including headings, link labels and code spans or fences. Words in the Diagram source after its header, excluding comment lines, approximate the labels. Quiz prompts, options, feedback and Translations stay outside the teaching vocabulary.

A question can introduce a spelling through the snippet it displays. A Question Variant inherits omitted fields. A shared option must make sense with every snippet it can accompany. Snippets on other questions in the same Lesson also supply spellings. Snippets do not teach terms to other Lessons or Topics.

The comparison uses Unicode words containing a letter. A word is distinctive when it has at least two uppercase letters and no lowercase letters, an internal case change characteristic of an identifier, an underscore, a dotted path, a digit, or an immediately following opening parenthesis. Inline code marks words as distinctive when it parses as JavaScript. If the parse tree contains an error, the whole span contributes no words. This skips output such as `xy done` and shell commands such as `node main.mjs`. A standalone dotted file name with a recognized extension, such as `main.mjs` or `sample.json`, also contributes no words. In JavaScript examples the check skips string literals, syntax keywords and references to names declared in the same prompt or option, including function parameters and destructuring bindings. A keyword that parses on its own, such as `return`, still counts as a term. An option can also use a binding introduced by every prompt it can accompany. External names and members such as `process.memoryUsage` and `setEncoding` are still checked. Route paths such as `/report` supply their own names. In prose, lowercase single letters separated and followed by periods form a common abbreviation such as “e.g.” and are skipped. A single initial capital is too common in ordinary prose and some languages capitalize common nouns mid-sentence. Matching uses Unicode NFC and lowercasing and folds a trailing Latin plural `s` on all-letter Latin words. It uses no dictionary or stemming. This is a best-effort wording check. It can miss a synonym made entirely of ordinary words, and typography alone cannot establish that the learner understands a concept.

`quiz_term_not_taught` reports one warning per question with the first five distinct unmatched spellings and the first field containing each. The issue’s `patchPath` and optional `optionIndex` locate the first edit. Human-readable question, variant and option numbers start at one. Use the wording already taught, teach the term first, or define it in the Lesson glossary. Warnings leave `ok` true and the publish dialog shows them before publication. Like the other Quiz quality warnings, this runs during Track checks. Lesson writes and the size limits enforced by `failOnWarning` follow [ADR 0024](0024-lesson-block-edits.md).

## Amendment — Option references

`quiz_option_position_reference` warns once per prompt, Question Variant prompt, option text, option feedback or explanation that refers to an option by label or position. The warning carries the exact `patchPath`, the option index when applicable and the language for a Translation. Labels and phrases such as “answer C”, “второй вариант” and “the last option” can identify a different answer in Practice. Inline code and fenced examples are skipped. Publishing can proceed with the warning.

## Amendment — Lesson comprehensibility

The 2–6 Lesson range gives each objective room for an example and practice. Check how that space is used in the original Lessons. Each warning leaves `ok` true and allows publishing. A Block issue carries its Topic, Lesson and Block ids. A field issue also carries its Block patch path. A missing Trace identifies the Code Block after which to insert the Theory Block.

- `theory_too_short` flags fewer than 40 words in a Theory Block, except the Lesson’s last Theory Block and Blocks consisting entirely of Markdown bullet lists. The floor applies to every audience.
- `code_without_trace` flags any Code Block without an immediately following Theory Block. When that Theory Block exists and the code has at least six nonempty lines, `code_explanation_too_short` flags a walkthrough below the word target. Count words in the caption and walkthrough together. The target is six words per nonempty line, capped at 110. Keep the caption short and expand the walkthrough. Adjacency alone cannot establish whether the walkthrough explains those lines.
- `block_too_many_new_terms` flags more than two distinct new spellings in Theory or Callout prose or a Code explanation. Use the Quiz wording rules, folding case and simple Latin plurals. Ignore file names and the Lesson’s top-level JavaScript and TypeScript declarations, including member access on those local names. Code source supplies vocabulary for later Blocks. Only teaching prose can itself trigger the warning, since an example may need several API calls to demonstrate one idea. Earlier Blocks, earlier Lessons of the Topic and Lessons of transitive prerequisite Topics supply vocabulary. A glossary entry supplies its name and aliases after its first occurrence in the reader’s teaching prose. Exercise solutions behind the reveal action, glossary definitions and unused entries supply no teaching vocabulary for this check.
- `teaching_forward_reference` flags a Russian or English phrase that promises a later explanation in a Theory Block, Callout or Code explanation. Report once per field. Skip the closing recap and code samples. A statement about when a callback runs is ordinary teaching text.
- `topic_without_exercise` and `topic_without_diagram` each report once for a Topic with Lessons. `track_without_links` reports once for a Track with Lessons and no Link Block. Use the existing warning severity for Diagrams. The MCP contract exposes two severities and the publish dialog presents advisories at a single warning level.
- `lesson_too_short` flags a nonempty Lesson below the five-minute lower bound of `LESSON_TARGET_MINUTES`. Use the reader’s `lessonEffort` estimate. It budgets 200 words per minute, one minute per Code or Comparison Block and Quiz question, and three minutes per Exercise, rounded up.

A beginner-specific production or gotcha Callout check remains deferred. The Track Audience describes learners in prose.

## Amendment — Plain-text Topic summaries

Write the Topic summary as one short plain-text sentence naming the problem the Topic solves or its core mental model. Use no Markdown, lists or line breaks. Leave out Lesson outlines and openings such as “you will understand”, “you will learn” or “you will be able to”. `topic_summary_not_plain_text` warns once per Topic when its nonblank original summary contains a carriage return or newline, or starts with a list or heading marker after leading whitespace. This also applies to Topics with no Lessons.

## Amendment — Track Audience and Topic Objectives

In `objectives`, give 3–6 distinct, verifiable outcomes the learner can demonstrate after the Topic, one plain-text action per item, without repeating the summary. Once a Track has a Lesson, `track_audience_missing` warns when the original `audience` is blank. `topic_objectives_missing` warns once for each Topic with Lessons and an empty `objectives` list. For a nonempty list, `topic_objectives_count` warns outside the recommended 3–6 items. `topic_objective_not_plain_text` warns once per Topic if an item begins with the same list or heading marker checked in summaries. These warnings are advisory, including for publishing.
