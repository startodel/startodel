# 73. Publish a reviewed Board version by link

## Status

Proposed

## Context

An Owner may want to share a particular explanation while continuing to change a [private Board](0065-private-boards.md). The working document, operation receipts and private sources can all reveal information outside that explanation. A future Lesson needs a stable reference that cannot change underneath the reader.

## Decision

Keep the Board private. In its outline, the Owner can open **Public links**, preview a saved revision, check the text and explicitly publish it. Anyone with the resulting link can view that version, including signed-out readers. The Owner can keep multiple versions accessible and revoke each link separately. There is no public list.

The Session calls below use the Board's Owner predicate, same-origin JSON writes and missing-or-foreign 404. They are outside MCP account access.

| Endpoint under `/api/boards/:id` | Contract                                                                                                                                                                                                                         |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /publications`              | Returns active `items` with `versionId` and draft `revision`, current Terms Acceptance as `accepted` and a `preview` with `snapshot`, `revision` and `review`. Preview is null for an empty Board or an already active revision. |
| `POST /publish`                  | Send `{review, confirm: true}`, adding `acceptTerms: true` only with explicit consent. Returns `{versionId, revision, revoked}`. A stale review or missing acceptance gives 409.                                                 |
| `POST /revoke`                   | Send `{versionId}`. Returns that version ID and revision even on a retry. The link cannot be reactivated.                                                                                                                        |

The server builds the [strict snapshot](../../packages/core/src/board.ts) from the current Board. Only the name, node kinds and coordinates, edge kinds and connections, labels, explanations and ordered focus steps survive. Replace authored IDs with local IDs. Keep evidence, source locations, presenter notes, Owner and Board IDs, timestamps and edit history out of the snapshot. The Owner reviews all public text, including any URLs written directly in it. The renderer treats that text as inert.

A review digest covers the Board ID, revision, exact projection, current terms version and number of earlier issues of this revision. It is an idempotency key. Authorization always comes from the Owner's Session. Under the Board lock, look up the receipt first, then regenerate the preview and check the digest. Commit [Terms Acceptance](0030-terms-acceptance-history-and-published-terms-version.md) and publication together. At most one link per revision can be active. A retry of a revoked issue returns its original ID with `revoked: true`. A fresh review can issue a new link. Publication and revocation leave the private revision, undo history and revision events untouched.

### Reference and read contract

Pin the exact random UUIDv4 `versionId` in a Board Block. Resolve it through `publicReader(db).boardVersion(versionId)` at read time. A missing, revoked or unsupported version is unavailable. Never substitute another version or fetch the draft. The snapshot's `v: 1` identifies the wire schema only.

`GET /api/public/boards/:versionId` returns the strict snapshot only. The reader at `/b/:versionId` or `/ru/b/:versionId` uses that same projection for every viewer. It opens no Board stream. Keep page, locale redirects, API and missing results private to the browser with `private, no-store`. Suppress referrers, indexing, sitemap entries and page-visit collection. Recheck access on return to a tab or a restored history entry.

## Consequences

Apply additive migration 0066 before enabling the routes. It creates an empty table with cascading composite ownership and a trigger allowing only one revocation. No existing draft is published. Older application instances do not serve these links. Keep the table and trigger on rollback to preserve receipts and revocations. Each issue stores one bounded snapshot until Board or Owner deletion.

Revocation closes subsequent reads. It cannot retract text already delivered, an open page that has not revalidated, or someone else's copy. A link can be forwarded. Operators should keep full version URLs out of proxy logs.

## Lesson Blocks

A Lesson Owner may forward any active public version link, including a link from another Owner. This gives no access to the private Board. Adding or changing a pin validates the UUIDv4 and the strict public snapshot under a shared lock in the Lesson transaction, including dry runs. Store only the stable Block ID, type, version ID, title and caption. Keep identity independent of the Board lifecycle so revocation or deletion cannot remove a Lesson Block or disturb progress. Unrelated Lesson edits remain possible.

The title and caption are Lesson text. Translations preserve the original pin. Changing it changes the Block Hash and Lesson revision. A stale Translation still follows the original pin. The cold reading includes only the inline title and caption. Check the linked resource separately. An unavailable pin produces a normal structural warning in `check_track` and the scorecard. No Board is required for readiness.

Both Lesson readers resolve nearby previews separately through the no-store public API, after the usual Lesson access checks. A Lesson carrying an unlisted pin uses `private, no-store` even for signed-out readers. Keep the snapshot out of Lesson HTML. The small map shows geometry only. Opening it takes the reader to the localized read-only version in a new tab so the Lesson stays in place. A return to the Lesson rechecks the link. If the version is gone the caption remains with an unavailable notice. Supply any required next action in the Lesson.
