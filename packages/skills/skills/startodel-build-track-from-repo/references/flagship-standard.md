# The flagship standard

An invite-ready Track is safe to share with its intended learners. A flagship Track should also stand up as a teaching reference: the stated audience can follow the sequence, transfer the skill to a new case and verify the result. Check both the scorecard and the teaching; neither substitutes for the other.

**Invite-ready.** Start `start_track_verification` for the whole Track, poll `get_track_verification` to completion, and inspect its block and Exercise findings. Run `check_track` for structural checks. Fix every error; explain any warnings that remain. Use `validate_exercise` for a specific Exercise or Step. Fix failed solutions or mismatched predictions and distinguish missing proof from a failure. Read `get_track_audit`: at least one Lesson, publishing checks pass and every current Lesson Block and Exercise has a green finding. The scorecard tier **invite_ready** also rules out failed execution. A whole-Track rubric is optional and does not gate invitations.

**Flagship.** Require the following evidence on current content:

- Zero errors and zero warnings, including missing option feedback or variants, untested terms, overused Exercise kinds and a missing easy ramp.
- Every executable Exercise and expected output has a passing Runner verification. A flagship write or fix Exercise needs every applicable probe rejected. accepted means Hidden Checks still pass a wrong variant. skipped probes are not applicable. inconclusive means re-run; it is not a pass. Assess non-executable Steps against the taught idea yourself.
- All audit targets, including subjects, are green. In `get_track_scorecard`, look for **flagship**, overall ≥ 95, every applicable dimension ≥ 90 and at least two fully synced target languages with no missing or stale translations.
- Every original Lesson for this Track Audience and the whole Track need current assessments. Every axis must reach 4 (strong). A 5 (reference) gives no bonus and cannot offset a weaker axis. These are editorial judgments. Learner outcomes and the meaning of translated prose require separate evidence. Language synchronization measures freshness.
- Preview a draft language with `get_track_scorecard` before enabling it. Pass the unpublished ru or en tag in `targetLanguages`. The preview reports unpublishedLanguages and raises language_not_available until `update_track` enables that language. Flagship stays impossible while that blocker is active.

Missing, stale or weak assessments trigger `flagship_needs_rubrics` and cap the score at 94. Check `editorial.lessonCounts` (weak is a subset of current) and `editorial.trackStatus`. Use `editorial.issues` for the full list beyond the 20 `nextActions`. Repair prerequisites first. Reassess all axes for a missing or stale rubric. Check each cited Block or transition for a weak axis and address its correction. Recheck affected content and flows before grading the whole Track in a fresh Audit Run.

Read the scorecard’s `blockers` before interpreting its total. Check errors cap the score at 40, failed execution at 60, red audits at 70, missing invite readiness at 75, incomplete execution at 89, a missing second synced target language at 94 and an unpublished target language at 94. The lowest applicable cap wins. Follow `nextActions` in order, refresh audits and Runner evidence after edits, then run the scorecard again. Do not change visibility as part of this check.

## Grade the finished read-through

Read the Track in teaching order as its stated audience. Grade each Lesson with `record_lesson_rubrics` using the evidence contract in `read_guide` with `name: "content-audit"`. Judge practice from the Lesson’s own check for understanding. A changed example, Quiz or experiment can demonstrate transfer without a Track Exercise. Cite a Block and justify each axis in one short observation, even for a 5. Look for counterexamples throughout the Lesson. A good opening cannot excuse a jump in the middle. The whole-Track assessment required for flagship in `finish_audit_run.rubric` uses these same five integers and an optional comment naming the weakest Lesson or Exercise. Read `list_audit_runs` for history. In `get_track_audit`, a stale whole-Track grade needs a fresh review even if a partial recheck has turned all findings green.

| Dimension | 1: broken                                       | 2: needs repair                                        | 3: usable                                           | 4: strong                                                      | 5: reference                                                                               |
| --------- | ----------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| accuracy  | The core claim or result is wrong.              | A material claim lacks evidence or an example fails.   | Main claims hold; a qualification is missing.       | Claims, sources and worked results agree.                      | A contrasting case demonstrates exactly where the claim stops holding.                     |
| clarity   | The audience cannot tell what to do.            | An essential term or step is unexplained.              | The main example makes sense on rereading.          | The example and explanation work on a first read.              | A learner can explain the deciding distinction in an unfamiliar case.                      |
| practice  | Tasks reward a wrong answer or unrelated skill. | Guesses, giveaways or misleading hints suffice.        | Tasks test the taught case; transfer is thin.       | A changed case tests the skill; hints guide without revealing. | Plausible misconceptions have distinct feedback and fair checks across the Track.          |
| pacing    | A prerequisite is taught after it is required.  | Several new ideas arrive together without preparation. | The sequence works apart from an uneven transition. | Each step adds one idea and uses prior knowledge.              | Difficulty builds from recognition to independent use without a leap or redundant detour.  |
| style     | Wording hides or reverses the intended meaning. | Filler and shifting terminology obscure instructions.  | Mostly direct; a few passages repeat themselves.    | Concrete verbs and consistent terms keep the reader moving.    | Each example, sentence and label earns its place; removing one would lose useful guidance. |

Example entry in `record_lesson_rubrics.rubrics` for one Lesson

```json
{
  "lessonId": "11111111-1111-4111-8111-111111111111",
  "revision": 3,
  "hash": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "rubric": {
    "accuracy": 5,
    "clarity": 3,
    "practice": 4,
    "pacing": 4,
    "style": 4,
    "evidence": {
      "blockId": "scan",
      "distinction": "Plan cost ranks estimated work. Elapsed time measures an actual run.",
      "changedCase": "Run the same plan with cached pages. Elapsed time can fall even if estimated cost stays fixed."
    },
    "findings": {
      "accuracy": {
        "blockId": "scan",
        "comment": "Cost is measured in planner units, and the timings come from actual runs."
      },
      "practice": {
        "blockId": "compare",
        "comment": "The Quiz changes cache state and asks which measurement can move."
      },
      "pacing": {
        "blockId": "scan",
        "nextBlockId": "compare",
        "comment": "The second run changes one condition while the plan stays fixed."
      },
      "style": {
        "blockId": "scan",
        "comment": "The same labels identify cost and elapsed time across both runs."
      },
      "clarity": {
        "blockId": "scan",
        "nextBlockId": "compare",
        "comment": "The Quiz asks about milliseconds before the learner knows the cost unit.",
        "correction": "Show two timings for one plan, then ask which estimate stays fixed."
      }
    }
  }
}
```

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
