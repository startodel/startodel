# 75. Withdraw an isolation claim without changing the observation

## Status

Proposed

## Context

A host can pass private hints to a supposedly clean invocation. A later challenge describes a different invocation. It leaves the original [challenge](0067-probe-validity.md), [response](0068-probe-evidence.md) and any [flagship recheck](0070-flagship-teaching-evidence.md) intact. Startodel cannot inspect the host’s hidden context.

## Decision

Give the Owner a [one-way correction](../agent-guide/11-content-audit.md#withdraw-a-mistaken-isolation-claim) for an exact challenge or frozen response. Require the previous commitment, reason, evidence and a diagnostic replacement. Preserve immutable inputs and retry receipts. Store retractions separately because a challenge may never have had a case. Assign each a Track ordinal and the latest evidence ordinal under the existing Track lock. Preserve them until Track deletion. Include the count in the resume scan. Verify corrections and apply them to historical and current cases in each reader’s snapshot.

Distinguish a withdrawn observation from an independently established editorial defect. An affected original gap becomes unknown unless the Owner records separate evidence for that exact issue. Check the supplied Block and any adjacent Block against the original visible target hash, even after a change in the Lesson or its projection. This authenticates the cited passage. The Owner remains responsible for the inference. An affected test in a repair pair loses its ability to close the issue, even if a different case on the same test succeeded. Allow a replacement pair on unchanged repaired material after such a withdrawal. Preserve earlier checks and require another distinct variation.

## Consequences

Migration 0067 adds an empty register, a composite key and an insert guard. Both the previous writer and the current writer lock the Track before appending. A withdrawal before the freeze prevents either writer from freezing that challenge. A freeze before withdrawal stays in history and invalidates a linked retest on withdrawal. The guard also rejects new support, gap judgments and unconfirmed repairs tied to withdrawn claims. A confirmation can follow a completed repair. The old writer looks for the latest child of the gap, so the guard checks the last actual repair before allowing another pair on the same reading. An earlier request can replay its receipt without inserting a row. Other challenges on the same version remain independent.

Apply the migration before serving corrections. Leave it in place on rollback. Older code may still show withdrawn packets and outdated scores, report a generic write error or fail to read a confirmation. Use a current reader for decisions and refresh the histories after a rollback. Historical claims remain self-reports until individually reviewed. There is no bulk rewrite, isolation verifier, probe quota or change to the Invite Gate, publication or learner state.
