# 32. Route Lesson feedback through copied content

## Status

Accepted

Flags now have one recipient, the author of the selected Track. Enrolled learners can flag its Lessons after unpublishing. The Track Owner can resolve a Flag. Its reporter can withdraw it. See [ADR 0044](0044-enrollment-replaces-fork.md).

## Context

A Lesson can belong to several Tracks through its Topic. A Fork copies Lessons with new IDs and retains their Block IDs. It can also reuse an existing Topic with Lessons of its own. Titles, positions and Block IDs alone cannot establish that two Lessons are copies.

## Decision

Capture the destination Track, copied Lesson, source Lesson and original Block IDs in the Fork transaction. Use the existing Forked From Track reference to identify the immediate source. Leave existing Forks without a mapping, including reused Lessons. Matching titles or Block IDs in unrelated Lessons could disclose feedback to another Owner.

Keep one Flag at its original Track, Lesson and optional Block. A learner can update the comment or withdraw their open Flag. Only the learner sees it in the reader. Each author inbox selects Flags through the caller's Tracks. Add the source route only when the mapped Lesson belongs to the source Public Track and the selected Block was copied and still exists there. Recheck source visibility and membership for inbox reads and status changes. Show each author the excerpt and link from their own Lesson.

## Consequences

The Fork Owner can receive feedback on local additions and on content whose source is unavailable. A source Owner can act on feedback without access to the private Fork. The two authors share a resolution and its timestamp. A later Flag on the same content can open a fresh discussion. Reopening an older Flag requires that no open Flag already occupies its place.

## Amendment — Open Flags are scoped to the selected Track

A reporter can have one open Flag per Track, Lesson, optional Block and kind. An absent Block identifies feedback on the whole Lesson. The reader lists the reporter’s open Flags for the selected Track and Lesson. Submitting the same kind at the same place updates its comment. Submitting from another Track creates a separate Flag and evaluates that Track’s Fork mapping. Reopening checks the original Track even when the source Owner requests it from the inbox.

Migration `0031_lesson_flags_track_scope` adds the Track ID to the open-Flag unique index and keeps the existing treatment of a null Block ID. Every row allowed by the stricter previous index satisfies the new one. The migration only replaces the index, preserving every Flag’s recorded Track Owner and source recipients.

## Amendment — Lesson clarity feedback

One tap at the end of a Lesson saves an ordinary whole-Lesson `unclear` or `too-hard` Flag. The reader can add a comment to the saved Flag or withdraw it. The Lesson popover offers error and outdated feedback. Block popovers keep all four kinds. The existing reporting limits, uniqueness and Track Owner inbox apply.

In `get_track_audit`, every Lesson has `learnerFlags: { unclear, tooHard }`. Each count includes open Flags of that kind on the selected Track, both on the whole Lesson and on its Blocks. An absent kind counts as zero. Only the Track Owner can read this audit and use `list_flags` for the comments.
