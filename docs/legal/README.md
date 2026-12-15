# Legal documents

TEMPLATES PENDING LEGAL REVIEW.

The cloud Terms of Use and Publishing rules share one version across both languages. For a change, update both translations, set their version and update date, bump `LEGAL_TERMS_VERSION` in `packages/core/src/legal.ts`, then run `pnpm legal:build`. The next publication requires renewed Terms Acceptance. Existing Public Tracks retain their visibility.

The Privacy Policy has its own version, equal to its update date in both languages. The retired Onboarding Questionnaire recorded two separate choices: Terms Acceptance (Terms of Use and Publishing rules together) and consent to processing under the Privacy Policy. Those rows stay. New accounts are not asked for the questionnaire. The sign-in notice alone creates no acceptance record.

Each acceptance appends the document, version, timestamp and source to the Owner's history. Historical onboarding rows record both documents. Explicit acceptance during publication records only the terms. The latest terms version and time on the account are a cache written in the same transaction. The migration imports the previous cache as a terms record marked `backfill`. It cannot establish prior privacy consent. Moving a Track to public or invite records the terms version in force at that transition. Moving it to private clears that internal value.

## Questions for legal review

- Do the intermediary description, notice requirements and discretionary enforcement clauses reflect the operator's duties under Article 1253.1?
- Are the author indemnity, warranty and liability clauses enforceable for the intended users, including consumers and minors? Check the age threshold, consent and choice of court.
- Do the hosting license, provider sublicenses, and continuing access for existing learners give each party the rights it needs after unpublishing or account deletion?
- Are the separate privacy consent, processing bases and provider disclosures sufficient? Check the retention of proof, deletion by email and the account-deletion cascade.
- Check how revised terms take effect for existing Public Tracks and how any notice period should be communicated.
