# 60. Add answer and order Steps to Track Exercises

## Status

Accepted on 2026-12-16. Design only. Neither Step kind is available for authoring yet. This records the decisions in [#446](https://github.com/startodel/startodel/issues/446) for [#406](https://github.com/startodel/startodel/issues/406).

## Context

A history learner can already explain why one event led to another. Naming the place where it happened or putting events in chronological order calls for a different check. Neither task needs a program or a judgment against a rubric. [Finding B08](../audits/subject-neutral.md) identified this gap.

The [Step schema](../../packages/core/src/content.ts) has four kinds. For ordinary Track Exercises, the [server](../../packages/db/src/exercises.ts) runs Checks for `write` and `fix` through the Runner. For `predict` it runs the visible program and compares the prediction with [exact stdout](../../packages/core/src/runner.ts). For `explain` the learner submits text. A `got-it` assessment by the learner or their agent against the rubric [passes the Step](../../packages/db/src/track-exercise-practice.ts). See [ADR 0055](0055-optional-exercise-practice.md) and [ADR 0056](0056-track-exercises.md). [ADR 0058](0058-auto-migrate-legacy-exercises.md) covers the exception for migrated tasks.

Track Exercises are optional. They never enter [Review](../../packages/db/src/practice.ts) or change Mastery. Only passing Quizzes can [raise Mastery to 2 automatically](../../packages/core/src/review.ts), as specified in [ADR 0013](0013-mastery-auto-raise.md).

## Decision

1. **Scope.** Extend the Step model in ADR 0056. Do not replace it with a generic goal and a pluggable verifier.
2. **Kinds.** Add `answer` and `order`. Keep `explain` as the rubric kind under its current name. Use Quizzes for single choice. Matching pairs and uploads of files or drawings are out of scope.
3. **Answer.** In `text` mode, compare the response against the author's list of accepted answers. Ignore case, collapse whitespace, ignore trailing punctuation and treat `ё` and `е` as equivalent. In `number` mode, accept a response whose absolute difference from the target is at most the specified tolerance (zero or greater). Accept both `.` and `,` as decimal separators. Do not parse units. If units matter, name them in the Statement.
4. **Order.** Give the learner 3 to 10 items with unique IDs. Only the complete correct sequence passes. Award no partial credit. After an incorrect attempt, show how many items are in the right place, not which ones.
5. **Verification.** Verify both kinds on the server, as for code Checks. Keep accepted answers and the correct order on the server like Hidden Tests. Never send these keys to the client. Shuffle `order` items on the server with a stable per-learner seed.
6. **Rubric.** The learner or their external agent still assesses `explain`. No model runs on the server.
7. **Attempts and help.** Allow unlimited attempts until the Exercise closes. Record each submission as an Exercise Attempt. Keep Hints per Step. Revealing any Step's solution closes the whole open Exercise as **Solved with help**.
8. **Mastery.** Neither new kind changes Mastery. Exercises remain optional and outside Review.
9. **Translations.** Numbers are language-neutral. Translate accepted text answers with the Step. Each Translation of a text answer Step needs at least one accepted answer. Translate the items of an `order` Step without changing their IDs.
10. **Mixed practice.** A single Exercise may combine code and non-code Steps.
11. **Legacy tasks.** Do not automatically convert `predict` or `write` tasks marked `migration: "legacy"`. Authors may rewrite them by hand.
12. **Author validation.** Require `validate_exercise` to check for at least one accepted text answer, a numeric target with an absolute tolerance of zero or greater, or 3 to 10 items with unique IDs, according to the task. Count both kinds as practice for non-code Topics in `check_track`. Tell authors how to pick the Step kind for their subject in the guide.
13. **Interface.** Use one input for `answer`. Request a numeric keyboard on phones for `number`. For `order`, support drag and drop and provide up and down buttons for keyboard users and narrow screens. Leave the theme and design system v3 tokens unchanged.
14. **MCP parity.** For the new kinds, `get_track_exercise` and `read_track_exercise` will return the Statement and, for `order`, shuffled items, without the answer keys. `submit_exercise_attempt` will take a per-kind answer field. Keep the same access checks and locks. `create_track_exercise` and `validate_exercise` will accept the new kinds.
15. **Rollout.** Land this ADR first. Follow it with two implementation issues: first `answer` and the shared schema, server verification, MCP and UI work, then `order`.

## Consequences

The [Owner Tool `get_track_exercise`](../../apps/web/server/mcp/track-exercises.ts) currently returns the full original body, while the [learner Tool `read_track_exercise`](../../apps/web/server/mcp/exercises.ts) returns an unlocked learner view. For the new kinds, the Owner response must omit the verification keys too. The two Tools keep their distinct access rules.

A learner can recall a fact, order events and explain their reasoning in one Exercise without changing how it unlocks or closes. Until each kind ships, the guide must mark it as planned and direct authors to the available kinds.
