# 46. Platform Owner Tools

## Status

Accepted. Extends [ADR 0005](0005-mcp-transport-and-token-model.md) and [ADR 0019](0019-mcp-oauth-authorization.md).

## Context

An operator needs to answer questions about learner adoption, growth and content quality through agents already connected to Startodel. Learning Tools access private records for one authenticated User. A platform report needs totals across those Users.

## Decision

A deployment names its Platform Owners in the private runtime setting `platformOwnerIds`, supplied by `NUXT_PLATFORM_OWNER_IDS` as comma-separated internal User UUIDs. The default allowlist is empty. UUIDs remain stable across changes to emails, handles and Sign-in Methods. Configuration keeps personal identifiers out of migrations and allows grants and revocations by redeploying, without a role column or a manual production database write.

After authenticating a personal MCP Token or OAuth Connection, resolve the allowlist against the credential’s User. Give only a matching request the platform statistics reader. Register its read-only Tools on that request’s MCP server. Other Users receive the ordinary learning catalog and the SDK’s unknown-tool response when they request a platform Tool by name. Both credential types retain their existing scope, expiry and revocation rules.

Keep the platform reader separate from `forUser`. Return aggregate counts, rates, time buckets and anonymized learner/Track study rows as defined in [ADR 0048](0048-platform-owner-learning-outcomes.md). Only Public or Invite Tracks expose Track and Topic titles. Keep User records, identifiers, private titles, answers and audit comments out of the results.

- **Overview.** Count registered Users in the selected population. For rolling 7- and 30-day activity, count each User once if there is evidence of a Lesson read, Quiz or Exercise Attempt, Review result, GrillSession start or MCP use in the window. Read receipts preserve the first and latest read per Lesson. MCP Tokens retain their last use and OAuth Connections retain their latest MCP activity separately from token refresh. A connected User has at least one unrevoked Connection or MCP Token. Quiz answers count submitted responses including gaps and Re-asks. Enrollment totals include former learners.
- **Signup funnel.** Filter the cohort by signup time. Each step counts Users with all preceding milestones in their retained records. A User can connect an agent before finishing onboarding. Historical connection includes revoked credentials, and the first Track can be authored or joined. The final two steps require Activation and a recorded Review result. Divide each count by the previous count and the final count by signups. A zero denominator yields null.
- **Growth.** Group signups, activations and distinct active Users into UTC days or Monday-start weeks. Activation uses the creation time of the earliest retained marked Lesson receipt, so marking it read again preserves its activation date. Count only events in the requested period, including in partial weeks. Include empty buckets.
- **Content health.** Count each original Block once even when several Tracks share its Topic. Compare the latest Block Audit with the current Block Hash using the same hash function as the Invite Gate. Count Audit Runs and Invite Codes in the selected author population, and count redeemed codes by their redemption timestamp. Rank Topics by distinct learners with a retained Lesson read or Quiz or Exercise Attempt, counting each Topic once across Tracks. A private-only Topic can contribute a count with a null title.

## Consequences

Adding a User grants their existing connected agents access to these reports. Removing the User and applying the new configuration withdraws that access on subsequent requests. Each metric describes the evidence Startodel retains. Deletions and overwritten read or MCP timestamps can reduce historical counts. The overview includes rolling Page Visit and Daily-unique Visitor totals. Traffic and acquisition reports use the collection boundary and Signup Source defined in [ADR 0047](0047-first-party-traffic.md). See the [operator instructions](../deploy.md#platform-owner-reports).
