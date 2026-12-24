# The flagship standard

Recommend a Track as a teaching reference only when you have strong, current evidence that someone in the stated Track Audience could follow it from beginning to end, explain the key decisions and apply them in new cases. All essential teaching must survive skipping every optional Exercise. Judge the quality of those independent tasks separately. Report the server’s tier and the editorial conclusion separately if they disagree.

## Challenge the teaching before scoring

One author plans and repairs the whole Track. Follow `read_guide` with `name: "teaching-review"` even at 100. Keep checker and evaluator contexts separate. Treat shared history as diagnostic self-review. Report unresolved handoffs, disputed measurements and extensions separately. Open core gaps affect flagship. The Invite Gate stays independent. Follow `read_guide` with `name: "content-audit"` for the cold read. Use the audience’s starting knowledge, hide the keys and set aside the options. Answer a changed case with a reason before looking back at the answer. Read across each Topic and then through the complete sequence. Reconcile the outcome-to-evidence map with the actual saved Lessons, including the first use of every prerequisite and any gap between Topics.

A program can pass while the reason remains hidden. A correct Quiz choice alone establishes no explanation. When current learner feedback shows confusion, reopen that judgment even if the audit is green. Inspect which version and population the evidence covers. Without learner data label the result **editorial judgment, not measured comprehension**. No human review or sample of learners is required. Never invent outcomes, Attempts, Mastery or learner quotes.

## Read the teaching decision

Inspect `teaching` in `get_track_scorecard` alongside the dimensions and `editorial.issues`. The server reads the Owner’s register in the same snapshot as the grades. It follows each adjudicated part, including older cases and translated readings. Changing the scorecard’s target languages cannot hide a finding. Read the two scopes separately.

- **Core.** An open `teaching_gap` triggers `flagship_needs_teaching_recheck` and caps the score at 94. In `teaching.core`, `openGaps` counts findings on current eligible readings. Locate the first missing link. `recheckRequired` counts open findings with changed or retired evidence or an unfinished repair. Say what needs rechecking. A historical failure cannot establish that the revised passage still fails.
- **Repair.** Each `preview` lists up to five unresolved findings with open issues before suspended or unknown ones and then in ordinal order with their language, case, part, target and latest checks. Use `get_probe_evidence` with `trackId` and `issuesOnly: true`, following every `nextAfter` as `after`. Match the issue ordinal to the repair. For example, explaining why zero survives a default might still leave the empty string unresolved. Recheck the failed condition and a held-out variation separately. Only two current linked checks with support give `rechecked`. A contrary answer, disputed retest, Translation rewrite or prerequisite edit can reopen the issue. A green regrade cannot clear it.
- **Isolation.** `teaching.isolation` is `self_reported_only`. Even a successful recheck cannot prove independence. `teaching.retractions` counts corrections across the Track. In each scope, `retractedSupport` counts withdrawn support judgments excluded from both current and stale totals. `unknown` counts original gap inferences that lost isolation and lack independent editorial confirmation. They establish neither support nor a defect. Read the correction history as described in `content-audit` via `read_guide`. An independently confirmed core defect still holds flagship until both current linked checks support the repair.
- **Limits.** `currentSupport` and `staleSupport` count judgments. They give no points. Read `limited`, `probeDefects`, `disagreements` and `suspended` alongside the validity history. A dispute about the original question suspends that inference. Investigate it before recommending the Track. An extension in `teaching.extension` never clears or blocks core work, even in the same case.
- **Whole route.** `teaching.continuity` counts original Lesson, Topic and Track flow findings. `teaching.exercises` counts independent task audits. Compare them with `teaching.originalReview`, which reports missing, partial, stale or current coverage of the original flow and rubric assessments. A current assessment can still be weak. Check `teaching.coreEvidence` for the register’s scope. If only stale support remains, reopen the reading before relying on the earlier result. `teaching.coverage` stays unestablished because no history can verify the author’s complete outcome map. Zero proposals means no probe history. A Track with strong current grades and no probes can retain its tier. A perfect tier alone cannot justify recommending it. Review the joins, counterexamples and end task yourself. Never add probes just to populate the report.

## Grade every Lesson on its own evidence

Use an integer from 1 to 5 on each axis. Support even a high grade with a precise observation. When evidence is missing, record the gap and the check still needed. Leave uninspected work ungraded. Never choose 5 to reach a tier.

