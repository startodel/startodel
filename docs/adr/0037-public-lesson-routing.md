# 37. Route a public Lesson to the reader's workspace

## Status

Accepted. Extends [ADR 0015](0015-public-read-layer.md), [ADR 0029](0029-public-track-urls.md) and [ADR 0034](0034-public-track-story.md).

## Context

A Lesson in a Public Track has a shareable preview. Study takes place in the Owner's workspace. A Fork is a snapshot with its own Lesson IDs, and the source can gain Lessons after the Fork.

## Decision

Keep the preview at `/t/{slug}/lessons/{id}` and the workspace at `/lessons/{id}?track={slug}`. After resolving the public language, the page calls the private Session endpoint `/api/tracks/{slug}/lessons/{id}/viewer` for signed-in readers. It sends a server-side 302 to the Owner's Lesson or to the learner's copy in a Fork. The table `fork_lesson_sources` maps the public Lesson ID to the copied Lesson ID within that Fork. Both redirects use the destination Track Slug and preserve the UI language.

Guests and learners without a matching copy see the preview. Its Start Track button opens the Public Track's existing start flow.

## Consequences

The public API and cacheable anonymous HTML contain only public data. Responses that depend on the Session use `private, no-store`. Unifying preview and study under one URL would risk exposing private learning data through shared caches and would obscure which version a learner is studying as the Fork and source diverge.
