# 28. Identify provider accounts by provider and subject

## Status

Accepted. Updates [ADR 0018](0018-email-sign-in.md).

## Context

A User can sign in with Google, GitHub or email and should reach the same private learning data through every connected Sign-in Method. A provider can change an email address or display name. Different providers can also issue the same identifier independently.

## Decision

Keep the User UUID as the Owner of learning data, Sessions and MCP credentials. Store each external identity in `provider_identities`, keyed by provider and subject, with at most one identity per provider per User. For GitHub the subject is the decimal numeric ID. For Google it is the opaque OpenID Connect `sub` string. A separate label identifies the connection in Settings. An email Sign-in Method remains a normalized, unique verified address on the User.

Google requests only `openid email profile`. A known subject returns to its User. An unbound subject may attach to an existing User by email only when Google returns `email_verified: true`, or when GitHub verifies the primary address. A User can also link explicitly through a same-origin Settings form. The callback must match the provider-specific state saved in that User’s sealed Session. A conflicting provider binding or an address owned by another User during explicit linking fails without transferring data. A User’s chosen email and public handle survive later callbacks.

Resolve sign-in and linking in a transaction. Serialize changes on the provider subject and verified address and lock the affected Users in UUID order. Unlinking locks the same subject and User and checks that another available Sign-in Method will remain. Successful sign-in preserves the interface language and resumes a pending MCP consent request.

## Consequences

Migration 0017 copies GitHub IDs and logins to identity rows before dropping the legacy column. Email-only Users keep their existing email Sign-in Method. The old application reads the removed column, so the migration and application upgrade belong in the same release. A new Google User takes their name and avatar from the provider, with a valid, unique public handle derived from the email local part or name. Google access tokens are used only during the callback.
