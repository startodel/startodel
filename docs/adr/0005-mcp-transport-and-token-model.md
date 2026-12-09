# 5. MCP transport and token model

## Status

Accepted. [ADR 0019](0019-mcp-oauth-authorization.md) adds OAuth Connections. [ADR 0046](0046-platform-owner-tools.md) adds aggregate reporting for a Platform Owner.

## Context

An external agent needs to read and update one User's Profile and Tracks on a shared installation. A browser Session lets that User manage access. Each agent needs a credential the User can revoke independently.

## Decision

Serve stateless Streamable HTTP at `/mcp` in a Nitro route using `@modelcontextprotocol/server` 2.4.0. The Nuxt toolkit 0.24.4 redirects requests accepting HTML before its authentication middleware runs. The route challenges unauthenticated requests with HTTP 401 and `WWW-Authenticate: Bearer` before dispatch, including requests that accept HTML. If an authenticated request supplies an Origin, require the exact public origin, including scheme and port.

Each authenticated POST receives a fresh Owner-bound server. For 2025-era requests, use the web-standard transport with JSON responses and no session ID. The SDK’s default legacy handler streams replies, so use `isLegacyRequest` to preserve the JSON response body that existing callers read. For 2026-07-28 requests, dispatch through `createMcpHandler`. Both revisions return Tool results as JSON text and structured content. The `serverInfo.icons` field includes absolute URLs for the 48, 96, 192 and 512 pixel Startodel marks and the SVG. Clients receive that identity on `initialize` in 2025 or `server/discover` in 2026. [SDK migration guide](https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2) · [SDK protocol revision guide](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28.html)

A signed-in User creates a named MCP Token through the Session API. Generate 32 random bytes, encode them as base64url and prepend `sto_`. Return the plaintext once. Store its unique SHA-256 digest, a 12-character display prefix and lifecycle metadata. Resolve the Bearer credential by its digest and require an unrevoked row. Its ID and Owner identify the token throughout the request. Revocation timestamps the row so the next request fails authentication.

Each MCP Token belongs to one User. Pass the resulting `forUser(db, userId)` into that request's Tools. The caller cannot supply an Owner argument because the credential determines whose data the caller may access. Each Tool has a strict input schema. Foreign and missing Tracks produce the same Tool error. Token management remains under the Session guard described in [ADR 0004](0004-authentication-and-per-user-isolation.md).

## Consequences

The server cannot recover a lost MCP Token. Its Owner can revoke it and create a replacement. A successful MCP POST records last use on the authenticated credential. A conditional update advances this timestamp at most once per minute across app replicas. On a 2025 `initialize` or a 2026 request carrying client identity, store the latest self-declared Agent client name and version when either changes, even within that minute. Replace control and bidirectional formatting characters with spaces, trim and cap the fields at 128 and 64 Unicode code points respectively. Blank fields remain null. Settings renders both fields as text. Older tokens retain their recorded last use until the next request and gain an identity when the Agent client next reports it. A copied Bearer credential grants access to the Owner's Tools until revocation.

HTTP tests use two signed-in Users, the built Nitro app, PostgreSQL and `@modelcontextprotocol/client` 2.4.0. Clients pinned to 2025-11-25 and 2026-07-28 connect, list Tools and read the authenticated Owner’s Profile. The isolation tests check the advertised Tools against an explicit catalog, compare errors for foreign and missing references, and verify that rejected writes preserve the other Owner's data. They also check hash-only storage, metadata visibility, revocation, last use, and which credentials each endpoint accepts. An import check covers the route and Tool implementations.
