# 38. Define Terms in the Lesson that introduces them

## Status

Accepted. Extends [ADR 0008](0008-lesson-blocks.md), [ADR 0014](0014-review-practice-and-ui-answers.md) and [ADR 0026](0026-multilingual-tracks.md).

## Context

A learner meeting «колбэк» may recognise “callback” or an inflected form, yet still need a definition to understand the paragraph. The author knows the meaning intended in this Lesson. The definition needs to travel with its Translation and with a Fork.

## Decision

Store the Lesson glossary in `lessons.terms`, a non-null JSONB array with an empty default. Each Term has a stable `id`, a `term`, optional `aliases` and a short plain-text `definition` of one or two sentences. A Lesson accepts up to 20 Terms, with case-insensitively unique names, up to eight aliases per Term, 80 characters per name or alias and 400 per definition. Term ids follow Block id rules. A new Term may omit its id. On replacement an unchanged name keeps its id. Send the original id when renaming a Term.

Matching uses the normalized name and aliases. Identity across edits and Translations uses the Term id. Store translated names, aliases and definitions in `lesson_translations.terms`, a non-null JSONB object keyed by original Term id with an empty default. Read entries in the original order, fall back to the original for a missing entry and ignore removed Terms. An original glossary edit advances the Lesson revision. Translation status lists missing Term ids and uses the existing Lesson staleness rule. Forks copy both glossaries.

Mark the first whole-word occurrence of each Term or alias in teaching prose, in Lesson order. Match Unicode text case-insensitively and reserve longer spellings first when matches overlap. Equal lengths are resolved in reading order, with glossary order breaking ties for identical aliases. The reader and `check_track` share the Markdown token scan. It covers Theory and Callout text, Code and Comparison explanations, and Link and Video notes, including inline code spans in these Markdown fields. It also scans Diagram captions as plain text. Skip headings, link labels, images, fenced and indented code blocks, code samples, Diagram sources and all Quiz and Exercise fields. An unused Term is an authoring warning.

Term names, aliases and definitions count as taught wording in the Quiz check. When a question needs a new spelling, define the Term in the Lesson glossary or add the spelling to an existing Term’s aliases. [ADR 0025](0025-track-content-checks.md#amendment--quiz-terms-taught-in-the-lesson)

The shared Lesson reader shows a dotted underline on the marked word. Inside an inline code span, the reader wraps only that word in the definition link and keeps the entire span in one code element. The link opens a definition popover on click, tap, Enter or Space. Escape returns focus to the word. The workspace and public pages render the glossary as a definition list before the Lesson end actions. Without JavaScript each marked word links to its entry. The list and the public JSON contain only authored content.

## Consequences

Existing Lessons have an empty glossary. Authors still define a term as they use it and add a glossary entry when first introducing a term of art. Reordering or renaming Terms preserves their Translations when the author retains the ids.

A future reader can look up definitions from earlier Lessons in the same Track by `(lessonId, termId)` without a schema migration. This step is deferred. There is no Topic-level glossary. On-demand explanations from the connected agent belong to [issue 203](https://github.com/startodel/startodel/issues/203).
