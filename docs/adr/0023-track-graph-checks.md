# 23. Structural checks for a Track Graph

## Status

Accepted. Narrows the cycle consequence of [ADR 0007](0007-topic-graph-and-catalog.md). Content checks and the publishing gate are [ADR 0025](0025-track-content-checks.md).

## Context

An external agent can read a Track Graph with `get_track_graph` and one Topic's prerequisites and dependents with `get_topic`. Those reads do not say whether the graph is a sound teaching order. A Topic can sit later in the Track with no incoming TopicEdge, as when Promises follows the event loop and nothing connects them. `add_edges` also stored a directed cycle. Study order assumes a cycle cannot be stored.

## Decision

`checkTrackGraph` in `@startodel/core` is a pure check of one Track Graph. The read-only Tool `check_track` runs it for a Track identified like `get_track_graph`, by slug or UUID. Optional `proposedEdges` are included as a dry run and are not written. The result is `ok` and `issues`. `ok` is false when any issue has severity `error`. Warnings leave `ok` true.

Errors are a directed cycle, with its path, and a proposed TopicEdge whose slug is not on the Track. Warnings are a TopicEdge that points backwards against Track order, a Topic after the first with no incoming prerequisite inside the Track, and a Topic unreachable from the Track's roots. Roots are the Topics in that Track with no incoming TopicEdge. The check cannot judge meaning, only structure.

`add_edges` and `addEdge` use the same cycle finder. A write that would introduce a directed cycle in the Owner's Topic Catalog is rejected with the cycle path, and none of that write is stored. Repeating a TopicEdge that is already stored stays idempotent.

Both writers update the Owner row before reading the graph and hold its lock through insertion and commit. The next writer checks the committed edges. A repeatable-read Fork whose snapshot predates that update retries with a fresh snapshot.

## Consequences

Call `check_track` after building or editing a Track, then fix every warning or justify it. [ADR 0025](0025-track-content-checks.md) adds Lesson and description issues to the same list and blocks publishing while any issue is an error. A Fork that would copy a cycle into the recipient's Topic Catalog fails with the same error. A cycle stored before this rule remains until a later write would extend it. The Tools still do not decide whether a prerequisite is the right concept.
