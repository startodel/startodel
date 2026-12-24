# 74. Replay a declared experiment in an editable Code Block

## Status

Proposed

## Context

[Expected Output](0054-runnable-and-annotated-code-blocks.md) checks the original program. A reader can still be asked to edit read-only code, lose an earlier change or compare two identical observations. A translated direction can also change independently of the program.

## Decision

Let the Owner request a fresh, targeted replay through `check_track`. Bind the exact original Lesson revision and Block Hash to ordered quotes in one visible [reading snapshot](0066-lesson-review-view.md). The instruction and the program share a Lesson. Recheck the reading after the runs. Reuse the editor’s effective mode, files, entry point and size limits. Replacements accumulate between runs unless the author explicitly declares a reset. Run the original and up to three changes sequentially through the [Runner](0053-code-runner-service.md), inside the author budget and existing Track deadline.

Report observed stdout or the change in one measured value. Compare printed decimals exactly. Recheck stored Expected Output whenever the original files recur. Require repeated file states to agree on deterministic observations. A variable observation outside the stated condition remains inconclusive. A complete replay must establish the baseline and every declared contrast. Return the evidence to the Owner without saving source variants, changing the Expected Output cache or recording learner activity.

## Consequences

The [author](../agent-guide/07-lessons-and-blocks.md#replay-a-learners-experiment) keeps the recipe with the review and judges whether the edits and claims match the directions. An observed change alone cannot establish its cause. Ordinary checks and background jobs have no recipe and make no claim about experiments. No storage migration, scoring, publication or reader changes are needed. The [HTTP controls](../../apps/web/test/experiment-http.ts) run with scripted Runner replies and can also use a dedicated test Engine with both pinned images.
