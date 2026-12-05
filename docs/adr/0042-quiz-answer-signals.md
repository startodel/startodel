# 42. Quiz answer signals

## Status

Accepted

## Context

An option index alone gives the same record for a guess and a reasoned choice. Learners also need a way to identify a gap before seeing feedback. Existing clients submit option indices and existing Quiz Attempts may predate question snapshots.

## Decision

Lesson Quizzes, Practice Quizzes and `record_quiz_result` accept either an array of zero-based option indices or an array of response objects in the original order of each Quiz. Every question requires exactly one `choice` or `unknown: true`. A chosen option accepts optional Confidence (`sure` or `unsure`). Either response accepts optional Reasoning in the learner’s own words, up to 500 characters after trimming. An empty string contributes no signal.

For example, `[{"choice": 1, "confidence": "unsure"}, {"unknown": true, "reasoning": "I need an example."}]` stores `[1, null]` in `quiz_attempts.answers`. Each new question snapshot includes the existing Question Hash, prompt, chosen text and correctness, an `unknown` boolean, and any supplied Confidence and Reasoning. “I don’t know” stores JSON null for both chosen text and correctness. Historical rows keep their original fields.

The score counts correct choices out of all questions. Confidence and Reasoning have no effect on correctness. The latest attempt on every Quiz must be fully correct for automatic Mastery 2. Levels 3 and 4 and their evidence remain agent assessments under [ADR 0013](0013-mastery-auto-raise.md).

For a Practice Quiz, a perfect score earns strong. If every response is “I don’t know”, or every chosen option is correct and at least one question is unknown, the Verdict is partial. In every other case, at least half the chosen options correct earns partial and fewer than half earns weak. The ReviewItem and Review result retain the score out of all questions. Apply the existing Review Box and level-one retry rules to the derived Verdict.

## Consequences

The learner can review a gap with the question’s explanation. An agent can close the gap and ask again or address the misconception behind a confident wrong answer. Author Analytics uses separate denominators for choices and gaps. [ADR 0041](0041-author-analytics.md)
