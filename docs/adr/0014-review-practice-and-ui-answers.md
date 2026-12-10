# 14. Practice Quiz scoring and UI Grill answers

## Status

Accepted. [ADR 0036](0036-review-level-one-topics.md) sets the retry interval for a partial or weak Practice Quiz at Mastery level 1. [ADR 0042](0042-quiz-answer-signals.md) defines how gaps contribute to the Practice Quiz Verdict.

## Context

A learner can revisit a scheduled Topic and answer Grill Questions in a Session. The external agent already authors Lessons and assesses free-text answers.

## Decision

A Practice Quiz includes every Quiz question in the ReviewItem's Topic. Shuffle questions across the Topic. [ADR 0042](0042-quiz-answer-signals.md) defines option order in the Practice Quiz. Count each question once across Lessons and Blocks. All first responses correct gives a strong Verdict. Gaps alone or with only correct choices give partial. When a choice is wrong, at least half of choices correct gives partial and fewer gives weak. A Topic needs at least one Quiz to use this workflow. For other Topics the learner asks their external agent to conduct the review.

Score against the stored Quizzes and record the UI Quiz Attempts, resulting Mastery and one ReviewItem update in one transaction. Apply the existing Mastery and Review Box rules. A revision identifies the presented Lessons and review. An edit or a completed review invalidates the revision and requires a fresh submission.

The UI accepts the first answer to an unanswered Grill Question in an open GrillSession. A saved answer is read-only in the UI. A repeat submission, a judged question or a finished session returns 409. Both interfaces preserve judged answers. Only the external agent adds questions and assesses free text. It can judge an existing answer after the session finishes.

Both Lesson and Practice Quizzes present one question at a time. Checking an answer reveals its correct option, the selected option’s feedback when present, and the question explanation before the learner continues. In Practice, a missed question receives one delayed Re-ask. Only first responses determine the attempt and Review outcome. [ADR 0043](0043-practice-reask-and-question-variants.md)

## Consequences

The Lesson and Practice Quiz responses expose prompts and options before submission. The Owner receives feedback when checking an answer. The final submission records the complete Quiz and returns feedback for every question. An Exercise solution is fetched when the learner opens it. Quiz-based reviews and agent-led reviews use the same Review Box schedule. [ADR 0009](0009-mastery-and-leitner-reviews.md) · [ADR 0010](0010-grill-sessions.md) · [ADR 0013](0013-mastery-auto-raise.md)

[ADR 0031](0031-exercise-attempts-and-review-enrollment.md) extends this decision with saved Exercise Attempts, self-assessment and automatic review enrollment.
