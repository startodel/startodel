# 86. Bind optional MCP scopes to OAuth Connections

## Status

Proposed. Extends [ADR 0019](0019-mcp-oauth-authorization.md) and [ADR 0084](0084-mcp-capabilities.md).

## Context

An Agent client may need only one set of operations. The existing ChatGPT Connection must keep working across both MCP transports, including refresh and requests made during the upgrade. A client name, a request argument or a choice of guide chapter cannot establish authority.

## Decision

Keep the existing OAuth endpoints, Sign-in Methods, Session, PKCE, Connection and revocation flow. Personal MCP Tokens and legacy `mcp` Connections retain full access subject to the Platform Owner allowlist. A separate client registration can explicitly request these operations in any nonempty combination.

| Scope in canonical order | Access                                                                                                                                 |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp:learner`            | Learning reads, Profile changes, progress, Reviews, Grills and Track Exercise attempts. A reset still needs confirmation in Startodel. |
| `mcp:author`             | Learning reads, authoring, sharing, analytics and audits.                                                                              |
| `mcp:boards`             | Read, create, edit and review the Owner's private Boards.                                                                              |
| `mcp:platform`           | Aggregate Platform Owner reports, subject to the current allowlist.                                                                    |

Both learning groups can read the Owner's material, including drafts and Quiz answers. Consent explains this. These scopes cannot guarantee a blind assessment. Guide Tools and resources follow the effective catalog. Diagnostics retain their independent switch.

1. At dynamic registration, omit `scope` or use a blank value for legacy `mcp`. Otherwise supply distinct tokens separated by one ASCII space. The server stores and returns manifest order. Reject unknown scopes, duplicates and mixtures with `mcp`.
2. Authorization defaults to the registration's set. A scoped registration can request a nonempty subset. A legacy registration can request only `mcp` and keeps its blank default. Validate the redirect URI, resource and S256 challenge as before. Put the canonical scope on the pending request. Only the opaque handle and expiry enter the secure Session state.
3. The consent page reads the pending scope through the authenticated API. Approval checks the browser's pending handle and Origin, then copies the stored set to the Connection in the same transaction that consumes the request. A form cannot choose a scope. A Platform Owner grant requires an allowlisted User at preview, approval and first exchange.
4. Code exchange and refresh inherit the grant if scope is omitted. An explicit scope must name exactly the approved set. Request order is immaterial [under RFC 6749 §3.3](https://www.rfc-editor.org/rfc/rfc6749#section-3.3). Reject repeated, mixed or unknown tokens and serialize the accepted set in manifest order before comparison. Blank still means legacy `mcp`. Validate under the Connection lock before consuming a code or rotating a token. The refresh family uses the existing Owner and Connection foreign key. A different set requires new consent. Stored scopes are immutable. Migration 0075 checks each child against its registered client on insert. Pending requests and active grants must also pass this check when read. This blocks an omitted scope under a scoped registration. An old binary can still mishandle a correctly scoped grant, so the rollout floor remains mandatory.
5. Return the grant in the token response and signed access JWT. Match its exact scope, subject, client, resource and grant against the active exchanged Connection for every MCP POST and access-token revocation. Missing or noncanonical claims fail closed. Register only permitted Tools. Intersect Platform Owner access with the current allowlist on every call. Losing the role removes that group, with HTTP 401 when nothing remains. Refresh preserves the grant. Reinstating the role restores the approved reports unless the Connection was revoked.
6. Settings shows granted operations for each Connection. First-Track setup requires authoring, and an enrolled learner's prompt checks learning access. An exchanged legacy Connection or a used active personal MCP Token satisfies both.

Both discovery documents keep `scopes_supported: ["mcp"]` and the Bearer challenge keeps only the resource metadata URL. Some clients request all published scopes, which would produce an invalid mixture. Opt-in clients must explicitly request a scoped registration and honor its returned scope. For example, register with `"scope": "mcp:author mcp:boards"`, authorize with `scope=mcp%3Aboards` and omit scope when exchanging and refreshing. Do not assume ChatGPT offers this choice.

## Consequences

Issuance defaults off. Enforcement always runs, including when issuance is disabled later. Migration 0075 permits old writers to keep creating legacy rows. Old binaries cannot safely serve scoped registrations or grants. Follow the [deployment and rollback procedure](../deploy.md#optional-scoped-mcp-connections) before enabling issuance. No existing Agent client needs to reconnect.