| Axis     | 1 · broken                                       | 2 · needs repair                                    | 3 · usable                                      | 4 · strong                                                              | 5 · reference                                                                                 |
| -------- | ------------------------------------------------ | --------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| accuracy | The core claim is false.                         | A material claim lacks support or an example fails. | Main result holds with a missing qualification. | Evidence, explanation and result agree.                                 | A contrasting case demonstrates the exact limit of the claim.                                 |
| clarity  | The reader cannot identify the decision.         | A term, cause or necessary step is hidden.          | The worked case takes rereading.                | The visible explanation supports a first-read account of why.           | That account resolves a new case and rules out a plausible alternative.                       |
| practice | The Lesson rewards an unrelated or wrong answer. | A giveaway or guess suffices.                       | Readers can repeat the example.                 | A changed case tests the distinction with usable feedback.              | A new case exposes a plausible misconception and feedback explains how to correct it.         |
| pacing   | A prerequisite arrives too late.                 | Independent new ideas compete.                      | One transition needs extra effort.              | Each step uses available knowledge and the next Lesson can build on it. | The sequence removes support as readers gain independence without a leap or redundant detour. |
| style    | Wording reverses or hides the meaning.           | Filler or shifting vocabulary obscures the point.   | Mostly direct, with some repetition.            | Familiar terms and precise verbs make the action easy to follow.        | Wording, examples and labels clarify a subtle distinction economically.                       |

For `practice`, inspect what readers must reason through in the Lesson’s comparison, experiment, worked variation or Quiz. Counts of Blocks, Predictions or linked Exercises establish no grade. An optional Track Exercise cannot rescue a Lesson that gives no way to check understanding. Check that the task has its own facts and requirements, supports all valid solution paths and opens after the right Lessons. Follow `read_guide` with `name: "exercise-quality"` and record its own Block Audit.

## Record evidence that can be challenged

Use `record_lesson_rubrics` before closing the Audit Run. Pass `runId` and `rubrics` in batches of 1–25, once per original Lesson per run. These examples are entries for [Which birthday changes the answer?](lesson-design.md). Replace the sample `lessonId`, `revision` and `hash` with the Lesson’s `id`, `revision` and `rubricHash` from the full original `get_track_content` read. Copy fresh values for each review. A `lesson_flow` finding describes the sequence separately.

Each entry gives the deciding `distinction` and a `changedCase` with the result and reason. Put the supporting citation in `evidence`. Give all five axes a distinct cited `comment` of up to 240 characters, including high scores. Below 4 include the specific `correction`. Each correction and each evidence text allows 500 characters. Cite `blockId` within the Lesson. Add `nextBlockId` only for the immediately following Block. Check the rest of the Lesson for counterexamples before choosing a citation.

### First review of Lesson B

Suppose `checks` is correct, but `equals` only says “Use an inclusive comparison predicate.” The Lesson ends there. Try explaining why a child turning 15 can join a club for ages 15 and up. The signs from Lesson A tell us the answer. The new Lesson still leaves us guessing which mark in the program lets that child in.

```json
{
  "lessonId": "22222222-2222-4222-8222-222222222222",
  "revision": 1,
  "hash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "rubric": {
    "accuracy": 4,
    "clarity": 2,
    "practice": 2,
    "pacing": 3,
    "style": 2,
    "evidence": {
      "blockId": "checks",
      "nextBlockId": "equals",
      "distinction": "The draft never connects the extra mark in >= to the exact birthday.",
      "changedCase": "For ages 15 and up, a child turning 15 gets in because >= accepts equality. Testing 16 alone would miss the error."
    },
    "findings": {
      "accuracy": {
        "blockId": "checks",
        "comment": "At 12 the two comparisons correctly print false then true."
      },
      "clarity": {
        "blockId": "equals",
        "comment": "The word inclusive never tells us why the second result changed.",
        "correction": "Read >= aloud and show how equal ages count at the door."
      },
      "practice": {
        "blockId": "equals",
        "comment": "The Lesson ends before readers can use the rule themselves.",
        "correction": "Change the door sign and ask which comparison fits. Explain why testing 13 misses the difference."
      },
      "pacing": {
        "blockId": "checks",
        "nextBlockId": "equals",
        "comment": "Two unfamiliar symbols lead straight to a technical label.",
        "correction": "Connect each result to the familiar sign before naming the comparison."
      },
      "style": {
        "blockId": "equals",
        "comment": "Predicate adds vocabulary the reader has never needed.",
        "correction": "Use the familiar question of who gets in."
      }
    }
  }
}
```

### Fresh review after repair

