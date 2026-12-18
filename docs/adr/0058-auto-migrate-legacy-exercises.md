# 58. Auto-migrate the remaining legacy in-Lesson Exercises

## Status

Accepted. Amends the Owner-only legacy migration in [ADR 0056](0056-track-exercises.md). The operator job, the `migration` column and the `check_track` warning shipped in [#429](https://github.com/startodel/startodel/pull/429). The [operator confirmed both zero gates](https://github.com/startodel/startodel/issues/423#issuecomment-7765027636) on 2026-12-16. [#423](https://github.com/startodel/startodel/issues/423) retires the one-time migration paths, not the migrated Track Exercises. See the [upgrade runbook](../ops/migrate-legacy-exercises.md).

## Context

[ADR 0056](0056-track-exercises.md) leaves an in-Lesson Exercise in place until the original Owner migrates that Lesson with `migrate_lesson_exercises`. The Tool requires `lessonId` and `dryRun`. `migrateLessonExercises` in [`packages/db/src/migrate-lesson-exercises.ts`](https://github.com/startodel/startodel/blob/f74d9b5f2891354adde553f1a1dc9b679646d3ee/packages/db/src/migrate-lesson-exercises.ts) skips a Block that has `prompt`, with reason `legacy` and `nextTool` `draft_exercise_migration`. The Owner is told to convert that Legacy Exercise to Exercise v2 first.

`draftExerciseMigration` in [`packages/core/src/exercise-migration.ts`](https://github.com/startodel/startodel/blob/f74d9b5f2891354adde553f1a1dc9b679646d3ee/packages/core/src/exercise-migration.ts) returns a `draft` and `notes` and writes nothing. Missing fields are TODO objects, so [`ExerciseV2Input`](../../packages/core/src/content.ts) rejects the draft. For every `write` it also sets `runtime` and `command: "test"`. [`validateExercise`](../../packages/core/src/content.ts) accepts `runtime` and `command` only when a `write` or `fix` task has a `test` or `hiddenTest` file. The message is "Supply runtime and command test exactly when a write or fix task has tests".

[`TrackExerciseInput`](../../packages/core/src/content.ts) then rejects a `write` or `fix` that is not an `executableTask` (a `write` or `fix` with a `test` or `hiddenTest` file). The message is "Track Exercises require executable Checks for write and fix". An `explain` task needs a `rubric` of at least one criterion. A `predict` task needs a `readonly` or `test` file. `difficulty`, `introduction`, `statement.goal` and `statement.estimatedMinutes` are required. Hints allow at most one of `nudge`, `concept` and `near-solution`, in that order, and each `text` is at most 5,000 characters. File `content` is at most `MAX_CODE_FILE_LENGTH` (12,000).

`runAnswer` in [`packages/db/src/exercises.ts`](../../packages/db/src/exercises.ts) accepts a text `answer` only when `kind` is `explain` ("Only explanations accept self-assessment."). A file submission without tests throws "This Step has no executable Checks." A `predict` submission runs one visible Node or Python program and compares stdout. `passedStep` in [`packages/db/src/track-exercise-practice.ts`](../../packages/db/src/track-exercise-practice.ts) counts a `write`, `fix` or `predict` Step only when `serverVerified` is true and `runResults.status` is `pass`. An `explain` Step counts a `got-it` with a null report and an assessment method other than `test_execution`. Legacy Exercises are assessed through `assess_exercise_attempt` as `self` or `agent_review`, and a legacy assessment may be `partly`.

On 2026-12-16 production held 68 legacy Blocks in `lessons` and 0 in `lesson_translations`, in 5 private Tracks of other authors. 32 are `explain`, 35 are `write` and 1 is `predict`. The fields are `prompt`, `solution`, `hints`, and optionally `title`, `language`, `starterCode` and `requiredForPracticeCompletion`. None have tests. Those authors may never run the Tool, so [#423](https://github.com/startodel/startodel/issues/423) cannot remove the Block type. The Owner decided on 2026-12-16 that the platform migrates these Blocks with a deterministic program, not with an agent and not with an LLM.

## Decision

### Operator run

Add an operator command that reads the database. It is not an MCP Tool, not a platform-agent Tool and not a startup migration. It takes no `userId` argument. `migrate_lesson_exercises` stays as it is and still skips legacy Blocks. **Historical ([#423](https://github.com/startodel/startodel/issues/423) has landed).** `migrate_lesson_exercises` and the in-Lesson card are retired. Create new practice with `create_track_exercise`.

The command has two modes.

- **Dry-run.** Read-only, `repeatable read`, as `migrateLessonExercises` does when `dryRun` is true. List every Lesson Block with `type` `exercise` and a `prompt`: Owner, Lesson id, Block id, resolved kind, destination Tracks with titles and zero-based positions, the mapped body, and any truncation or drop named below. Count Blocks by kind. List any remaining Exercise v2 Blocks (`statement` present) without moving them.
- **Apply.** One transaction. Lock source Lessons, their Topics and destination Tracks in `(user_id, id)` order, then recompute. Abort with no writes when any legacy Block cannot be mapped, has a blank solution or introduction, or has no destination Track. Otherwise append every mapped Block and delete it from its Lesson. A second run finds no legacy Blocks and writes nothing.

The dry-run is read before apply. Apply recomputes under the locks. It does not replay a saved report. The census of 68 is the 2026-12-16 count, not a limit. The job migrates every remaining legacy Block on the day it runs, including a Block on a public Track. A Block an Owner has already moved is absent and is not created again.

### Mapping

Build one task. Do not emit `steps`. Keep the Lesson Block id out of the body. [`TrackExerciseInput`](../../packages/core/src/content.ts) rejects a body id. Store that id on `track_exercise_sources.block_id`.

Use `splitPrompt` and `splitSolution` in [`packages/core/src/exercise-migration.ts`](https://github.com/startodel/startodel/blob/f74d9b5f2891354adde553f1a1dc9b679646d3ee/packages/core/src/exercise-migration.ts) for the goal, requirements, examples and the solution split. Where the draft inserts a TODO, or sets `runtime` and `command`, use the rules in this section instead.

| Legacy field                    | Track Exercise body                                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `kind`, or omitted              | `kind`. Omitted means `write`. Never `fix`.                                                                    |
| `title`                         | `title` when it matches `shortTitle` (trimmed, 1–120 characters). Otherwise omit it and record `titleOmitted`. |
| `prompt`                        | `introduction`, and the source for `statement`.                                                                |
| `solution`                      | The solution file and `explanation`, via `splitSolution`.                                                      |
| `hints`                         | `hints`, via the tier merge below.                                                                             |
| `language`                      | The program path only. It does not set `runtime`.                                                              |
| `starterCode`                   | The `starter` or `readonly` file below.                                                                        |
| `requiredForPracticeCompletion` | Drop. Practice already ignores it.                                                                             |

`statement.goal` is the `splitPrompt` goal when that string matches `NonemptyText.max(500)`. Otherwise use the first nonempty line of `prompt`, trimmed, and keep the first 500 characters when the line is longer. Record `goalTruncated` when the line is cut. `statement.requirements` is the `splitPrompt` list, keeping at most the first 20 items and dropping any item longer than 5,000 characters. Record `requirementsDropped` when any item is dropped. Use `[]` when none remain. `statement.examples` is the `splitPrompt` pairs, keeping at most the first 10 and dropping any pair whose `input` or `output` is longer than 5,000 characters. Record `examplesDropped`. Use `[]` when none remain. `statement.constraints` is `[]`. `capstone` is `false`.

`statement.estimatedMinutes` and `difficulty` are omitted. The legacy Block has neither.

`checks` is `[]`. There is no `test` file, no `hiddenTest` file, no `runtime` and no `command`.

Hints follow the draft. An omitted `hints` array becomes `[]`. Assign the first hint to `nudge`, the second to `concept`, and the rest, joined by `\n\n`, to `near-solution`. Skip tiers the Block does not have. A merged `near-solution` longer than 50,000 characters is cut to 50,000 characters. Record `hintsTruncated`.

`explanation` is the `splitSolution` explanation. When that string is empty after trim, use the fence answer. `splitSolution` returns the whole `solution` for `explain`, for a solution with no fence, and for an ambiguous split (more than one fence, a nested fence, or no fence map).

Files follow the draft's roles and paths. The path language is `block.language`. For `write` only, a missing `block.language` uses the fence tag from `splitSolution`. `runtimeEntry` in [`packages/core/src/runner.ts`](../../packages/core/src/runner.ts) then receives that language, or `js` when it is still absent, which is the draft's `sourceLanguage || "js"`. A missing language therefore becomes `main.js`. `runtimeEntry` maps `python` and `py` to `main.py`. It maps `javascript` to `main.js` and `typescript` to `main.ts`. Any other language is used as the extension when it matches `js`, `ts`, `mjs`, `cjs`, `mts` or `cts`. `jsx` and `tsx` do not match.

- **write.** A `starter` file whose content is `starterCode`, or `""` when it is absent. A blank starter is valid. A `solution` file. The starter path is the `runtimeEntry` path. An unsupported language has no entry. Use `main.txt` and record `pathUnmapped`. The solution path replaces the first `main` substring in the starter path with `solution`, as the draft's `path.replace("main", "solution")` does, or `solution.txt` when there is no path.
- **predict.** A `readonly` file with `starterCode` when that string contains a non-whitespace character, at the path above. `block.language` is the only path language. The fence tag is not used. When `starterCode` is absent or blank, omit the program file. The solution path is `solution.txt`.
- **explain.** A `readonly` file with `starterCode` when that string contains a non-whitespace character. The draft uses `main.txt` when `runtimeEntry` has no path. Omit the program file when `starterCode` is absent or blank. The solution path is `solution.md`. Do not use role `starter`.

The solution file content is the `splitSolution` answer when it contains a non-whitespace character. Otherwise it is the whole `solution`. A solution that is blank after trim cannot be mapped. The dry-run records `blankSolution` and apply aborts. The same abort applies when `prompt` has no nonempty line (`blankIntroduction`).

### Validation exception

Author Tools keep today's rules. `create_track_exercise`, `update_track_exercise` and an inline `ExerciseV2Input` still require executable Checks on `write` and `fix`, a `difficulty`, `statement.estimatedMinutes`, an introduction of at most 5,000 characters, hint text of at most 5,000 characters, file content of at most 12,000 characters and a rubric on `explain`.

Mark an operator-written row with `track_exercises.migration = 'legacy'`. The column is null for an authored Track Exercise and for a Track Exercise an Owner migrated from Exercise v2. A check constraint allows only null and `'legacy'`. The column is outside the body, so it stays out of the [Block Hash](0056-track-exercises.md), as position and Lesson links do. Author Tools cannot set it. A body replacement that passes `TrackExerciseInput` clears it. An edit of position or Lesson links keeps it.

Only a marked row may use the following exceptions.

1. **Write without executable Checks.** Suspend "Track Exercises require executable Checks for write and fix". `checks` stays `[]`, and `runtime` and `command` stay unset. `validateExercise` already allows a `write` with a starter, a nonblank solution file, empty Checks and no runtime when there are no test files. The mapper never emits `fix`.
2. **No invented Statement labels.** `difficulty` and `statement.estimatedMinutes` may be absent. The capstone rule does not run without `estimatedMinutes`. The Track Exercise page omits difficulty and estimated minutes when the fields are absent. `exerciseV2Issues` compares `statement.estimatedMinutes > 10`. An absent value does not warn `exercise_too_long`.
3. **Explain without a rubric.** Suspend "Supply at least one rubric criterion for explain". The reference is the solution file and `explanation`.
4. **Predict without a program.** When the readonly file is omitted, suspend "Show the program in a readonly or test file for predict".
5. **Legacy lengths.** `introduction` may be the full `prompt` (legacy markdown, at most 50,000 characters). Each hint `text` may be at most 50,000 characters. Each file `content` may be at most 50,000 characters, the legacy `starterCode` and `solution` maximum. The files of one task may total 100,000 characters, covering one program file and one solution file at that maximum. `MAX_CODE_GROUP_LENGTH` stays 50,000 for ordinary Exercises.

Hint order needs no further exception. The three-tier merge already satisfies "Order hints from nudge to concept to near-solution, at most one per tier". Goal, requirements, examples and constraints stay inside the current statement schema by the cut and drop rules above.

`validate_exercise` is unchanged. A `write` with no tests already returns `exercise_not_verified` with reason `no_checks` and does not call the Runner. A marked `predict` with one visible Node or Python file still dry-runs that program.

### Assessment

A marked Exercise accepts a text `answer` for its one task, whichever `kind` it has. `checkTrackExercise` saves that answer with a null report and does not call the Runner. `files` and `prediction` are rejected before `runAnswer`, with `RangeError` "This Step has no executable Checks." A marked `predict` is not compared to stdout.

`submit_exercise_attempt` returns the saved attempt and the reference already stored on the body: solution files and `explanation`, in the `solution` object `reveal_exercise_solution` already returns. Saving does not set an outcome. The learner and the agent see the reference after the answer is stored, which is the legacy unlock on first save, and then assess it.

`assess_exercise_attempt` records `got-it` or `not-yet` with `self` or `agent_review`. It still rejects `partly` and `test_execution` on a Track Exercise. `passedStep` treats a marked task as it treats `explain`: a `got-it` with a null report and an assessment method other than `test_execution` passes the Step. `recordSolves` and the Track Exercise read both use that predicate, so the mark has to be available to them and not only the body.

`reveal_exercise_solution` is unchanged. The first reveal closes the Exercise as **Solved with help**.

When the author replaces the body and the mark clears, a `write` needs executable Checks, a `predict` is compared to stdout and an `explain` needs a rubric.

### Placement, Translations and history

After the body is mapped, follow the writes in `migrateLessonExercises`. Process Lessons in `(user_id, lesson_id)` order and Blocks in stored array order. Append one Track Exercise to every Track whose `track_topics` row contains the Lesson's Topic. `unlockedBy` and `relatedLessons` are the source Lesson id alone. Position starts at the locked count of `track_exercises` on that Track. Inside one Lesson, add the number of Blocks already converted, as `parent.position + conversions.length` does today. Across Lessons in the same transaction, keep a running count per Track so `(track_id, position)` stays unique. Insert `track_exercise_sources` (`user_id`, `track_id`, `exercise_id`, `lesson_id`, `block_id`). The unique key `track_exercise_sources_origin` on `(lesson_id, block_id, track_id)` makes a retry create no second row.

Call `recordSolves` with `sourceAttempts` for that Lesson and Block id. It inserts **Solved** only when `exercise_hash` equals the new body's Block Hash and `passedStep` matches. The mapped body is a different hash from the legacy Block, so existing attempts stay linked and do not become Solved. `present` reports them as `outdated`. Leave the attempt rows in place. The `exercise_attempts_target` check requires either a Lesson target (`lesson_id` and `block_id`, no `exercise_id`) or a Track Exercise target, not both. History already unions the two through `historyScope` and `track_exercise_sources`, including attempts with no Track context. A past `partly` stays on the old row and does not pass `passedStep`. An earlier solution view does not grant Solved with help, as [ADR 0056](0056-track-exercises.md) already decided.

Copy a Lesson Translation onto `track_exercise_translations` only when `blocks[blockId].exercise` and `sourceHash` are set. That is the copy in `migrateLessonExercises`, and it is the Exercise v2 shape from `ExerciseTranslationFields`. A legacy Translation stores `title`, `prompt`, `solution` and `hints` on the translated Block (`textKeys.exercise` in [`packages/core/src/translation.ts`](../../packages/core/src/translation.ts)) and has no `exercise` object. Leave that language untranslated. The original body is the fallback. On 2026-12-16 no Lesson Translation contained an Exercise Block, so this job writes no Translation rows.

Remove the mapped Blocks from the Lesson and from each Lesson Translation's block map in the same transaction, and advance that Lesson's revision once. A stale Translation keeps its stale `source_revision`. Exercise v2 Blocks in the same Lesson stay.

### check_track warning

Add warning `exercise_auto_migrated` for each Track Exercise with `migration = 'legacy'`. Severity is warning. `ok` stays true. Set `exerciseId`. `patchPath` is `checks` for `write`, and `statement.goal` for `predict` and `explain`.

- **write.** "This Exercise was auto-migrated from a legacy Block and has no executable Checks. Add Checks so the server can assess it."
- **predict and explain.** "This Exercise was auto-migrated from a legacy Block. It is still assessed against the reference. Checks do not apply to this kind."

Place the code in `CODE_ORDER` immediately after `exercise_block_not_migrated`. Keep the existing static warnings. A marked `write` also reports `exercise_too_few_checks`, and `exercise_no_hints` or `exercise_single_hint_tier` when the hint list is that short. A non-explain task with no examples reports `exercise_without_examples`. `check_track` still does not run Exercise tests.

`exercise_legacy_format` and `exercise_block_not_migrated` remain for Blocks the job has not removed.

**Amendment, 2026-12-16 ([#393](https://github.com/startodel/startodel/issues/393)).** Only `write` and `fix` Steps now trigger `exercise_without_examples`. Statement examples apply to their solutions only. For `predict`, `validate_exercise` still checks the reference prediction against stdout but never runs examples against the visible program.

### Verification and rollback

[#423](https://github.com/startodel/startodel/issues/423) removes the in-Lesson Exercise card and the `exercise` Block type. Start it only after both queries return zero:

```sql
select count(*) from lessons as l
cross join lateral jsonb_array_elements(l.blocks) as b
where b->>'type' = 'exercise';

select count(*) from lesson_translations as t
cross join lateral jsonb_each(t.blocks) as e
where e.value->>'type' = 'exercise';
```

The first query counts Exercise v2 Blocks as well as legacy Blocks. A remaining Exercise v2 Block is still the Owner's `migrate_lesson_exercises` migration. The operator job does not delete it, and #423 stays blocked while either count is nonzero.

A failure before commit leaves the database unchanged. Take a logical backup immediately before apply. Restoring that backup is the rollback after commit. Do not reconstruct Lesson Blocks from Track Exercises: the Lesson revision, Block order and Translation maps are not a round trip, and a new attempt may already use `exercise_id`.

## Consequences

The platform migrates the remaining legacy in-Lesson Exercises once, with a reviewed dry-run and one transaction. Owners keep `draft_exercise_migration` and `migrate_lesson_exercises` for any legacy or Exercise v2 Block still present when the job runs. New practice is still a Track Exercise with executable Checks on `write` and `fix`. **Historical ([#423](https://github.com/startodel/startodel/issues/423) has landed).** `draft_exercise_migration` and `migrate_lesson_exercises` are retired. Create new practice with `create_track_exercise`.

Learners open the migrated task on the Track Exercise page. The in-Lesson Block is gone. The card and the Block type remain until #423. Past agent assessments do not become Solved. The next answer is assessed against the stored reference. The first reveal closes the Exercise as Solved with help. **Historical ([#423](https://github.com/startodel/startodel/issues/423) has landed, [ADR 0056](0056-track-exercises.md)).** `migrate_lesson_exercises`, `draft_exercise_migration` and the in-Lesson card are retired. Track Exercises are the only Exercise format. Create one with `create_track_exercise` and read attempts with `list_exercise_attempts`.

`check_track` tells the author that the Exercise was auto-migrated. For a `write`, the author adds Checks and replaces the body, which clears the mark. For `predict` and `explain`, Checks stay empty. Replacing the body with one that passes `TrackExerciseInput` clears the mark.

The implementation that ships the job updates `docs/agent-guide` and regenerates the guide and skills in that change, as [ADR 0053](0053-code-runner-service.md) requires when learner-visible behavior changes. This record does not.
