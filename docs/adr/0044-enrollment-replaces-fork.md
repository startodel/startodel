# 44. Enrollment replaces Fork

## Status

Accepted. Supersedes the Fork rules in [ADR 0015](0015-public-read-layer.md) (the fork count, Public Forks, Forked From attribution and the Fork transaction) and the direct-Fork scope of [ADR 0041](0041-author-analytics.md) (the learner unit and the Lesson edit history). Replaces the Fork provenance routes of [ADR 0032](0032-lesson-feedback-flags.md) and [ADR 0037](0037-public-lesson-routing.md).

## Context

A Fork deep-copies a Public Track into the learner’s Topic Catalog. The copy never changes when the author improves the original, so a learner keeps studying stale Lessons unless a merge feature is built. Merging, “new version” markers and “take the author’s version” would add a second content model to every reader, Translation, check and analytic. A copy is also a published artifact the learner can edit and republish, which conflicts with a Track whose access the author controls ([#261](https://github.com/startodel/startodel/issues/261)).

What a learner actually owns is personal state: reads, answers, Mastery, Reviews, Grill results and Flags. That state does not need a copy of the content.

## Decision

A learner **enrolls** in a Track. An Enrollment references the original Track. Content lives only with its author, and an author’s edit reaches every enrolled learner on the next read. There are no copies, merges, version markers or “take the author’s version” action.

**Personal state stays with the learner.** An Enrollment holds Lesson Progress, Quiz and Exercise Attempts, Grill and Review results and Mastery. Mastery stays per Topic Slug in the learner’s Topic Catalog, as today. A Topic of the enrolled Track resolves to the learner’s Topic of the same slug, created empty on first write. Mastery already earned on a same-slug Topic therefore counts. Lessons, Blocks, Terms, Translations, the Track Graph and Topic text come from the author’s Track. Review and Practice for a slug read Quiz questions from the Lessons of the learner’s enrolled Tracks that contain it.

**Learners cannot edit enrolled content.** Every write tool and route scopes to the Owner’s own rows, so a Lesson of an enrolled Track rejects edits. Feedback goes through Flags.

**No derived Tracks.** Each Track stands alone. Fork, “copy as my own” and remix are removed, and so are Public Forks and Forked From. Only an original Track can be enrolled in, and the Owner cannot enroll in their own Track. Enrolling is idempotent and a second request returns the existing Enrollment. The visibility rules of [ADR 0015](0015-public-read-layer.md) gate new Enrollments, and [ADR 0045](0045-author-mode.md) grants an Enrollment in an Invite Track through the same operation.

**Data model.**

- `enrollments(id, user_id, track_id, left_at, revoked_at, created_at, updated_at)`: `user_id` is the learner. `left_at` is null while the learner is enrolled. Revoking an Invite Code sets both `left_at` and `revoked_at`. Redeeming a fresh code clears both. `track_id` references `tracks(id)` and cascades. `(user_id, track_id)` is unique. The Owner of the Track cannot be the learner (checked in `forUser`).
- Learner rows that point at an author’s Lesson or Track carry the author’s Owner next to the ID and keep the composite foreign key of [ADR 0011](0011-composite-ownership.md). `lesson_progress`, `quiz_attempts` and `exercise_attempts` gain `lesson_owner_id` with the key `(lesson_owner_id, lesson_id)`. `exercise_attempts` and `grill_sessions` gain `track_owner_id` with `(track_owner_id, track_id)`, the pattern `lesson_flags` already uses. A row’s foreign Owner must be the learner or the Owner of a Track the learner is enrolled in. `forUser` enforces that rule in the same statement, and each new relationship gets a two-User isolation test.
- `tracks` loses `forked_from_track_id`, `forked_from_login`, `forked_from_slug` and `tracks_fork_source_idx`. `fork_lesson_sources` and `lesson_flags.from_fork`, `source_track_id` and `source_lesson_id` are dropped.
- Reads of an enrolled Track go through an enrollment reader that checks the Enrollment, Topic membership and both endpoints of each TopicEdge. It returns full Blocks, as the Fork-only Lesson projection did, and is unavailable to public handlers.

**Flags.** A Flag always sits on the author’s Track, Lesson and optional Block. The reporter keeps reading and withdrawing their own Flag. The author inbox selects Flags through the author’s own Tracks, so the source route of [ADR 0032](0032-lesson-feedback-flags.md) is gone. One open Flag per reporter, Track, Lesson, Block and kind still holds.

**Author Analytics ([ADR 0041](0041-author-analytics.md)).** The source Track Owner sees every Enrollment of an original Track, one learner per Enrollment, including after unpublishing and including learners who left. A left learner counts in the history and is shown as left with the leave date. The projection keeps the public handle, avatar and enrollment date, and the progress, Quiz and Exercise answers, Grill and Review results listed in ADR 0041. Profile answers, notes, email and provider identities stay outside it. The Lesson edits section, the `mapped` flag and the per-Lesson provenance join are dropped. Reads, attempts and Flags are read directly against the author’s Lessons. Topic reach, Mastery and Review results join the learner’s Topic by slug. The Question Hash rules are unchanged, so answers to a question the author later changed stay counted as outdated. The Session route and the MCP Tool take an Enrollment id in place of a Fork id.

**Public surfaces.** A Public Track page shows the viewer as owner, enrolled learner or guest. The action reads “Начать трек” and the learner’s list “Мои треки”. The public Track response drops its list of Forks and the Forked From line. A public Lesson redirects an enrolled reader to `/lessons/{id}?track={slug}` with the author’s own Lesson ID, so no mapping is needed ([ADR 0037](0037-public-lesson-routing.md)). The Active Track of [ADR 0040](0040-active-track-next-step.md) ranks Enrollments and authored Tracks by the latest Lesson read among their member Topics.

**Leaving and unpublishing.** Unenroll sets `left_at` and keeps every read, attempt, result and Mastery. Enrolling again clears `left_at`, so the learner resumes from the same state. Unpublishing a source blocks new Enrollments and public reads. Existing Enrollments keep reading and studying. Revoking an Invite Code ends one Enrollment on purpose ([ADR 0045](0045-author-mode.md)).

**Workspace slugs and Topics.** `/tracks/{slug}` resolves the Owner’s own Track first, then an Enrollment, and slug allocation avoids the slugs of Tracks the Owner is enrolled in. An Enrollment shows only the author’s Lessons and reads Topic titles through the author’s Track. Personal Lessons of a same-slug Topic stay in the learner’s catalog.

**Wording.** The word Enrollment appears in code and documents only. The interface uses «Начать трек» and «Мои треки».

**Migration.** One Drizzle migration converts every existing Fork and leaves no dual model. Application and migration ship in one change, with the old fork code, routes, tools and tables removed in it.

For each Fork `F` owned by learner `L` whose source `S` is an original Track:

1. Insert an Enrollment `(L, S)` with the creation time of `F`.
2. Re-point Lesson Progress, Quiz Attempts and Exercise Attempts from each copied Lesson to its source Lesson through `fork_lesson_sources`, and set `lesson_owner_id` to the author. Block IDs are unchanged, because a copied Block keeps its source ID, and Quiz Reasks follow their Attempt. An Attempt whose Block the learner changed stays attached to the source Lesson and counts as outdated by Question Hash. If two Forks of the same learner map to one source Lesson, keep the earliest read time for that Lesson.
3. Move `exercise_attempts.track_id` and `grill_sessions.track_id` from `F` to `S`, with `track_owner_id` set to the author.
4. Leave Mastery, ReviewItems, review results, Topic opens and Grill Questions untouched. They key to Topics in the learner’s catalog, and those Topics, including the ones the Fork created, stay as the slug anchors.
5. Move each Flag that has a source Lesson to the source Track and Lesson with the author as Owner. Its Block ID stays only if it is in the recorded block list and still exists in the source Lesson, otherwise the Flag is deleted. When two open Flags then share a reporter, place and kind, keep the newest. Delete Flags with no source Lesson.
6. Delete the copied Lessons, their Translations, `track_topics`, `track_translations` and the Track `F`. Keep TopicEdges, which are catalog data as they are after any Track is deleted. Keep Lessons the Fork did not copy, such as personal Lessons of a reused Topic. They stay in the learner’s catalog with their history.
7. Drop the Fork columns and `fork_lesson_sources`.

A Fork whose source no longer exists, or whose source is itself a Fork, has nothing to enroll in. It becomes an ordinary Track of its Owner with its content untouched, and only the attribution columns are dropped.

Before merging, run the migration on a restored copy of production data and compare per learner: Lessons read, Quiz and Exercise Attempt counts, Mastery per slug, ReviewItems and due times, Grill results and open Flags. All figures must match, except for rows deleted on purpose. Lesson edits by learners are discarded by decision, and the comparison covers learning progression only.

## Consequences

The author’s edits reach learners at once and there is one content model. A learner’s progress survives edits of the original. A Lesson the author removes drops out of the Enrollment, and deleting it also deletes the learner’s reads and answers on it. A Topic whose slug the author renames starts without Mastery for learners, because Mastery follows the slug. Deleting a Track ends its Enrollments, and the learner keeps Mastery and Reviews of their Topics.

Public Fork pages and their slugs stop resolving after the migration. The implementation PR rewrites the Terms of Use section about Forks and bumps the terms version. The public profile heatmap counts the Owner’s Public Tracks only, so study of an enrolled Track shows there only when private activity is included. Learner Lesson edits, Public Forks and the fork-only Lesson projection are gone. Per-Lesson notes are out of scope and may become a separate feature.
