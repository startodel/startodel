# Legal documents

TEMPLATES PENDING LEGAL REVIEW.

The cloud Terms of Use and Publishing rules share one version across both languages. For a change, update both translations, set their version and update date, bump `LEGAL_TERMS_VERSION` in `packages/core/src/legal.ts`, then run `pnpm legal:build`. The next publication requires renewed Terms Acceptance. Existing Public Tracks retain their visibility.

The Privacy Policy has its own version, equal to its update date in both languages. First onboarding records two separate choices: Terms Acceptance (Terms of Use and Publishing rules together) and consent to processing under the Privacy Policy. The sign-in notice alone creates no acceptance record. Editing an existing questionnaire does not renew either choice.

Each acceptance appends the document, version, timestamp and source to the Owner's history. Onboarding records both documents. Explicit acceptance during publication records only the terms. The latest terms version and time on the account are a cache written in the same transaction. The migration imports the previous cache as a terms record marked `backfill`; it cannot establish prior privacy consent. Each newly public Track records the terms version in force when published. Unpublishing clears that internal value.
