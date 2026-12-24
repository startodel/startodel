# 8. Lesson Blocks and content storage

## Status

Accepted. [ADR 0021](0021-comparison-and-diagram-blocks.md) adds Comparison and Diagram Blocks. [ADR 0024](0024-lesson-block-edits.md) assigns a missing Block id and adds Block-level writes. [ADR 0054](0054-runnable-and-annotated-code-blocks.md) moves prediction and trace into runnable Code Blocks and [ADR 0055](0055-optional-exercise-practice.md) adds Exercise v2, makes Exercises optional per Topic and retires `requiredForPracticeCompletion`. [ADR 0056](0056-track-exercises.md) and [#423](https://github.com/startodel/startodel/issues/423) retire the Lesson Exercise Block and the warning `exercise_solution_without_code`.

[Board Blocks](0073-board-publications.md#lesson-blocks) pin published Board versions.

## Context

A Lesson can interleave prose, examples, external resources and practice. Recording an attempt requires a reference that survives reordering.

## Decision

Store full Lesson content as an ordered JSONB array of Theory, Code, Callout, Link, Video, Quiz and Exercise Blocks. **Historical ([ADR 0056](0056-track-exercises.md), [#423](https://github.com/startodel/startodel/issues/423)).** The Exercise Block type is retired. Practice is a Track Exercise created with `create_track_exercise`. Keep documentation and YouTube videos as links. Each Block carries a type and a stable ID unique in the Lesson. Validate writes with the shared Zod discriminated union and LessonBlocks schema in the framework-free core package.

Each authored Quiz option stores its `text` and optional single-line inline `feedback` together. On Lesson and Translation writes, a plain string option is shorthand for an object with only `text`. Moving an option moves its feedback in the same edit, and every Question Variant shares those options. A parallel feedback array would need a separate edit to preserve that association. `correctIndex` and Quiz Attempts still address authored indices. The question’s `explanation` summarizes why the correct answer is right.

**Historical ([ADR 0056](0056-track-exercises.md), [#423](https://github.com/startodel/startodel/issues/423)).** The Exercise Block rules below, including `requiredForPracticeCompletion` and `exercise_solution_without_code`, describe a retired Block type. That warning is removed. Read attempts with `list_exercise_attempts`.

An Exercise uses Markdown for its `prompt`, `hints` and `solution`. The learner can reveal the solution after trying the Exercise. Put solution code in a fenced block with a language. Supply `starterCode` as raw source without a Markdown fence.

An Exercise may carry the boolean `requiredForPracticeCompletion`. It belongs to the original Block, contributes to its Block Hash and stays visible when the solution is hidden. A Translation can omit the field or repeat its exact value. Under [ADR 0055](0055-optional-exercise-practice.md), the reader ignores this legacy field when determining completion.

For a `write` Exercise (the default kind) with a programming `language`, Lesson writes and dry runs warn when the solution lacks nonempty fenced code. The warning identifies the Block’s `solution` field and allows the write. It uses the same rule and message as `exercise_solution_without_code` in `check_track`. See [Block-level Lesson edits](0024-lesson-block-edits.md) and [Track content checks](0025-track-content-checks.md).

## Consequences

A Lesson can be read or replaced in one operation. Reordering preserves Block identity. A Quiz Attempt records the chosen indices, Answer Source and score computed against the stored Quiz at submission time. Free-text Exercises are assessed by the User's external agent.

## Amendment — Lesson authoring contract

The [six beats](../agent-guide/07-lessons-and-blocks.md#lesson-contract) are the learner’s problem, a question about what they expect and why, the smallest useful example, its trace, the name for the idea and practice. For a passage or calculation, trace the evidence or reasoning. For a program with surprising output, ask for an unscored Prediction on the visible runnable example. Trace the example inside the Code Block as specified in [ADR 0054](0054-runnable-and-annotated-code-blocks.md). Use its optional `explanation` as a one-sentence lead. Anchor Code Notes to the operations they explain. Theory names the idea and explains the mental model without retelling the lines. Practice ends with a practical tip; when it already gives the learner an action they can use in a different case, no additional Theory Block is needed. Practice can include a separate Track Exercise. Use `explain` for a written answer assessed against a rubric. Keep `predict` for program output. These are authoring rules for the existing Block types.
