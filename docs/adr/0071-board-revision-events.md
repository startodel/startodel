# 71. Follow private Board revisions with server-sent events

## Status

Proposed

## Context

[ADR 0065](0065-private-boards.md) commits one revision per accepted Board batch. An Owner can have the same Board open on different app replicas. A stale refresh must never overwrite a newer save or disturb a drag.

## Decision

Keep writes on the same Session API. A visible editor opens `GET /api/boards/:id/events` with its Session cookie. Authenticate and check ownership before subscribing. The stream carries a decimal revision as both event ID and data. It carries no Board contents. On every connection, including reconnects, send the current head even if the client already received that event. A lost document response must remain recoverable.

PostgreSQL delivers a transactional `pg_notify` with the Board ID and revision after commit. A single dedicated `LISTEN` connection serves all subscribers in a Nitro process and closes after the last one leaves. Recheck the Owner-scoped revision after subscribing, on a matching notification and once a minute to recover missed signals. Send a heartbeat every 20 seconds and renew the Session check by closing each stream after five minutes. A disconnected listener closes the affected streams.

A visible client falls back to `GET /api/boards/:id/revision` when the stream fails or stalls. Retry with backoff up to 15 seconds. Close the stream on hide or navigation. Fetch the document only for an advance, compare revisions again when the response arrives, and defer reconciliation during a drag or an unresolved write. Use the drag-start revision for movement. Never move the camera to follow a remote change.

## Consequences

Deployment needs a PostgreSQL connection that preserves session state and a reverse proxy that streams responses without buffering. Allow one extra database connection per active process. An idle stream uses small revision queries and heartbeats. A suspended page catches up from the latest committed document when visible. Intermediate revisions may be coalesced. This channel adds no public or MCP access.
