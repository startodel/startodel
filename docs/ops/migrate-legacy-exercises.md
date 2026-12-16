# Move legacy Exercises to Track Exercises (upgrade through 0050)

**Before upgrading to 0051**, stop content writes and run both verification queries below. If either count is nonzero, stay on #429. Follow this runbook for legacy Blocks, and have the original Owner migrate Exercise v2 Blocks with `migrate_lesson_exercises` on that version. Investigate any orphan Translation rather than deleting it. Verify both counts again before continuing. Migration 0051 enforces both gates with constraints, never by rewriting content. The old command and the old Tools are not available after the upgrade. A new installation needs no manual migration.

[ADR 0058](../adr/0058-auto-migrate-legacy-exercises.md) defines this one-time operator job. Run from a trusted checkout of [#429](https://github.com/startodel/startodel/tree/f74d9b5f2891354adde553f1a1dc9b679646d3ee) (`f74d9b5f2891354adde553f1a1dc9b679646d3ee`) with the pinned Node and pnpm, workspace dependencies installed, migration 0050 applied and the patched application ready. It is not a startup action, an MCP Tool or an author command. There is no Owner filter. It covers **all** remaining Legacy Exercises, including public Tracks. One Block can produce more than one Track Exercise.

## Check whether the operator command is safe here

On #429 a legacy Translation containing only prompt, hints or solution does not have the structured Exercise fields used for copying. **Stop before apply** if the following query reports a nonzero count. Preserve the originals and resolve them in a separate reviewed migration first. The command removes the source entry even when it cannot copy its text.

```sql
select count(*) as unsafe_translations
from lesson_translations t
join lessons l on l.id=t.lesson_id and l.user_id=t.user_id
cross join lateral jsonb_array_elements(l.blocks) b
join lateral jsonb_each(t.blocks) e on e.key=b->>'id'
where b->>'type'='exercise' and b ? 'prompt'
  and (e.value->>'sourceHash' is null or e.value->>'exercise' is null);
```

Proceed only when this count is zero.

## Back up and review privately

1. Confirm the target database independently. Configure `DATABASE_URL` using the secret store. Configure PostgreSQL client tools for the **same database** via a protected service and password file. Do not put credentials in command arguments. Keep all files below in a private, encrypted directory outside the checkout, never in CI artifacts, chat, logs or a PR. The report includes Owner ids, titles, private tasks and solutions.
2. Pause writers, including application replicas, background jobs and other operators. Keep them paused through verification. Take a logical backup first and verify it restores on an isolated database. Use fresh filenames. If writes resume before apply, repeat the backup and review.
3. Run the read-only, repeatable-read preview. Check every source, its resolved kind and body, all destination titles and zero-based positions, all omissions, truncations and unmapped paths in `notes`, and `remainingV2`. Counts are by source Block, not destination. Stop on any `blocked` row, unexpected change or unclear mapping. Fix the source or membership separately and review a new dry-run. No historical census is a limit.

```sh
umask 077
pg_dump --format=custom --file="$PRIVATE/before.dump"
pnpm db:migrate-legacy-exercises dry-run > "$PRIVATE/preview.json"
```

## Apply once and verify

Proceed only after review and with a current verified pre-apply backup. The command recomputes under locks; it does not read the report or compare a digest. If anything could have changed, stop and preview again with writes paused. Apply is one transaction. A blank prompt, blank solution, unmappable Block, ambiguous origin or missing destination aborts the batch. A connection loss near commit requires verification before retrying.

```sh
pnpm db:migrate-legacy-exercises apply
pnpm db:migrate-legacy-exercises dry-run > "$PRIVATE/after.json"
```

Compare applied counts with the review. Expect no remaining legacy Blocks and no additional writes on a rerun. Check destination counts, links and Lesson revisions against the report. Earlier attempts stay attached to their Lesson and appear in history, not as new Solved outcomes. An auto-migrated task takes a text answer against the stored reference. The new warning is expected until the Owner replaces its body.

Run both gates below. **Do not start #423 unless both are zero.** These count all Exercise Blocks, not just legacy ones. Remaining v2 Blocks belong to the original Owner's `migrate_lesson_exercises` flow; investigate leftover Translations rather than deleting them.

```sql
select count(*) from lessons as l
cross join lateral jsonb_array_elements(l.blocks) as b
where b->>'type' = 'exercise';

select count(*) from lesson_translations as t
cross join lateral jsonb_each(t.blocks) as e
where e.value->>'type' = 'exercise';
```

## Rollback

A failure before commit rolls back the transaction. After commit, keep writers stopped and restore the verified backup to a clean database using the standard recovery procedure (`pg_restore --exit-on-error --dbname=... "$PRIVATE/before.dump"`). Verify it and switch back before reopening writes. **Restoring the backup discards all later writes.** If writes have resumed, stop, preserve the current database, and obtain an explicit recovery decision before any cutover. Never reconstruct Lesson Blocks from Track Exercises: order, revisions, Translation maps and new attempts cannot be round-tripped.
