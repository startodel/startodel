# 32. Route Lesson feedback through copied content

## Status

Accepted

## Context

A Lesson can belong to several Tracks through its Topic. A Fork copies Lessons with new IDs and retains their Block IDs. It can also reuse an existing Topic with Lessons of its own. Titles, positions and Block IDs alone cannot establish that two Lessons are copies.

## Decision

Capture the destination Track, copied Lesson, source Lesson and original Block IDs in the Fork transaction. Use the existing Forked From Track reference to identify the immediate source. Leave existing Forks without a mapping, including reused Lessons. Matching titles or Block IDs in unrelated Lessons could disclose feedback to another Owner.

Keep one Flag at its original Track, Lesson and optional Block. A learner can update the comment or withdraw their open Flag. Only the learner sees it in the reader. Each author inbox selects Flags through the caller's Tracks. Add the source route only when the mapped Lesson belongs to the source Public Track and the selected Block was copied and still exists there. Recheck source visibility and membership for inbox reads and status changes. Show each author the excerpt and link from their own Lesson.

## Consequences

The Fork Owner can receive feedback on local additions and on content whose source is unavailable. A source Owner can act on feedback without access to the private Fork. The two authors share a resolution and its timestamp. A later Flag on the same content can open a fresh discussion. Reopening an older Flag requires that no open Flag already occupies its place.