Close the first run before making edits. Preview `edit_lesson_blocks` with the current `expectedRevision` and `dryRun: true`. Update `equals` and insert `new-sign` with `afterBlockId: "equals"`. Keep that revision on the write. Reread both Topics in order, with answers hidden. This time try “Older than 16”. Turning 16 is too early. Testing 17 alone would let either program pass. Verify the program and the saved versions. These two entries can now go into the same new run.

```json
{
  "lessonId": "11111111-1111-4111-8111-111111111111",
  "revision": 1,
  "hash": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
  "rubric": {
    "accuracy": 5,
    "clarity": 4,
    "practice": 4,
    "pacing": 4,
    "style": 4,
    "evidence": {
      "blockId": "birthday",
      "distinction": "The two signs disagree only on the exact age.",
      "changedCase": "At a cutoff of 16, both signs admit a 17-year-old. Only a child turning 16 can expose the disagreement because one sign includes that birthday."
    },
    "findings": {
      "accuracy": {
        "blockId": "birthday",
        "comment": "The neighboring ages 11 and 13 bound the one case that separates the signs."
      },
      "clarity": {
        "blockId": "signs",
        "comment": "Sam’s next birthday explains how much longer the booking page makes him wait."
      },
      "practice": {
        "blockId": "age-change",
        "comment": "The new cutoff tests the same decision. The feedback explains why the adjacent ages fail."
      },
      "pacing": {
        "blockId": "signs",
        "nextBlockId": "birthday",
        "comment": "The reader sees both signs before choosing an age that would distinguish them."
      },
      "style": {
        "blockId": "signs",
        "comment": "The door and booking page labels identify who applies each rule."
      }
    }
  }
}
```

```json
{
  "lessonId": "22222222-2222-4222-8222-222222222222",
  "revision": 2,
  "hash": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
  "rubric": {
    "accuracy": 5,
    "clarity": 5,
    "practice": 4,
    "pacing": 4,
    "style": 4,
    "evidence": {
      "blockId": "equals",
      "nextBlockId": "new-sign",
      "distinction": "The extra mark accepts equality. Removing it excludes the birthday on the sign.",
      "changedCase": "For older than 16, use age > 16. A 16-year-old must fail because equality is excluded. Trying only 17 would hide an incorrect >= check."
    },
    "findings": {
      "accuracy": {
        "blockId": "checks",
        "comment": "At 12 the results differ. Changing the input to 13 makes both true, as the explanation predicts."
      },
      "clarity": {
        "blockId": "equals",
        "comment": "Reading >= as greater than or equal to explains why 16 would wrongly pass the new rule."
      },
      "practice": {
        "blockId": "new-sign",
        "comment": "The changed policy requires choosing a check. The worked answer explains why testing 13 fails."
      },
      "pacing": {
        "blockId": "checks",
        "nextBlockId": "equals",
        "comment": "The familiar test age from Lesson A lets the reader focus on one new symbol at a time."
      },
      "style": {
        "blockId": "equals",
        "comment": "The extra mark gives a plain name to the single difference a reader needs to see."
      }
    }
  }
}
```

Give a green finding only when you can identify what works for this audience. A missing explanation, unsupported jump or guessable check requires repair. Apply the finding to the responsible Block and record broken transitions in the relevant flow. Never average away weak clarity or pacing. For an editorial recommendation require strong or better evidence on every axis of every Lesson, current flow judgments and sound independent practice.

For a full read-through, use `finish_audit_run` with `runId` and a Track-level `rubric` summary. This summary is required for flagship. Omit it for a partial review. Preserve the weakest supported grade on each axis and identify any additional Track-level problem. This summary cannot stand in for per-Lesson evidence. For example, after reviewing both revised Lessons and the separate delivery Exercise, the Track summary could be

```json
{
  "accuracy": 5,
  "clarity": 4,
  "practice": 4,
  "pacing": 4,
  "style": 4,
  "comment": "Editorial judgment. Lesson A distinguishes the signs at the exact birthday. Lesson B explains the extra mark and tests a new policy. The separate delivery task asks for a counterexample and a reason."
}
```

The two strong Lesson grades and this summary cover the editorial part of the example. The second Topic still has no Quiz, so `topic_without_quiz` prevents flagship. A reasoned decision to leave a warning in place does not clear it. Report the actual tier.

## Verify readiness and repair

