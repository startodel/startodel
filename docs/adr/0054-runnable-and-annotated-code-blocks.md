# 54. Runnable and annotated Code Blocks

## Status

Accepted. This decision is not implemented yet. Until the implementing PRs land, the code, the [glossary in `docs/CONTEXT.md`](../CONTEXT.md) and the [agent guide](../agent-guide/README.md) describe current behavior. Each implementing PR adds its terms to the glossary.

## Context

A learner copies a program into a local runtime and looks for its walkthrough in the next Block. A different runtime can change the output. A separate walkthrough forces the learner to match each observation to a line by hand.

## Decision

Add a boolean `runnable` to the Code Block. Omission means false. Runnable Blocks require a `runtime` ID such as `node-26` and may carry an `expectedOutput` string. When the [Runner](0053-code-runner-service.md) supports the example, make it runnable and explain it inside the Block. Omit local setup and run instructions. Configuration, shell commands and snippets awaiting a runtime can stay plain Code Blocks.

The **Run** button sends the learner's editable copy through the app server. An inline output panel shows stdout, stderr, exit status and elapsed time. **Reset** restores the authored code. Edits never change the stored Block. Run requires a Session, including in Public Tracks and translated Lessons. Guests can read the code and explanation.

### Trace the example

Keep the six beats of [ADR 0008](0008-lesson-blocks.md). Present the problem, ask for a prediction on visible code, run the smallest example, trace it, name the idea and offer practice. Keep the practical tip and checkable recap. Moving the trace into the Code Block supersedes the requirement for an immediate Theory Block after every example. Theory names the idea and explains the mental model without retelling each line.

Reuse the optional one-sentence `explanation` as the lead. An annotated Block adds `notes`, an ordered array of 1 to 20 entries, each either `{ line, text }` or `{ from, to, text }`. Use nonempty Markdown of at most 500 characters per note. Validate one-based inclusive anchors against the displayed lines of authored code, excluding a final newline. Require `from <= to`. Keep notes attached to the original when the learner edits a copy.

In [ADR 0025](0025-track-content-checks.md), replace the adjacency test for `code_without_trace` with a warning on runnable examples missing notes. Point to `notes`. A Content Audit still checks whether the trace connects every unfamiliar operation to its effect. Keep `theory_too_short` and `code_explanation_too_short` retired as in [#333](https://github.com/startodel/startodel/pull/333).

### Predict the output

The [think prompt in #202](https://github.com/startodel/startodel/issues/202) becomes an optional `prediction` field on a runnable Code Block. Show the program and ask the learner to commit a short text prediction. Free text avoids suggesting the output order through answer choices. Run executes that exact program, shows actual output beside the prediction and reveals the lead and notes in the same Block. Then allow edits and reruns. Reading can continue at any time.

This prediction is unscored. It writes no Quiz Attempt or Exercise Attempt and changes neither Mastery nor Review. Scored Quiz questions keep their own standalone snippets under [ADR 0027](0027-quiz-question-code.md). Replace a `predict` Exercise used to introduce an example with this interaction when revising the Lesson. Use a [v2 Exercise step](0055-optional-exercise-practice.md) for a prediction the learner wants checked and scheduled. Legacy Exercises keep working until migrated.

### Author validation

When `expectedOutput` is present, the server runs the authored code on the Runner and compares complete stdout to the string exactly, including newlines. Use fixed inputs and omit the field for nondeterministic output such as timestamps or random values. Report a mismatch to the author in the Block edit dry run and as `expected_output_mismatch` in `check_track`. Omit the field and the comparison from learner responses.

## Consequences

Extend the strict Zod schemas in [content.ts](../../packages/core/src/content.ts) and validate every write. Include authored fields in the Block Hash, excluding the Block ID. Translations supply only the title, lead, prediction prompt and note text in source order. Inherit anchors, code, language, `runnable`, `runtime` and `expectedOutput` from the original, as for Exercise `starterCode`. Match notes by position and anchor. If the recorded original Block Hash differs, use the original annotations to avoid pointing to the wrong line. [ADR 0026](0026-multilingual-tracks.md)

Count the lead, prompt and notes as prose in `textChars` and `charCount`. Keep source in `codeChars`. Extend `UiCodeBlock`, its showcase specimen and the MCP Tool descriptions. Add advisory warnings `code_not_runnable_when_runtime_available`, `code_retold_in_following_theory` and `run_instruction_in_prose` alongside `expected_output_mismatch`.

When a feature changes what authors write, update Track authoring in `docs/agent-guide` and the `check_track` warnings in the same PR. Regenerate the guide and skills copies with `pnpm guide:build && pnpm skills:build`. This is required for every PR changing Block or Exercise fields, MCP Tools or learner-visible behavior.
