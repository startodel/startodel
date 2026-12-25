# 83. Separate the public home and the signed-in product entry

## Status

Accepted. Extends [ADR 0057](0057-optional-home-start.md) and [ADR 0062](0062-shared-sign-in-return.md).

## Context

The public site and the signed-in Learning dashboard served as the only default entries. A person entering Boards could lose the chosen product while signing in.

## Decision

The public home remains accessible at an explicit `/` or `/ru` even with a Session. Its server-rendered page uses the public projection, not the sealed Session. Neutral sign-in opens the localized, private `/app` product selector. Both links are ordinary navigation: Learning opens `/dashboard`; Boards opens `/boards`. Choosing a product does not create data or authorize a Connection.

A guest visiting a product entry or `/boards/{uuid}` signs in and returns to that exact localized path. Only these paths and the existing public Track, Lesson and explicit Track start forms can be resumed. Product entry never replays queries or fragments. Unrecognized sign-in return targets fall back to the product selector. The provider and email flows validate the same allowlist; OAuth consent and account linking retain their existing priority.

## Consequences

There is one Session and no product selection stored on the account. Public Board version links stay read-only and unlisted; reading a shared Track or Lesson is still distinct from starting it. Existing Learning-only routes remain unchanged.
