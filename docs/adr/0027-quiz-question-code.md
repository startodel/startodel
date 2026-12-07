# 27. Store code on the Quiz question that displays it

## Status

Accepted.

## Context

A prediction question needs its example when it appears on its own in a Practice Quiz. Fences embedded in a prompt lose their layout in the inline text renderer.

## Decision

A Quiz question may contain `code: { language, source }`. Both fields use the same validation as the language and source of a Code Block. Lesson, public and Practice Quiz readers display the prompt, the shared Code Block viewer and then the options, including after submission. Prompts and options are single-line inline text. Authors can emphasize a negation with `**bold**`, use `*italic*` or `_italic_`, and enclose a short code span in single backticks. Inside a code span, markup is literal. The renderer escapes author HTML. Lesson writes, Block edits, Forks and Translations reject links, images, list markers at the beginning of a line, headings, blockquotes, HTML tags, fences and line breaks in either field.

## Consequences

The source contributes to `codeChars` and is searchable at `questions[i].code.source`. The parent remains one Quiz Block. Duplicate-question checks compare prompts that use the same snippet, so two different programs can both ask “What will this print?”. Translations supply question prose and inherit the original snippet. The same rule applies to each Question Variant, using the primary snippet when the original variant omits code. For a stored violation, `check_track` reports `quiz_invalid_text` with the same Lesson id, Block id, zero-based question and optional option index, and patch path as a rejected write. The JSONB storage introduced in [ADR 0008](0008-lesson-blocks.md) already supports the optional field.

For a question that may rely on another Block, `check_track` reports the non-blocking `quiz_question_needs_code` warning described in [ADR 0025](0025-track-content-checks.md#amendment--standalone-practice-quiz-questions).
