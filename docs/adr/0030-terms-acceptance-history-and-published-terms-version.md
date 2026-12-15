# 30. Terms acceptance history and published terms version

## Status

Accepted. Collecting Terms Acceptance and privacy consent in the Onboarding Questionnaire is superseded by [ADR 0057](0057-optional-home-start.md). Publication still records Terms Acceptance. Historical onboarding records stay.

## Context

The account's latest Terms Acceptance can answer whether the Owner may publish today. It cannot show when the Owner agreed to a previous version, how they agreed, or which terms applied when a particular Track became public. Consent to personal data processing is a separate choice.

## Decision

Keep an append-only history scoped to the Owner. Record the document, version, time and source of each acceptance. First onboarding requires two explicit choices in the Session: the Terms of Use with the Publishing rules, and the Privacy Policy. Commit both records, the latest terms cache and the questionnaire together. A questionnaire edit preserves the original onboarding time.

Publication can record explicit Terms Acceptance in the same transaction as the visibility change. MCP may use existing acceptance. Only the learner can give it. Stamp the current terms version on a private Track as it becomes public and clear the stamp on unpublish. Keep it internal.

## Consequences

The migration copies the latest known terms version and time into history and uses each Owner's cached version for existing Public Tracks. Missing historical information stays unknown. It creates no record of earlier privacy consent and changes no visibility. Account deletion cascades to acceptance records.

A version change gates the next publication. Closing older public pages and moderation tooling, including hiding content and banning accounts, remain separate work.
