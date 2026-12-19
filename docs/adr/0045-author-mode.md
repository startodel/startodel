# 45. Author mode: invite Tracks and the content audit

## Status

Accepted. Extends [ADR 0015](0015-public-read-layer.md) with a third visibility and [ADR 0044](0044-enrollment-replaces-fork.md) with a second way to obtain an Enrollment. Implements [#261](https://github.com/startodel/startodel/issues/261).

Extended by [ADR 0049](0049-subject-audits.md).

## Context

An author can share a Track only with everyone or with no one. Some Tracks are sold outside Startodel and must reach only the people who paid, and the author wants to open one only when its Lessons are accurate. The Enrollment of ADR 0044 already gives each learner a view of the author’s own Track, so access control, a quality gate and a way to hand out access are all that is missing. Payment stays outside Startodel, and codes are handed out manually or through MCP.

## Decision

**Author.** The author is any Owner of an original Track of their own. There is no role. The author zone lives in the existing Owner workspace and shows only on Tracks the viewer owns. A learner never sees it.

**Visibility.** A Track is `private`, `invite` or `public`. One Drizzle migration adds `tracks.visibility` (not null, check in the three values), sets `public` where `tracks.public` is true and `private` elsewhere, and drops `tracks.public` with its indexes. Every reader and writer of the boolean moves to the enum in the same change, so no dual model remains. The rules of ADR 0015 and 0044 hold for `public`, and `private` is unchanged. `invite` and `public` both require Terms Acceptance for the current version. Invite and Public Tracks share the unique slug at `/t/<slug>`. Any transition is allowed except that moving to `invite` passes the Invite Gate below. Moving to `private` or from `public` to `invite` blocks new reads and Enrollments but never ends one, as in ADR 0044.

An invite Track is unlisted. It is absent from the catalog, search, Public Profile lists, the sitemap and the Landing, and its page is `noindex`. A guest, and any learner without an Enrollment, gets a story projection of the title, description and author, plus an “I have a code” field. Topics, Lessons, the Track Graph and Quiz keys are not returned. The Owner and enrolled learners read it like a Public Track.

**Invite Codes.** `invite_codes(id, track_id, owner_id, batch_id, label, code_hash, code_tail, redeemed_by, enrollment_id, redeemed_at, revoked_at, created_at)`. `track_id` references `tracks(id)`, cascades and carries the composite Owner key of ADR 0011. `code_hash` is a unique SHA-256 hash of a random 80-bit code, shown to the author once at issue time together with `code_tail`, the last four characters. A code is personal and single-use. The first account that redeems it is stored in `redeemed_by`, and the code never binds to another account. Redeeming is an extension of the enroll operation of ADR 0044 with an optional `code`, rate limited per account and per client address. On an invite Track an Enrollment is created only by a valid code. The same account redeeming its own non-revoked code again, or pressing “Начать трек” after leaving, resumes the Enrollment. An Enrollment of a Public Track needs no code, and a code redeemed against a Public Track grants nothing.

The author issues codes in batches with a label and sees every code with its status: unused, redeemed (with the account’s public handle or name and the date) or revoked. The author can hand codes out manually or through MCP.

**Revoking.** `enrollments` gains `revoked_at`. Revoking a code sets its `revoked_at`, sets the Enrollment’s `left_at` and `revoked_at` to the same time and keeps every read, answer, result and Mastery, so Author Analytics shows the learner as left and revoked with both dates. Revoking an unused code makes it unredeemable. A revoked learner cannot resume with the old code. A new code redeemed by the same account clears `left_at` and `revoked_at` on the same Enrollment, so history continues. This differs from unpublishing, where existing learners keep access.

**Content audit.** The reviewer is an agent-side skill in the author’s own agent. The server never calls an LLM. It stores what the agent reports and computes the rest. “Review” already means a Leitner Review, so the concept is a **Content Audit**.

- A **Block Hash** is the SHA-256 of the UTF-8 canonical JSON of a Block without its `id`. For a Quiz option with only text, use its text string in the hash input. An option with feedback contributes both fields as an object. Sort object keys recursively and preserve array order and string content. Translations, the Lesson title, summary, Terms and Block order are outside it, and a Quiz question keeps its Question Hash for answer matching ([ADR 0041](0041-author-analytics.md)).
- `audit_runs(id, owner_id, track_id, connection_id, created_at, finished_at)` records one pass of the agent over a Track. The authenticated OAuth Connection supplies `connection_id`. An MCP Token leaves it null. `block_audits(id, run_id, owner_id, lesson_id, block_id, block_hash, level, category, comment, created_at)` is append-only and holds one **Block Audit** per Block per run. `level` is `green`, `yellow` or `red`. `category` is `facts`, `code`, `fluff`, `gaps` or `clarity`. Pick the most important one. Use `clarity` when the material is correct but its explanation, pacing or prerequisite continuity is unclear for the Track audience. The same categories apply to Subject Audits. `category` and `comment` are required for yellow and red, optional for green. `(owner_id, lesson_id)` carries the composite key of ADR 0011. Deleting a Lesson or Track cascades to its audits.
- A Block is **checked** when its latest Block Audit has the Block’s current Block Hash, and **unchecked** otherwise. Nothing is reset by a write. Any edit of a Block changes its hash, so its audit stops matching. Moving a Block or editing a Translation does not. Block Audits of a Block that no longer exists are ignored.
- The agent sends the hash it audited with every verdict. The server rejects a verdict whose hash is no longer current, so a Block edited mid-run cannot be marked green.
- The fix loop is agent-side: audit, edit the yellow and red Blocks, audit the changed Blocks again, until every Block is green. The server keeps the runs as history.
- Audits are visible to the author only. They are not part of any public projection or Author Analytics.

**Invite Gate.** Moving a Track to `invite` succeeds only when it has at least one Lesson, passes the checks `check_track` applies to publishing, and every Block of every Lesson in it is green on its current Block Hash. The transition reads the Lessons and audits in one transaction with the Lessons locked, so a concurrent edit cannot slip in. The rejection lists the unchecked, yellow and red Blocks. Moving to `public` has no Gate, and audits never block publishing. After a Track is open, an edit leaves it open and marks the edited Block unchecked in the author zone.

The read-only `get_track_scorecard` reports this gate as one signal. Its higher `flagship` tier also requires current execution evidence, green subject audits, and at least two synchronized target languages; neither the score nor its tiers change publishing or invitation behavior.

**Outdated answers.** An edit that changes a Quiz question’s Question Hash makes the answers to the old hash outdated ([ADR 0041](0041-author-analytics.md)). Before such an edit applies, a dry run and the real write report `N answers will become outdated`, with the Block and the question, in the `warnings` of the MCP edit tools. The author zone shows the impact of a prospective question edit, including on unchecked Blocks. Counts include only answers matching the current Question Hash at that position.

**MCP tools.** `set_track_visibility` takes `visibility` in place of the boolean. New tools: `issue_invite_codes`, `list_invite_codes`, `revoke_invite_code`, `start_audit_run`, `record_block_audits`, `finish_audit_run`, `get_track_audit` and `list_audit_runs`. `get_track_content` returns each Block’s `hash` and audit state to the owner. An agent skill ships with the implementation.

**Author zone.** On an owned Track: the visibility switch with the Invite Gate status, the audit summary by Lesson with the unchecked, yellow and red Blocks and their comments, the run history, and the invite code batches with each code’s status and redeemer. Revoking asks for confirmation. The Russian interface says «Мои треки», «Начать трек» and «Покинуть трек»; the words Enrollment and Gate stay in code and documents.

**Migration.** Migration 0034 introduces Track Visibility and Invite Codes. Migration 0035 adds Audit Runs and Block Audits. Verify the visibility migration on a restored copy of production data by comparing each Track’s reads at its old and new visibility. `enrollments.revoked_at` is nullable and needs no backfill.

## Consequences

A Track can be sold without being public. Access and quality are enforced by the server, and judgment stays with the author’s agent, so the server carries no model cost. A verdict is only as good as the agent’s run, and the Gate guarantees that a Block was audited at its current content, not that it is correct. An open Track can drift into unchecked Blocks, which the author sees but readers do not. Revoking is final for that code. The implementation PR extends the Terms of Use for invite Tracks and bumps the terms version.
