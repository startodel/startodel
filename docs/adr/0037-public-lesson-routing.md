# 37. Route a public Lesson to the reader's workspace

## Status

Accepted. Extends [ADR 0015](0015-public-read-layer.md), [ADR 0029](0029-public-track-urls.md) and [ADR 0034](0034-public-track-story.md).

An active learner opens the author’s Lesson ID in the workspace. The public route checks Track membership and redirects to that ID. A learner who leaves sees the public preview while the Track is published. See [ADR 0044](0044-enrollment-replaces-fork.md).

## Context

A Lesson in a Public Track has a shareable preview. Study takes place in the Owner's workspace. A Fork is a snapshot with its own Lesson IDs, and the source can gain Lessons after the Fork.

## Decision

Keep the preview at `/t/{slug}/lessons/{id}` and the workspace at `/lessons/{id}?track={slug}`. After resolving the public language, the page calls the private Session endpoint `/api/tracks/{slug}/lessons/{id}/viewer` for signed-in readers. It sends a server-side 302 to the Owner's Lesson or to the learner's copy in a Fork. The table `fork_lesson_sources` maps the public Lesson ID to the copied Lesson ID within that Fork. Both redirects use the destination Track Slug and preserve the UI language.

Guests and learners without a matching copy see the preview. Its Start Track button opens the Public Track's existing start flow.

The Owner can share the canonical public URL from the Lesson header, to the right of the title, or from the Track header. The public Lesson page keeps Share in the footer next to Start Track. A Public Track, including a Public Fork, uses its own Track Slug and Lesson IDs. A private Fork can share its public source Track. For a copied Lesson it can share the source Lesson only while the provenance row and both Topic memberships still connect the copy to that Public Track. The Share control appears only when the destination has a public language version.

When someone opens a workspace URL, resolve ownership first. The Owner sees their own Track or Lesson, including a private Fork whose slug matches its source. For other visitors, look up a Public Track by its globally unique slug or a public Lesson destination by the supplied Lesson ID. Prefer a direct public membership to a mapped source. A valid public destination receives a 302 in the requested language when available, with the same language fallback as the public page. Workspace query parameters stay out of the public URL.

If there is no public destination, guests receive a 302 to the locale Landing for both private and missing resources. Signed-in non-owners receive 404. Workspace responses use `private, no-store` in all three cases.

## Consequences

The public API and cacheable anonymous HTML contain only public data. Responses that depend on the Session use `private, no-store`. Unifying preview and study under one URL would risk exposing private learning data through shared caches and would obscure which version a learner is studying as the Fork and source diverge.