**Invitation.** Inspect `get_track_audit`. Opening by invitation requires at least one Lesson, passing publishing checks and green audits on every current Lesson Block and Track Exercise. The `invite_ready` tier also rules out failed execution. Lesson and Track rubrics do not gate invitations. Leave visibility unchanged during verification.

**Execution.** Run `check_track` for structural checks and Expected Output. For a background pass over original examples and Exercises, call `start_track_verification` with `trackId` and poll `get_track_verification` with `jobId`. Inspect every failure and unverified target even after the job finishes. Recheck individual Exercises or Steps with `validate_exercise`. Require passing verification for executable Exercises and Expected Output. For `write` and `fix`, every applicable probe should be rejected. An accepted wrong variant exposes a weakness in Hidden Checks. A skipped probe is inapplicable. An inconclusive run needs investigation. Judge written reasoning separately.

**Independent practice.** The technical practice score checks all three Hint tiers for every task or Step and visible and hidden Checks and test files for each `write` or `fix`. Topic links, kind mix and early difficulty are descriptive. Judge the usefulness of each Exercise and the progression for the Track Audience separately. See `lessons-and-blocks` for scoring details.

**Flagship.** Read `get_track_scorecard` for stored evidence. It makes no writes and starts no verification. Confirm the actual `flagship` tier. Require all of the following on the saved content.

- `overallScore` of at least 95, each applicable dimension at least 90, zero errors or scored warnings, passing execution evidence and green audits for all current targets, including Topic and Track flows.
- At least two fully synced target languages with no missing, stale or unpublished targets. Preview unpublished ru or en via `targetLanguages`. Check `unpublishedLanguages` and the `language_not_available` blocker. Enable languages only by agreement. A synced target must be available, visible and current. Check `missingFields` in `get_translation_status` for learner-facing text still missing from a current Translation. Review translated wording separately.
- No open core teaching gap or outstanding linked recheck (`teaching.flagshipHeld` is false).
- A current rubric for **every original Lesson** for this Track Audience and a current whole-Track rubric. Every axis at both scopes must reach **4 (strong)**. A 5 gives no bonus. High scores elsewhere cannot compensate for a weak axis. The grades are editorial assessments of the originals, with `editorial.rubricScope` set to `original`.

Size alone is not a teaching finding. The structure metrics keep the raw warning count; subtract `sizeAdvisories` (Lesson text, code, Block and Code Block counts, or number of Lessons in a nonempty Topic) to get scored warnings. Estimated reading time is also descriptive. Keep an essential explanation together rather than clearing these diagnostics.

Missing, stale or weak assessments trigger `flagship_needs_rubrics` and cap `overallScore` at 94, even with an `uncappedScore` of 100. Read all `blockers`. The lowest applicable cap wins. Errors cap the score at 40, failed execution at 60, red audits at 70, missing invite readiness at 75, incomplete execution at 89, and a missing second synced language or unpublished target at 94.

### Work through the entire repair list

1. Compare `editorial.lessonCounts` with the Track. Add `current`, `missing` and `stale` once. The `weak` count is a subset of `current`. A Lesson with two weak axes counts as one weak Lesson. Check `editorial.trackStatus` separately. A current Track assessment can also have a low score.
2. `nextActions` previews up to 20 ranked actions across all dimensions. `totalActionCount` counts all actions. Read `editorial.issues` for the complete ordered list of rubric gaps, including any outside the preview. Work through prerequisites first. Among available Topics those with lower observed scores come first. Within a Topic, follow Lesson order. The whole-Track issues come last.
3. For `axis: "all"`, reassess all five axes of the missing or stale assessment. For a weak Lesson axis, open the cited Block or transition and inspect the finding and correction. Trace weak Track axes back to the underlying sequence or independent practice. Repair the earliest cause, preview revision-checked edits, refresh Translations and verify affected examples. Test a new case before regrading.
4. Read `get_track_audit` after edits. A prerequisite edit can invalidate subsequent Lessons in the Topic and direct or indirect dependents even if their own text is unchanged. Reassess all affected originals. Inspect `lessonRubrics.axes` and every `lessons[].rubric`. Once Block, Exercise and subject audits are green, assess the full sequence in a fresh run. Check that `latestRubric` exists and `latestRubric.stale` is false. It needs a matching snapshot from the start of the run. A partial recheck cannot refresh an earlier snapshot after a content change.
5. Reread the scorecard and check the whole route again. Continue until the evidence supports readiness or a concrete obstacle remains. Report the exact outstanding gap, affected IDs, attempted fix and next verification. Use `read_guide` with `name: "rebuild-track"` for the full loop.
