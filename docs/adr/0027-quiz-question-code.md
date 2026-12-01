# 27. Store code on the Quiz question that displays it

## Status

Accepted.

## Context

A prediction question needs its example when it appears on its own in a Practice Quiz. Fences embedded in a prompt lose their layout in the inline text renderer.

## Decision

A Quiz question may contain `code: { language, source }`. Both fields use the same validation as the language and source of a Code Block. Lesson, public and Practice Quiz readers display the prompt, the shared Code Block viewer and then the options, including after submission. Prompts and options support inline code delimited by single backticks. Writes reject triple backticks in either field and line breaks in options.

## Consequences

The source contributes to `codeChars` and is searchable at `questions[i].code.source`. The parent remains one Quiz Block. Duplicate-question checks compare prompts that use the same snippet, so two different programs can both ask “What will this print?”. Translations supply question prose and inherit the original snippet. Existing content can be repaired using the Lesson id, Block id and patch path returned by `check_track`. The JSONB storage introduced in [ADR 0008](0008-lesson-blocks.md) already supports the optional field.
