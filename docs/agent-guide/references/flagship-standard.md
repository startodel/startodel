# The flagship standard

An invite-ready Track is safe to share with its intended learners. A flagship Track should also stand up as a teaching reference: the stated audience can follow the sequence, transfer the skill to a new case and verify the result. Check both the scorecard and the teaching; neither substitutes for the other.

**Invite-ready.** Start `start_track_verification` for the whole Track, poll `get_track_verification` to completion, and inspect its block and Exercise findings. Run `check_track` for structural checks. Fix every error; explain any warnings that remain. Use `validate_exercise` for a specific Exercise or Step. Fix failed solutions or mismatched predictions and distinguish missing proof from a failure. Read `get_track_audit`: at least one Lesson, publishing checks pass and every current Lesson Block and Exercise has a green finding. The scorecard tier **invite_ready** also rules out failed execution. A whole-Track rubric is optional and does not gate invitations.

**Flagship.** Require the following evidence on current content:

- Zero errors and zero warnings, including missing option feedback or variants, untested terms, overused Exercise kinds and a missing easy ramp.
- Every executable Exercise and expected output has a passing Runner verification. A flagship write or fix Exercise needs every applicable probe rejected. accepted means Hidden Checks still pass a wrong variant. skipped probes are not applicable. inconclusive means re-run; it is not a pass. Assess non-executable Steps against the taught idea yourself.
- All audit targets, including subjects, are green. In `get_track_scorecard`, look for **flagship**, overall ≥ 95, every applicable dimension ≥ 90 and at least two fully synced target languages with no missing or stale translations.
- Aim for every sub-score in the latest graded run ≥ 4, with at least three at 5. This is an editorial target, not a scorecard input.
- Preview a draft language with `get_track_scorecard` before enabling it. Pass the unpublished ru or en tag in `targetLanguages`. The preview reports unpublishedLanguages and raises language_not_available until `update_track` enables that language. Flagship stays impossible while that blocker is active.

Read the scorecard’s `blockers` before interpreting its total. Check errors cap the score at 40, failed execution at 60, red audits at 70, missing invite readiness at 75, incomplete execution at 89, a missing second synced target language at 94 and an unpublished target language at 94. The lowest applicable cap wins. Follow `nextActions` in order, refresh audits and Runner evidence after edits, then run the scorecard again. Do not change visibility as part of this check.

## Grade the finished read-through

Read the Track in teaching order as its stated audience. For each row pick the highest level supported by the content; in the optional comment name a Lesson or Exercise that explains the weakest score. Pass these five integers and optional comment under `rubric` to `finish_audit_run`. Use `list_audit_runs` for history and `get_track_audit` for the latest rubric; an ungraded run is not a zero. If latestRubric.stale is true, the current audits are no longer fully green: run a fresh audit and grade again.

| Dimension | 1: broken                                       | 2: needs repair                                        | 3: usable                                           | 4: strong                                                      | 5: reference                                                                               |
| --------- | ----------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| accuracy  | The core claim or result is wrong.              | A material claim lacks evidence or an example fails.   | Main claims hold; a qualification is missing.       | Claims, sources and worked results agree.                      | A contrasting case demonstrates exactly where the claim stops holding.                     |
| clarity   | The audience cannot tell what to do.            | An essential term or step is unexplained.              | The main example makes sense on rereading.          | The example and explanation work on a first read.              | A learner can explain the deciding distinction in an unfamiliar case.                      |
| practice  | Tasks reward a wrong answer or unrelated skill. | Guesses, giveaways or misleading hints suffice.        | Tasks test the taught case; transfer is thin.       | A changed case tests the skill; hints guide without revealing. | Plausible misconceptions have distinct feedback and fair checks across the Track.          |
| pacing    | A prerequisite is taught after it is required.  | Several new ideas arrive together without preparation. | The sequence works apart from an uneven transition. | Each step adds one idea and uses prior knowledge.              | Difficulty builds from recognition to independent use without a leap or redundant detour.  |
| style     | Wording hides or reverses the intended meaning. | Filler and shifting terminology obscure instructions.  | Mostly direct; a few passages repeat themselves.    | Concrete verbs and consistent terms keep the reader moving.    | Each example, sentence and label earns its place; removing one would lose useful guidance. |

For a Track whose checks pass but whose first Exercise assumes a prerequisite taught later:

```json
{
  "accuracy": 5,
  "clarity": 4,
  "practice": 4,
  "pacing": 1,
  "style": 5,
  "comment": "The opening Exercise requires the comparison introduced in Lesson 3. Teach that distinction before asking learners to use it."
}
```
