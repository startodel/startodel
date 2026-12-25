---
title: Privacy Policy
version: 2026-12-25
updated: 2026-12-25
---

## Operator

Individual Entrepreneur Nikolai Nikolaevich Kosarev, INN 110111889708, OGRNIP 319112100033557, operates the cloud service at https://startodel.com and processes its personal data. Send privacy questions and data requests to abuse@startodel.com. For a self-hosted instance, contact its operator.

## Personal data we process

- For GitHub or Google sign-in: the provider account identifier, name, avatar URL and email address if provided.
- For email sign-in: your address and records of one-time codes and sign-in links. We store digests to verify the codes and links.
- Your Profile. Answers from the former onboarding questionnaire stay stored when you gave them.
- Tracks, Topics, Lessons and sources you create, your answers, progress and review history.
- Data you choose to show on your Public Profile.
- Acceptance records: the document, version, time and source of the record.
- Technical Session and security records. We use keyed digests of the IP address to limit repeated requests: sign-in attempts, email address changes, invite code redemptions and MCP app registrations.
- Connected MCP apps, authorizations and tokens, including token digests and last use.

## Optional MCP diagnostics

Diagnostics are off by default. If the operator enables them to identify slow or failing tools, the server keeps daily counts and total durations by account, tool name and outcome in this instance’s database. Only designated operators can request the combined totals through MCP. The report omits account identifiers. Diagnostics send no data to an external analytics service.

With diagnostics enabled, a connected agent can optionally report an obstacle. Each report adds to a daily count for your account. The agent chooses from fixed lists of tool names, obstacle categories, effects (including retry ranges) and, optionally, guide sections. To limit submissions, the server keeps one counter per account for the current UTC hour. An operator may see a combined count that represents only one account.

Diagnostics exclude prompts, arguments and results of the affected tools, error text, private reasoning, learning and Board content, client details, credential identifiers and IP addresses. We keep daily counts for the current UTC day and the previous 29 days. Deleting an account removes its counts. You can also request deletion from the operator or send `DELETE /api/mcp-diagnostics` while signed in. Calls in progress or made later can add new counts.

## First-party visit statistics

When our server delivers a page, Startodel records its time, path without the query string, the referring site's host, campaign source, medium and name if present, and a device class (mobile, tablet or desktop). We use these records for aggregate traffic and signup source statistics. Collection uses no cookies or browser storage and sends no visit data to third parties.

We use the IP address, browser user agent, site host and a random daily salt to compute a SHA-256 hash. Visit records contain the hash and omit the IP address, user agent, full referrer URL and account identifier. On the first visit of a new UTC day we replace the previous salt. This limits visitor counts to one day at a time.

When you create an account, we save the landing path, referrer host and campaign fields from your earliest matching visit that UTC day. A match requires the same browser, network address and host. We retain this source while the account exists. We keep visit records for 13 months and remove expired visits on the first visit of each new UTC day.

## Purposes and legal bases

We process personal data to provide the account you open by signing in. If you completed the former onboarding questionnaire, the separate consent to personal data processing stays on record. New accounts are not asked for that questionnaire. Other bases are performance of our agreement with you and legal obligations. Where the law applicable to you allows it, we also rely on the operator's legitimate interest in security and enforcement.

We use the data to provide your account and the service, show your public work, schedule reviews, secure the service and prevent abuse, handle complaints and legal requests, and prove your acceptance of the terms.

## What is public

Anyone can see a Public Track's author, description, sources, member Topics and Lessons.

Anyone with an invite-only Track’s link can see its title, description and author. Lessons are visible to the author and current learners.

Your Public Profile is enabled by default. It shows your editable public handle, display name, avatar, Public Tracks and any headline, bio or links you add. By default, its heatmap shows daily counts of activity on Public Tracks. You can hide the heatmap or include private activity in the totals without identifying private Tracks or Topics. You can also show how many Topics are at each Mastery level for each Public Track you have studied.

Other people and search engines can copy and index public material. Unpublishing closes the public Track page. People already studying the Track retain access.

## Who receives data

When you start a Track, its author can see your public handle, avatar, start date, leave date and study history for that Track. This includes Lesson reads, Mastery, Quiz answers, Exercise answers and self-assessments, and Grill and Review results. Leaving keeps that history. For an invite-only Track, its author can also see which code you used, when you used it and when it was revoked. Your email, sign-in identities, Profile questionnaire answers and notes remain private.

GitHub and Google take part in sign-in only if you choose them. They act under their own policies and may process data in other countries. An email delivery provider receives your address and the sign-in message. Infrastructure and hosting providers process data to run the service.

MCP apps you authorize receive the data you let them read. After you disconnect an app, we do not control copies it has kept. We do not sell personal data or use advertising trackers. We may disclose data when the law requires it.

## Cookies and local storage

A sealed Session cookie keeps you signed in. A short-lived cookie connects a sign-in provider's response to the browser that started sign-in. Other cookies remember your language, theme and motion preferences. The Exercise editor can save a draft in your browser. We use no advertising or analytics tracking cookies.

## Retention

We keep account and learning records while the account exists. Email codes and sign-in links expire after 15 minutes. We keep acceptance records as long as needed to prove acceptance and to protect the operator's rights. Security digests are short-lived and kept only as long as needed for their purpose.

Copies in backups may remain for a limited time until the backups rotate out.

## Your rights and requests

To the extent your local law grants these rights, you can access your data, get a copy, request correction, deletion or restriction of processing, object to processing, withdraw consent and complain to the supervisory authority.

To make a request, including account deletion, email abuse@startodel.com from your account email or prove that you control the account. Startodel will answer within the time the law requires. If you withdraw consent, it may no longer be possible to provide your account.

## Children

You must be at least 14 to use the service. If you are under 18, a parent or guardian's consent is required where local law requires it.

## Changes and contact

We publish changes on this page and give the date of the version. Send privacy questions and data requests to abuse@startodel.com.
