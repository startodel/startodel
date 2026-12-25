# 84. Select MCP Tools at registration

## Status

Accepted for the internal boundary. See [ADR 0086](0086-scoped-oauth-grants.md) for optional OAuth grants. [ADR 0005](0005-mcp-transport-and-token-model.md), [ADR 0019](0019-mcp-oauth-authorization.md) and [ADR 0046](0046-platform-owner-tools.md) still govern every credential.

## Context

An existing Agent client such as ChatGPT can study, author Tracks and edit Boards through one Connection. Some clients would benefit from a smaller catalog. Hiding names in discovery alone would leave direct calls available. The guide also needs a boundary because learn mode can create missing ReviewItems, even when the caller only asks for advice.

## Decision

Keep the public endpoint, credentials and consent unchanged. Every existing MCP Token and OAuth Connection continues to get the full catalog without reconnecting. Only server code can construct a narrower catalog for tests. A request, a guide mode, a Tool argument and the Agent client name cannot select capabilities.

The [manifest](../../apps/web/server/mcp/capabilities.ts) assigns every Tool to one group. Every selection includes two guide Tools. Either learner or author adds nine shared reads of the Profile, Tracks, Topics, Graph and Lessons, including content search. The four capabilities add 23 learner Tools, 55 author Tools, eight Board Tools and eight Platform Owner Tools respectively. Unions include each Tool once. The ordinary catalog contains 97 Tools. Only an allowlisted Platform Owner with the aggregate reader can receive all 105.

Bind the Owner and Board credential as before. Intersect the selection with the available reader, reject unknown or empty selections and register only the resulting Tools in the existing order. SDK 2.4.0 uses that registry for both listing and dispatch on both protocol revisions. Each request gets fresh handlers. Cache only the contract version by the canonical effective set and the Board detail write setting that affects the catalog. Derive it from the advertised Tools and available guide sections.

Guard the guide mode before resolving a Track or reading learning state. Board and operator guidance needs neither. Restrict instructions, recommendations, chapter lookup and resource registration together. The internal profiles use short introductions for mixed chapters. Full Connections retain the complete guide and existing modes.

## Consequences

The boundary controls operations. Shared reads still expose material available to the Owner, including Quiz answers, authored Question Variants and draft Translations. A learner selection cannot guarantee blind assessment. That would require separate projections and tests before making such a promise. New Tools require a group and new guidance needs review for cross-workflow recommendations.

### Proposed rollout for optional grants

Keep legacy `mcp` immutable and full. Existing registrations, pending approvals, codes, access tokens, refresh families and MCP Tokens must continue to work. A new narrower Connection would require explicit consent. Never switch a live catalog, reinterpret an old credential as narrow or silently widen a narrow grant to full.

1. Define a canonical, versioned set. Validate advertised and requested scopes at dynamic client registration and authorization. Bind the requested subset to the pending request and display it during consent. Reject unknown values and combinations with legacy full access.
2. Bind the approved set to the single-use authorization code and Connection row with the Owner, client and resource. Issue the same set in the token response and signed access JWT. Verify it against the active database grant on every request and recheck the Platform Owner allowlist. Reject absent or inconsistent scope on new narrow records. Reserve legacy handling for positively identified old credentials.
3. Preserve that binding on every refresh, rotation and retry. Reject widening. Changing access requires fresh consent and a separate Connection. Personal MCP Tokens retain full access unless separately redesigned.
4. Ship enforcement to **every** replica first with discovery, consent and issuance of narrow grants disabled. Verify both transports, refresh across restarts and mixed-version behavior before enabling any narrow request or credential. An old replica could otherwise grant full access. Once narrow grants exist, roll back only to enforcing images. Before returning to older images, stop issuance, invalidate pending requests, codes, grants and refresh families for narrow access and ensure no narrow access token remains usable.
