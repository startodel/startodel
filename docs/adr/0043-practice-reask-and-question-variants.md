# 43. Practice Re-asks and Question Variants

## Status

Accepted

## Context

A learner who has just seen the correct option can often recognize the same wording. A later example can show whether they have recovered the idea. Authors need to distinguish that recovery from the learner’s first response.

## Decision

A Practice Quiz starts with the existing shuffled questions and option orders. Present one question at a time. After a choice or “I don’t know”, check the response against the Owner’s Quiz and reveal the correct option and explanation. Next advances the queue. Insert a missed question after two other queued questions, or at the end when fewer remain. Each original question gets at most one Re-ask, including when its last response is another miss. Count extra turns in the progress indicator.

A question may have up to three authored Question Variants, each overriding its prompt, code snippet or both. Every effective wording must be distinct. All share the options, each option’s feedback, the correct index and the explanation. A Re-ask uses the same shuffled option order as the first turn and checks its own selected option. For a Re-ask pick an unused authored wording if available, otherwise use the original. Translation overlays match the source wording at each variant position and inherit the original snippet. [ADR 0026](0026-multilingual-tracks.md#amendment--source-alignment-for-quiz-translations) Lesson Quizzes present the primary wording one question at a time in authored order. Their checks reveal feedback, and only the final submission records an attempt. Re-asks and Question Variants are exclusive to Practice. Public previews show the primary wording and authored options. The Owner’s authoring Tools expose all wordings.

The Quiz wording check includes each authored prompt and its effective snippet. [ADR 0025](0025-track-content-checks.md#amendment--quiz-terms-taught-in-the-lesson)

The answer check reads a consistent snapshot and records nothing. Checks and final submissions validate the Practice revision, including the presented Lesson Translation versions. Final submission revalidates the original questions, options, variant indices and eligibility for each Re-ask, then records all attempts and the Review in one transaction. Score, Verdict, automatic Mastery and Review scheduling use first responses under [ADR 0014](0014-review-practice-and-ui-answers.md), [ADR 0036](0036-review-level-one-topics.md) and [ADR 0042](0042-quiz-answer-signals.md).

Keep one `quiz_attempts` row per Quiz. Store extra responses in `quiz_reasks` with the Owner and attempt, question index, variant index (null for original wording), position within the Quiz’s Re-asks, choice (null for a gap), optional Confidence, correctness and creation time. The parent attempt supplies the Answer Source and original question snapshot. A composite foreign key enforces ownership and cascades deletions. The question and order are each unique within an attempt. Historical attempts need no backfill.

## Consequences

The existing Question Hash uses the original prompt, code language and source, ordered options and correct index. Adding, editing or removing variants preserves every stored hash. Author Analytics groups Re-asks under the parent question and reports correct Re-asks out of all matching Re-asks. First-attempt rates keep their original denominators. [ADR 0041](0041-author-analytics.md)

The result screen shows the first-answer score and each Re-ask outcome. A learner can recover every missed question and still receive a partial or weak Verdict for this Review.
