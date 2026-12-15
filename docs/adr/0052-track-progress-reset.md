# 52. Reset exclusive Track progress with learner approval

## Status

Accepted. [ADR 0056](0056-track-exercises.md) removes Exercise scheduling from the reset scope. Exercise Attempts and Track Exercise outcomes remain in scope.

## Context

A learner wants to study a Track again from the beginning. Leaving a Track preserves results. Lessons can belong to multiple Tracks ([ADR 0007](0007-topic-graph-and-catalog.md)). Mastery, Reviews and Grill Questions use the learner’s Topic of the same slug ([ADR 0044](0044-enrollment-replaces-fork.md)). Deleting those rows by Track membership alone can erase independent work. An answered Grill Question can still schedule a Review after its session finishes.

## Decision

`request_track_reset` accepts one Track UUID. Use the MCP credential’s learner and an owned Track or active Enrollment. Return the handle, Track identity, affected counts and conflicts from a read-only snapshot. Only a nonempty, exclusive scope receives a ten-minute link. The Tool has no approval argument.

Check every Topic against owned Tracks and all Enrollments, including left and revoked ones. Refuse a shared Topic or slug, an existing personal Topic predating the Enrollment or membership, another personal Lesson on the slug, independent Lesson evidence, or progress predating membership. Refuse Exercise Attempts with conflicting or missing Track context and GrillSessions whose questions cross the boundary, including trackless sessions referring to a target Topic. Check the same rules again on approval.

Sign a digest of the learner, Track, access, memberships, Topics, Lessons and affected row identities and versions. Include the deadline in the signature. Use PostgreSQL `xmin` as in Practice so an edit with unchanged counts invalidates the request. The Session page verifies the snapshot and returns a separate approval value bound to the same Session. Require a Session, the configured exact Origin, a JSON POST and the approval value. Keep the page private, uncached and unframeable.

In one transaction lock the learner, workspace membership and content, and Grill rows before rechecking the snapshot. New child writes require foreign key locks. Existing study writes serialize on Topic anchors. Queue reads that can schedule work acquire a learner key-share lock before deriving eligible Topics. Refuse a busy or changed scope. Delete only the reviewed IDs under the learner’s key. Quiz Re-asks and Grill Questions cascade from their parents. Removing the questions makes late judgments harmless. Replaying a request cannot match the deleted row identities.

## Consequences

Keep the Enrollment and content, including empty Topic anchors, Translations, visibility, Flags and Audits. Progress, the Dashboard and Author Analytics read the remaining rows. There is no archived run, replacement learner or synthetic activity. Other Tracks may still determine the global Next Step.

The model records current associations, not a complete history of deleted memberships. A reset covers only identifiable current members. Never widen deletion to recover orphaned evidence. A conservative conflict can prevent a legitimate reset. A new study submission after deletion is new work, including a Quiz or Exercise resubmitted after its original delivery ID was erased.
