# 60. Add answer and order Steps to Track Exercises

## Status

Accepted on 2026-12-16. The `answer` Step is implemented in [#448](https://github.com/startodel/startodel/issues/448). The `order` Step is implemented in [#450](https://github.com/startodel/startodel/issues/450). This records the decisions in [#446](https://github.com/startodel/startodel/issues/446) for [#406](https://github.com/startodel/startodel/issues/406).

## Context

A history learner can already explain why one event led to another. Naming the place where it happened or putting events in chronological order calls for a different check. Neither task needs a program or a judgment against a rubric. [Finding B08](../audits/subject-neutral.md) identified this gap.

The [Step schema](../../packages/core/src/content.ts) had four kinds before this decision. For ordinary Track Exercises, the [server](../../packages/db/src/exercises.ts) runs Checks for `write` and `fix` through the Runner. For `predict` it runs the visible program and compares the prediction with [exact stdout](../../packages/core/src/runner.ts). For `explain` the learner submits text. A `got-it` assessment by the learner or their agent against the rubric [passes the Step](../../packages/db/src/track-exercise-practice.ts). See [ADR 0055](0055-optional-exercise-practice.md) and [ADR 0056](0056-track-exercises.md). [ADR 0058](0058-auto-migrate-legacy-exercises.md) covers the exception for migrated tasks.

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
14. **MCP parity.** `get_track_exercise` returns order items sorted by id for the Owner. `read_track_exercise` returns them shuffled for the learner. Neither returns a key. `submit_exercise_attempt` takes `answer` or an `order` array of item ids under the same access checks and locks. `create_track_exercise` and `validate_exercise` accept both kinds.
15. **Rollout.** Land this ADR first. Follow it with two implementation issues: first `answer` and the shared schema, server verification, MCP and UI work, then `order`.

## Consequences

Both the [Owner Tool](../../apps/web/server/mcp/track-exercises.ts) and the [learner Tool](../../apps/web/server/mcp/exercises.ts) omit `acceptedAnswers`, `value` and `tolerance`. Hints and the worked explanation are separate from the key. An Attempt records the learner’s own input and a server verdict (`serverVerified`, `test_execution`), not the expected answer or a Runner report. A learner or agent cannot override it.

**Editing private keys.** `update_track_exercise` requires `expectedRevision` for an `answer` or `order` body edit or a Translation. Under the Track lock, an omitted key retains the stored key for the same Step id and mode, regardless of position. An unnamed single task matches only another single task of the same mode. Supply a complete `acceptedAnswers` list or both `value` and `tolerance` to replace a key. New ids, mode changes and switches between a single task and Steps require complete keys. Reject a partial replacement or missing match and roll back the edit. Revalidate the complete body before storing it.

**Order keys.** On create, the original `items` array is the key. On edit, match by Step id (or the same single task) and restore the stored sequence by item id, independent of input order. For an explicit replacement, a new Step or changed membership require `correctOrder` containing each id exactly once. Apply it under lock and discard this write-only field. Translations cover every item by id without changing the sequence. Reject malformed submissions before writing any Attempt.

Start each learner draw from neutral ids, not the key. Derive a stable seed from the application secret and learner, then vary it by Exercise, Step and draw. If the first shuffle equals the key, reshuffle. If both draws match, rotate once. This bounds retries even for three items. Do not expose the content digest of a private permutation: return an opaque revision token to clients for Exercises containing `order`. Internal version checks still use the full content hash.

**Translations and versioning.** A Translation carries the source Block Hash. Apply the same retention rule to translated text answers only within the same language and a current Translation. Refresh a Translation alongside an original edit to retain the keys. Otherwise use the original until fresh variants are supplied. Never translate numbers. The Exercise version includes the original Block Hash and each current translated text key by language and Step id. Changing a key invalidates open Step credit even when the prompt stays unchanged. A translated title edit alone does not. This shared version lets a learner switch languages between Steps. Recheck access, language and version under lock before saving a verdict. Closed outcomes remain final.

A learner can recall a fact, order events and explain their reasoning in one Exercise without changing how it unlocks or closes.
