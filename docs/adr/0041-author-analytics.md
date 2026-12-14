# 41. Author Analytics for direct Forks

## Status

Accepted. [ADR 0044](0044-enrollment-replaces-fork.md) supersedes the direct-Fork scope and Lesson edit history. Each Enrollment contributes one learner, including those who left. Author Analytics shows their leave date and retains their results. Learner detail uses the Enrollment ID. The Question Hash rules still apply. [ADR 0055](0055-optional-exercise-practice.md) distinguishes server-verified results, retires verified practice totals and supersedes the Exercise-only Mastery rule cited in the Lesson breakdown.

## Context

An author can see that people forked a Public Track. To improve its Lessons, the author needs to see where learners stop, what they chose and how they changed the material. Topics belong to each Owner’s Topic Catalog and may be reused across Tracks. Quiz questions have positions within Blocks and can change after a submission.

## Decision

Creating a Fork grants the source Track Owner access to Author Analytics for that copy, including private and existing Forks. Only an original Track can be forked. Either surviving Forked From marker identifies a Fork, even after its source disappears. Existing second-generation Forks retain their content.

Both the Session and the read-only MCP Tool use the authenticated Owner’s reader. Within one consistent snapshot it verifies ownership of an original Track and selects other Owners’ Tracks that reference that exact Track as their source. It projects the public handle, avatar and Fork date. The author sees progress and activity for the copy, Quiz answers and context, Exercise answers and self-assessments, Grill and Review results, and Lesson edits. Profile answers, notes, email and provider identities stay outside the projection. Unpublishing either Track does not revoke this relationship.

Each direct Fork contributes one learner. Any recorded learning activity starts a Topic and the Fork. Activity includes Lesson reads, Quiz and Exercise Attempts, Topic opens, earned Mastery, Grill answers or judgments and Review results. Seven- and thirty-day counts use rolling intervals. A finished Fork satisfies the existing Track completion rule. Topic reach follows source order and maps the copy’s attached Topics by slug, as Fork creation does. Mastery distributions use current levels, including zero, and the lower middle observed level for an even population. Exercise completion counts copied Exercise Blocks with a saved attempt.

Use fork_lesson_sources to identify copied Lessons. Compare title, summary, Terms and ordered Blocks with the current source Lesson. Show a newly created Lesson in the copy against an empty original. A reused Topic can bring pre-existing personal Lessons into a Fork. Their text and earlier answers are outside the edit history. A Fork with no mapping contributes summary and Topic reach only.

The Question Hash is lowercase hexadecimal SHA-256 over UTF-8 bytes of PostgreSQL’s JSONB text serialization of the ordered array `[prompt, code.language, code.source, options, correctIndex]`. Each absent code field is JSON null. Preserve strings, whitespace inside strings and option order. Block title, question explanation and option feedback are outside the hash.

The immutable SQL function `quiz_question_hash(jsonb)` supplies the migration backfill, Quiz Attempt snapshots, Author Analytics comparisons and source hashes for public Lesson previews. The TypeScript function `quizQuestionHash` in `@startodel/core` computes the same value for matching saved Quiz results to current questions. It also supplies the base signature for [Translation source alignment](0026-multilingual-tracks.md#amendment--source-alignment-for-quiz-translations). The [migration test](../../packages/db/test/migrations.test.ts) compares both implementations on the same questions, including one without code and one with Unicode, quotes and a multiline snippet.

Use the original-language Quiz Block that grades the submission. Save the hash, prompt, chosen option text and correctness per question at submission so later edits cannot relabel an answer.

Group attempts by direct Fork, mapped source Lesson, Block ID and zero-based question index. Rank by submission time and then attempt ID across Lesson and Practice. Include the first response in accuracy and wrong-option frequency only if its Question Hash matches the current source question. Ties for most frequent wrong option use the lower option index. Count each mismatching response as outdated, including responses to removed questions. A retry never substitutes for the first answer.

[ADR 0042](0042-quiz-answer-signals.md) extends each new snapshot with an explicit gap (“I don’t know”) or a chosen option with optional Confidence. An explicit gap retains its Question Hash. Calculate accuracy and most-chosen wrong option from matching first attempts with a choice. Divide gaps by all matching first attempts for the don’t-know rate. Divide incorrect choices marked `sure` by all matching first attempts with a choice for the confident-wrong rate. A missing Confidence still contributes a choice to that denominator. Track totals pool counts across questions before division. A zero denominator yields a null rate.

After Topic drop-offs, show questions with any first-attempt error, a don’t-know rate of at least 25%, or a confident-wrong rate of at least 25%. A quarter flags a recurring signal even when the remaining choices are correct. Sort these questions by the larger of the error rate among choices and the don’t-know rate, descending. Ties keep question order.

Group Question Variants under the original question index and Question Hash. Count all Re-asks whose parent response matches the current Question Hash. Divide correct Re-asks by that count to measure recovery. Show the Re-ask outcome beside its first response in learner detail. [ADR 0043](0043-practice-reask-and-question-variants.md)

### Exercise Attempt detail

For each Exercise Attempt in learner detail, show the feedback, evidence, assessment time and method reported by the assessor. Label reported test execution as unverified. Use the [Exercise Attempt version](0031-exercise-attempts-and-review-enrollment.md) to set the same `outdated` indicator as for Quiz responses. An unknown Exercise version carries no warning. Keep the original answer visible after a Block edit or removal.

### Verified practice progress

Keep `exerciseCompletion` as the share of all current Exercises attempted, counting each learner and Exercise once. Label it “Exercises attempted”. Alongside it, report `practice` using [ADR 0031](0031-exercise-attempts-and-review-enrollment.md). Select the counted set per Topic, then pool verified and total counts across Enrollments for each Topic and across Topics for each learner. Learner detail also reports each Topic separately. The two denominators can differ when an author selects Exercises. As with the Lesson breakdown, only attempts on this Track or with no Track are visible here. A later pending attempt in that scope removes the pass. Version status remains informational.

### Amendment — Lesson breakdown

On the Track overview, `get_track_analytics` accepts `breakdown: "lesson"`. Include every current Lesson in Topic study order, then Lesson position and ID, even with no Enrollments. Use the same read-only snapshot and Enrollment cohort as the overview under [ADR 0044](0044-enrollment-replaces-fork.md). Count distinct readers with a recorded read time and open Lesson and Block Flags from that cohort on this Track. A learner can report several Flags. Pool the question counts above by Lesson, retaining outdated responses to removed questions.

For each learner and current Exercise Block, take the latest Attempt on this Track or with no Track, ordered by creation time then ID. Count a learner once per Lesson with any submission. When every submitted Block’s latest Attempt has an assessment, count the learner as assessed and use the weakest result, from `not-yet` through `partly` to `got-it`. A pending retry therefore removes a previous pass from this report. This measures submitted work. [Mastery](0031-exercise-attempts-and-review-enrollment.md) still requires every current Exercise in a Topic without Quizzes.

## Consequences

The migration backfills question results from the current Quiz Block of the Lesson where each historical attempt occurred. It cannot reconstruct earlier text. In those historical rows, a missing chosen option, question or Block leaves the answer’s version unknown and the response counts as outdated. Historical attempts default to Lesson context because the two submission paths previously wrote indistinguishable records. New Practice submissions record Practice explicitly and preserve their score with the Review result. The latest historical Practice score can be recovered when the ReviewItem still identifies the matching result.

Existing Forks are visible immediately, with no learner threshold or new acceptance flow. The updated legal document version applies to future publication through the existing Terms Acceptance rules.
