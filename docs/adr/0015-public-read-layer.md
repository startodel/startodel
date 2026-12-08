# 15. Public read layer

## Status

Accepted. Superseded in part by [ADR 0044](0044-enrollment-replaces-fork.md): the Fork count, Public Forks, Forked From attribution and the Fork transaction are replaced by Enrollments. [ADR 0045](0045-author-mode.md) replaces the public flag with the visibilities private, invite and public.

## Context

Learners want to share selected Tracks. A Topic can belong to several Tracks, and its Lessons and practice history have one Owner. Publishing a Track must never publish the Owner’s learning record.

## Decision

Keep Session and MCP access to private data scoped by `forUser`. A separate, read-only `publicReader` projects explicit columns into the public types in the core package. An enabled Public Profile is addressed by the Owner’s editable public handle. It shows the handle, name, avatar, optional headline, bio and links even when its list of Public Tracks is empty. By default its heatmap counts daily activity on Public Tracks. The Owner can hide the heatmap, include private activity in its daily totals, or show Topic counts by Mastery level for Public Tracks they have studied. Access to Author Analytics for learners follows [ADR 0041](0041-author-analytics.md) independently of these settings.

Track reads check visibility, Topic membership and both endpoints of each TopicEdge. Lesson reads join through the requested Track to the Lesson’s Topic. Public Lesson Blocks omit Quiz answer keys and explanations and Exercise solutions. Public SSR omits the viewer’s Session payload.

The Landing, legacy login redirects, Public Profiles, Public Tracks, public Lessons, the stream overlay and legal pages in either language vary on Cookie and Accept-Encoding. With no Session cookie they send `public, max-age=60, s-maxage=300, stale-while-revalidate=600`. Any Session cookie, including an invalid or empty one, selects `private, no-store` for HTML and redirects.

The [cache middleware](../../apps/web/server/middleware/00.cache.ts) handles `GET /api/github-stars`, `/sitemap.xml`, `/robots.txt` and `/og/**` before the private-route rule. They send `public, max-age=300, stale-while-revalidate=3600` regardless of cookies. Private routes and all other API requests, including the public learning API under `/api/public/**`, receive `private, no-store`.

Each Track has a stable Track Slug unique within its Owner’s catalog. Allocate from the title, transliterating Russian letters to Latin before normalization (for example, `Основы сетей` becomes `osnovy-setey`). Use `track` for an empty normalized name. Append numeric suffixes for creation conflicts, UUID-shaped names, and reserved route segments. Title-only edits preserve both generated and custom slugs so private bookmarks and published links survive a rename. The private workspace opens at `/tracks/{slug}` or `/ru/tracks/{slug}`. Old UUID bookmarks resolve within the Session Owner and redirect permanently, preserving the query. A UUID-shaped legacy slug resolves by slug when there is no matching owned ID. An explicit slug update must be valid and unique. The migration processes existing rows in creation and ID order. New and migrated Tracks start private.

Count every direct Fork using its source foreign key. Only Public Forks appear in the public list. Store the source author’s public handle and the Track Slug at fork time so attribution survives source deletion. This cross-Owner relationship references the source Track ID with ON DELETE SET NULL. Resolve the current public link by ID, including after a slug change. An unpublished or deleted source retains its captured attribution as plain text.

Fork a Public Track into another Owner’s catalog in a serializable transaction. Retry the whole transaction on a serialization failure or deadlock, up to four retries after the first attempt. Lock the visible source against concurrent unpublishing and deletion. If the recipient already has a Fork of that source, return the existing Track with `created: false`. Otherwise, read the graph through the public layer and create a private Track through the recipient’s `forUser`. Reuse Topics by Topic Slug with their existing content and Mastery. An empty Topic receives the source Lessons. The dedicated fork-only Lesson query checks the same Track visibility and Topic membership and reads complete Blocks so practice works in the copy. It is unavailable to public handlers. Add missing TopicEdges and preserve membership order. Copy no private learning history. Return the new Track with `created: true`.

Publishing requires Terms Acceptance for the current version. The Session operation updates the owned Track and, when explicitly requested, records the terms version and acceptance time in one transaction. MCP can check acceptance and unpublish. Only the learner can accept in the app. The English and Russian legal documents share a version checked at build time.

[ADR 0030](0030-terms-acceptance-history-and-published-terms-version.md) extends Terms Acceptance with onboarding consent, history and the internal version at publication.

## Consequences

Publishing a Track makes future edits to its member Topics’ Lessons visible too. Unpublishing closes public reads at the origin immediately. Cached previews and anonymous pages can remain visible until their cache windows expire. Under ADR 0044, unpublishing also closes new Enrollments. Existing learners retain access to the author’s current Lessons. Updating legal documents requires a version bump and acceptance before the next publication. Self-hosted operators govern their own instances.
