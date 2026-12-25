# 85. Count MCP Tool outcomes locally

## Status

Proposed. Extends [ADR 0046](0046-platform-owner-tools.md) and [ADR 0084](0084-mcp-capabilities.md).

## Context

HTTP 200 can carry an MCP error. Operators need to distinguish schema failures, missing objects and execution failures without receiving private input, output or exception details. Both transports use the same registered learning Tools. The SDK validates inputs before calling a handler and checks declared outputs afterwards.

## Decision

Keep diagnostics off by default. When enabled, observe the pinned SDK’s existing Standard Schema validations at registration. Correlate validated objects and structured outputs by weak identity, with a monotonic start time. Never inspect validation issue details. Record one terminal outcome per observed call. Record `invalid_input` on validation failure, `not_found` for an absent object, `tool_error` for a handler error, `invalid_output` for missing or invalid declared output and `success` for other successful results. A handler returning `isError` skips output validation. Transport delivery lies outside this measurement.

Bind a recorder to the User authenticated by either credential. Store a count and sum of rounded milliseconds per User, UTC day at write, registered learning Tool name and fixed outcome. No event log, credential or client details, content, free text, call ordering or external telemetry. Limit each duration to 300,000 ms and each bucket to one million samples. A separate two-connection pool accepts at most 16 outstanding writes per process. Atomic upserts avoid lost increments. Drop samples on pressure or failure without retrying or delaying the response.

Expose one day of combined totals only to Platform Owners. Register the report only when the effective profile includes the platform group and diagnostics are enabled. Include that decision in the catalog cache key. The disabled catalogs keep their original 97 and 105 Tools. Exclude all administrative Tools from observation. Allow Session deletion of the User’s own rows and cascade on account deletion. Keep today and the preceding 29 UTC days. Workers skip locked rows and prune bounded batches even without traffic. Use [drain mode](../deploy.md#optional-mcp-diagnostics) to retire collection.

### Voluntary feedback

Automatic outcomes cannot tell us whether a successful response omitted a needed view, returned too much guidance or forced repeated edits. Under the same switch, offer [report_friction](../agent-guide/optional/report-friction.md) only to profiles with a learning, authoring or Boards capability and a bound writer. The manifest and contract cache distinguish this choice from Platform Owner access. The strict input schema limits the affected Tool and optional guide section to non-administrative names available on this connection. Category and effect, including retry ranges, are fixed choices. No text, identifiers or raw payloads are accepted. Exclude this Tool itself from outcome counts. Keep the optional instructions separate from the always-available guide so disabled clients see the same contract.

Use the same isolated pool with at most eight concurrent feedback submissions within its global limit of 16 pending writes per process. Keep one counter for the current UTC hour per User. A single SQL statement claims one of ten slots across credentials and replicas and increments the matching daily bucket. A failed increment rolls back the claim. Only a confirmed write returns `saved: true`. A timeout can be ambiguous, so never retry a report. Calls for the original task run independently.

Apply the same 30-day window to reports. The cleanup worker also removes expired quota rows. A Session can delete both counts and the current counter, which starts a fresh allowance. Account deletion cascades to both tables. The Platform Owner report can return the 100 most frequent groups for a UTC day without account identifiers or any User filter.

## Consequences

Totals are approximate. Cleanup can lag during outages, concurrent calls can recreate deleted counts and sparse totals can describe a single User. No inference about retries, learning quality or agent intent follows from these counts. Unknown Tools, authentication, discovery and requests rejected before schema validation stay uncounted. Voluntary reports are unverified and may be duplicated or omitted. They cannot measure prevalence or grade a learner or agent. Existing credential activity records are independent. Recheck both transports and object identity when upgrading the SDK.
