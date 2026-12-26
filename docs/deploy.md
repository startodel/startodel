# Deploy Startodel

Build the image from the repository root and give it a separate PostgreSQL 18 or newer database. The startup migration uses the built-in `uuidv7()` function. The same image runs the web app, the MCP endpoint, and the migration command. Supply credentials at runtime.

## Runtime environment

Replace the placeholders with values for your installation. Use the same Session password for every replica and across restarts. Rotating it signs Users out.

| Variable                                  | Required                     | Value or example                                                                                                                                                                                          |
| ----------------------------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                            | Yes                          | `postgresql://<user>:<password>@<db-host>:5432/<database>`. Use a host reachable from the container. The migration role needs permission to create schemas and tables and alter the application's tables. |
| `NUXT_APP_SECRET`                         | Yes                          | Generate a random secret of at least 32 characters with `openssl rand -base64 32`.                                                                                                                        |
| `NUXT_OAUTH_GITHUB_CLIENT_ID`             | For GitHub sign-in           | `<github-oauth-app-client-id>`                                                                                                                                                                            |
| `NUXT_OAUTH_GITHUB_CLIENT_SECRET`         | For GitHub sign-in           | `<github-oauth-app-client-secret>`                                                                                                                                                                        |
| `NUXT_OAUTH_GITHUB_REDIRECT_URL`          | For GitHub behind a proxy    | `https://startodel.example/auth/github`. Use the exact public GitHub callback. Its origin also identifies same-origin MCP requests behind the proxy.                                                      |
| `NUXT_OAUTH_GOOGLE_CLIENT_ID`             | For Google sign-in           | Google OAuth web client ID.                                                                                                                                                                               |
| `NUXT_OAUTH_GOOGLE_CLIENT_SECRET`         | For Google sign-in           | Google OAuth web client secret.                                                                                                                                                                           |
| `NUXT_OAUTH_GOOGLE_REDIRECT_URL`          | For Google behind a proxy    | Register this exact public callback on the web client. The hosted service uses `https://startodel.com/auth/google`.                                                                                       |
| `RUN_MIGRATIONS`                          | Optional                     | Defaults to enabled. Set to `false` or `0` to skip the startup migration.                                                                                                                                 |
| `HOST`, `PORT`                            | Optional                     | The image listens on `0.0.0.0` and port `3000` by default.                                                                                                                                                |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`   | Yes for mail delivery        | SMTP hostname, port and implicit TLS setting.                                                                                                                                                             |
| `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Yes for authenticated SMTP   | Mailbox credentials and sender display name and address.                                                                                                                                                  |
| `SMTP_HELO_NAME`                          | Optional                     | Hostname announced in SMTP EHLO/HELO. Defaults to the domain of `MAIL_FROM`.                                                                                                                              |
| `MAIL_TRANSPORT`                          | Optional for fixtures        | Set to `capture` to explicitly capture messages in process.                                                                                                                                               |
| `TRUST_PROXY_IP`                          | Required for direct exposure | The default trusts the first address in `X-Forwarded-For`. Set to `false` when serving clients directly.                                                                                                  |

Public links and MCP discovery use the origin of the configured GitHub callback, falling back to the Google callback for a Google-only installation. Production email sign-in requires `SMTP_HOST`. Without it, configured OAuth providers remain available and email requests return HTTP 503. When `SMTP_HELO_NAME` is unset, outgoing SMTP announces the domain of `MAIL_FROM`. Test and development processes use capture automatically. Production screenshot fixtures opt in with `MAIL_TRANSPORT=capture`. Only the in-process test fixture can read captured messages. Keep the private app secret stable across replicas.

On Dokploy, Traefik overwrites `X-Forwarded-For` with the real client IP. Keep the app accessible only through that proxy. Self-hosters exposing the app directly without a proxy must set `TRUST_PROXY_IP=false` so rate limits use the socket peer. Apply the same setting behind any proxy that passes through client-supplied forwarding headers.

Register a GitHub OAuth App with homepage `https://<domain>` and authorization callback URL `https://<domain>/auth/github`. Configure your TLS-terminating proxy to preserve the public Host and set `X-Forwarded-Host` to that host and `X-Forwarded-Proto` to `https`. [GitHub OAuth App registration](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app)

## Verify the MCP connector

In ChatGPT, open **Plugins → + → Add custom MCP server**, paste `https://startodel.com/mcp`, sign in to Startodel and select **Allow**. To disconnect, open **Settings → Connections** in Startodel and select **Disconnect**. For a self-hosted installation, use `https://<domain>/mcp`. Set the enabled provider’s redirect URL to its public callback and keep `NUXT_APP_SECRET` stable across restarts. Route `/.well-known/*`, `/oauth/*` and `/mcp` to the app. An explicit Origin must match the configured public origin exactly.

Run `node scripts/oauth-smoke.mjs https://<domain>` to check the Bearer challenge, both discovery documents and dynamic registration. Each run registers a permanent public client. It needs no Session and creates no Connection.

### Optional scoped MCP Connections

The universal ChatGPT Connection remains the default. Keep `NUXT_MCP_SCOPED_GRANTS` unset or `off`. Only the exact value `enabled` permits scoped registration, authorization, consent and first code exchange. The switch never disables enforcement, refresh or revocation. Keep diagnostics unchanged. [ADR 0086](adr/0086-scoped-oauth-grants.md) describes the explicit client flow and the operations behind each scope.

**Deploy enforcement first.** Applying the migration or merging the code does not authorize issuance.

1. Check that every instance and restart template has issuance off. Apply additive migration `0075_mcp_scopes` before serving the new app. Existing registrations, requests and Connections get `mcp`. During this rollout verify zero rows with `scope <> 'mcp'` in each of `oauth_clients`, `oauth_requests` and `oauth_connections`. If any exist, stop routing to old binaries immediately.
2. Deploy enforcement everywhere. Record exact serving image digests, migration state and flag values for every OAuth and MCP process and database consumer, including internal routes, jobs, autoscaling and failover templates. Drain old tasks. Confirm a tested enforcing rollback image. A single successful request or a source revision alone cannot establish fleet coverage.
3. On an isolated deployment with synthetic Users, start with 0074 and exercise a pre-upgrade pending approval, unused code, active refresh family, signed access JWT and personal MCP Token after migration. Check the old image before issuing scoped data. With only enforcing images running, compare the legacy SDK catalogs, resources, instructions and version on 2025-11-25 and 2026-07-28. Check both Learning and Boards, and verify a scoped registration is rejected with issuance off. Test scoped registration and refresh across enforcing replicas in isolation, including one with issuance off. Verify a hidden Tool cannot run and role removal takes effect immediately on each updated replica.
4. Only after separate operator approval, set `NUXT_MCP_SCOPED_GRANTS=enabled` on the enforcing fleet. Confirm scoped clients can complete consent and exchange. During propagation, requests to a disabled replica can fail closed. Both discovery documents still list only `mcp`. Existing clients need no action.

**Rollback floor.** Once a scoped registration exists, use enforcing images only. To pause new issuance, switch it off everywhere and drain in-flight issuance. Existing scoped access and refresh continue with their exact restrictions. Revoke the Connection to end access. Migration 0075 rejects old inserts that default a scoped client’s request or Connection to `mcp`. These database checks can cause errors on incompatible writers. They cannot make an old process enforce valid scoped grants. If old tasks served during issuance, treat the overlap as a potential exposure and investigate before reopening traffic.

An exceptional return to pre-enforcement code requires a separately approved outage and irreversible invalidation. Block every ingress to OAuth, consent, MCP and all refresh paths, stop all writers and drain tasks. Disable issuance in all templates. Preserve the audit history and back up the database under the same access restrictions. Identify affected pending requests and Connections by their own scope **or their client's registered scope**. An older writer can omit scope, leaving a default `mcp` child even under a scoped registration. Quarantine alone cannot invalidate such a child's code or refresh family. Include clients already quarantined by a previous attempt. With traffic stopped, perform these operations in one transaction.

```sql
BEGIN;
DELETE FROM oauth_requests
WHERE scope <> 'mcp' OR client_id IN (SELECT id FROM oauth_clients WHERE scope <> 'mcp');
UPDATE oauth_connections
SET revoked_at = COALESCE(revoked_at, now()), code_expires_at = LEAST(code_expires_at, now())
WHERE scope <> 'mcp' OR client_id IN (SELECT id FROM oauth_clients WHERE scope <> 'mcp');
DELETE FROM oauth_refresh_tokens t USING oauth_connections c
WHERE (t.user_id, t.connection_id) = (c.user_id, c.id)
  AND (c.scope <> 'mcp' OR c.client_id IN (SELECT id FROM oauth_clients WHERE scope <> 'mcp'));
UPDATE oauth_clients SET redirect_uris = ARRAY[]::text[] WHERE scope <> 'mcp';
COMMIT;
```

Quarantining the exact redirect allowlist stops old authorization handlers from reusing scoped client IDs. Never relabel any record to `mcp` or remove scope columns. Keep ingress closed until every count below is zero, including on failover copies, and verify rejection of scoped registration redirects and all affected approvals, codes, access and refresh tokens, including legacy-marked children with the target image in isolation. If proof is incomplete, roll forward on enforcing images. Apply the same restrictions to backup restores.

```sql
WITH scoped_clients AS (
  SELECT id, redirect_uris FROM oauth_clients WHERE scope <> 'mcp'
), affected AS (
  SELECT * FROM oauth_connections
  WHERE scope <> 'mcp' OR client_id IN (SELECT id FROM scoped_clients)
)
SELECT
  (SELECT count(*) FROM scoped_clients WHERE cardinality(redirect_uris) <> 0) AS usable_clients,
  (SELECT count(*) FROM oauth_requests
     WHERE scope <> 'mcp' OR client_id IN (SELECT id FROM scoped_clients)) AS pending,
  (SELECT count(*) FROM affected WHERE revoked_at IS NULL OR code_expires_at > now()) AS grants_or_codes,
  (SELECT count(*) FROM oauth_refresh_tokens t JOIN affected c
     ON (t.user_id, t.connection_id) = (c.user_id, c.id)) AS refresh_tokens;
```

### Platform Owner reports

Set `NUXT_PLATFORM_OWNER_IDS` to a comma-separated list of internal User UUIDs on every replica. An empty value grants nobody access. A signed-in User can find their UUID in `user.id` at `/api/me`. Redeploy after adding or removing a UUID. The User’s legacy OAuth Connections, Connections approved for `mcp:platform` and personal MCP Tokens receive the updated catalog on their next `tools/list` request to `/mcp`. Other scoped Connections never receive Platform Owner Tools.

Account reports default to `excludeOwners: true`. They count other Users and their credentials, Enrollments and activity on all Tracks, including the operator’s. Overview and content health also filter out operators’ authored content, audits and Invite Codes. Pass false to include Platform Owners. Each report returns `ownersExcluded`. Page Visits carry no User, so `get_traffic`, overview traffic and acquisition visitor-days always include owner visits.

| Tool                     | When to call it                                                                                                                                                                                                                                                                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `get_platform_overview`  | Count registered, active and connected Users, content and learning activity. Active Users and traffic use rolling 7- and 30-day windows.                                                                                                                                                                     |
| `get_signup_funnel`      | Follow signup through the retired questionnaire (`onboarded_at`), agent connection, an authored or joined Track, Activation and a Review. New accounts are not asked for the questionnaire, so that step stays historical. Pass an inclusive UTC `since` date or calendar `days`. Omit both for all signups. |
| `get_growth`             | Compare signups, activations and distinct active Users by UTC day or Monday-start week. The default covers 30 days in daily buckets.                                                                                                                                                                         |
| `get_content_health`     | Check Track visibility, current Block Audit coverage, Audit Runs and Invite Codes. The ten most studied Topics rank by distinct learners with a read or a Quiz/Exercise Attempt. Counts include reads and attempts. Private-only titles are null.                                                            |
| `get_learning_outcomes`  | Read Quiz accuracy overall and by week, Re-ask results, Exercise assessments, current Mastery levels, Reviews done by Verdict, current due/overdue ReviewItems and return rates.                                                                                                                             |
| `get_learner_study`      | See anonymized learners’ authored and enrolled Tracks, including former Enrollments. Inspect Track sizes, studied Topics, read and attempt counts, Quiz scores and last study. Only Public or Invite Tracks expose titles.                                                                                   |
| `get_traffic`            | Count Page Visits and Daily-unique Visitors by source, device and landing path. Set `limit` for top paths (default 10, maximum 100) and `interval` to day or week.                                                                                                                                           |
| `get_acquisition_funnel` | Follow visitor-days through signup, agent connection, an authored or joined Track and Activation, overall and by first-touch source. Only signups are eligible for owner exclusion.                                                                                                                          |

Activation is a User’s first retained Lesson read. Funnel steps require every preceding account milestone in any order, so the signup funnel’s `activated` can be lower than growth activations. `rateFromPrevious` divides by the preceding count and `overallRate` divides the final count by the first. Rates are fractions from 0 to 1, null for a zero denominator or when unmatched signups or shared browsers yield more accounts than visitor-days.

Learning outcomes and learner study accept 1–3660 UTC calendar `days` including today (default 30). Quiz accuracy divides first-response correct by total. Re-asks contribute to answers and are scored separately. ReviewItems are due at or before now and overdue after 24 hours. Return rates use signups old enough to observe day 1, days 1–7 or days 1–30. They use the overview’s activity evidence, so first/latest Lesson read timestamps and latest MCP use per credential can undercount earlier return days. Learner study returns up to `limit` learner/Track rows (default 20, maximum 100) ordered by latest study. Learner numbers follow signup order within the response. Summary counts cover the full population. [ADR 0048](adr/0048-platform-owner-learning-outcomes.md)

Both traffic reports accept `since` or `days` (default 30). `collectedSince` is the first Page Visit or null. Acquisition clips both populations to that instant when it falls after the requested UTC start. It returns the effective `periodStart`, or null with empty counts if collection never began. Visits are retained for 13 months. Server-rendered HTML landings count. Client-side navigation and upstream cache hits bypass collection. Weeks start on Monday and sum distinct visitors per UTC day within the period.

Traffic groups visits by UTM source, then foreign referrer host, then direct. The public origin’s host and its www/apex counterpart count as direct. Acquisition assigns each visitor-day to its earliest landing. A Signup Source requires the same browser identity, network and host on the signup day. Unmatched signups appear under `unattributed`. [ADR 0047](adr/0047-first-party-traffic.md)

#### Optional MCP diagnostics

Apply `0073_mcp_outcomes` and `0074_mcp_friction` before serving the new version. Both are additive and work with older application versions. Leave `NUXT_MCP_DIAGNOSTICS=off` (the default) until the operator has reviewed the release, privacy notices, legal basis, backup policy and database connection budget. Off starts no recorder or cleanup worker. No historical data is imported.

To collect locally, set `NUXT_MCP_DIAGNOSTICS=enabled` on every replica. Allow up to two extra database connections per process. Only the existing Platform Owner allowlist gets the read-only `get_mcp_diagnostics` Tool. Pass `daysAgo` from 0 (today, the default) through 29. It returns `items` grouped by registered Tool and outcome, with `calls` and total `durationMs`. All accounts including Platform Owners contribute. The report has no account filter. Small groups may represent one person.

Enabled learner, author and Boards profiles also get [report_friction](agent-guide/optional/report-friction.md). It accepts fixed choices only and has no effect on ordinary tasks. The same account gets ten reports per UTC clock hour across credentials and replicas. Feedback uses at most eight of the process’s 16 pending diagnostic writes. Only a confirmed count returns `saved: true`. An error can mean the outcome is uncertain, so skip retries. Clients can discover the new Tool on their next catalog refresh. No reconnect is required for existing operations.

Platform Owners can pass `kind: "friction"` to `get_mcp_diagnostics` for up to 100 groups ordered by descending report count. Each group has `tool`, `section` (null when omitted), `category`, `effect` and `reports`. These are self-reports. A group can reflect a single account. The default `kind: "outcomes"` keeps the existing response.

Counts cover authenticated learning Tools including Boards on both MCP transports. Input and output validation failures, missing objects and handler errors are counted separately. Authentication, unknown Tools, administrative Tools, feedback, discovery and transport failures are outside coverage. Durations cover validation and execution, capped at five minutes each. Samples can be dropped on errors or overload. An empty day can mean no collection. See [ADR 0085](adr/0085-mcp-diagnostics.md).

An authenticated Session can remove its account’s existing totals and hourly counter with `DELETE /api/mcp-diagnostics`, even when collection is off. Stop calls first if you need the tables to stay clear for that account. To stop collection and reporting across the deployment, set `NUXT_MCP_DIAGNOSTICS=drain`. This keeps cleanup running without new samples. Keep it running until all three tables are empty. Both enabled and drain prune expired rows on startup and every five minutes in batches of 500 per table. The tables retain today and the previous 29 UTC days of counts and the current UTC hour of quota. For rollback to an older release, keep equivalent cleanup running for any retained data. Monitor for expired rows after database downtime.

## Run with Docker

Save the runtime values in a private `startodel.env` file outside the build context. From the repository root, run the following commands with its path. This example publishes the app on loopback for a reverse proxy on the host. If PostgreSQL runs on a private Docker network, also pass `--network <network>` to both the application and manual migration commands.

```sh
docker build -t startodel:local .
docker run -d --name startodel --env-file /path/to/startodel.env \
  -p 127.0.0.1:3000:3000 startodel:local
curl -fsS http://127.0.0.1:3000/api/health
```

Once startup finishes, expect `{"ok":true,"db":"up"}`. The image healthcheck reads both fields because a database outage also returns HTTP 200.

## Set up Dokploy

1. Create a project. Add a **PostgreSQL** database, set its database name and credentials, deploy it, and wait until it is ready. Copy the internal connection URL for the application. Keep the database on the private service network.
2. Add an **Application** in the same project environment. Select the **GitHub** source, repository, and branch or revision to build. Select the **Dockerfile** build type, set **Dockerfile Path** to `Dockerfile` and **Docker Context Path** to `.`. Leave the build stage empty to select the runtime stage. [Dokploy build types](https://docs.dokploy.com/docs/core/applications/build-type)
3. Under **Environment**, enter the runtime variables above, using the database's internal URL and the credentials from your GitHub OAuth App. Save the environment. The build itself needs no credentials.
4. Point the public domain's DNS at the proxy. Under **Domains**, add the host, set path `/` and **Container Port** `3000`, enable **HTTPS**, and choose **Let's Encrypt** as the certificate provider. [Dokploy domains](https://docs.dokploy.com/docs/core/domains)
5. Deploy the application. Use the image's healthcheck at `/api/health`. Once healthy, visit `https://<domain>/api/health` and confirm the database is up. Open `https://<domain>` and sign in with GitHub.
6. Open **Advanced** at `/settings/connect`, create a personal MCP Token, copy it and connect the agent to `https://<domain>/mcp` using Streamable HTTP. [MCP client setup](../README.md#connect-your-agent-in-3-steps)
7. To redeploy on every push, install the Dokploy GitHub App on the account or organization that owns the repository and grant it access to the repository. In the application, select that GitHub provider as the source with branch `main` and turn on **Autodeploy**. Each push to `main` then builds and deploys the new commit, and startup migrations run as described below. [Dokploy auto deploy](https://docs.dokploy.com/docs/core/auto-deploy)

## Runner

The optional [Runner](adr/0053-code-runner-service.md) is a private service. Follow the [Runner host runbook](ops/runner-host.md) for setup, verification, deployment and rollback. Leave `NUXT_RUNNER_URL` and `NUXT_RUNNER_SECRET` empty until both pinned sandbox images pass the gVisor acceptance gate.

On de2, Docker 29.9.2 picked up `runsc` on reload without a restart. Node 26.15.0 reported `4.19.0-gvisor`. In Dokploy v0.31.7, the web Application's Network setting replaces its default networks. Deploy Compose first to create `startodel-runner`, then attach the Application to both that overlay and `dokploy-network` for Traefik. With no domain, Dokploy leaves the Runner and proxy off `dokploy-network`.

Run one Runner per Engine. On startup it removes all containers carrying its label after the proxy rechecks ownership. A sandbox also exits two seconds after its wall limit if the Runner disappears. All requests require `Authorization: Bearer <secret>`. The server derives `X-Runner-Subject` from the User id and the run purpose (`learn` or `author`). Keep both headers out of logs. The app and Runner each enforce capacity (HTTP 503) and per-subject limits (429). Learn runs default to 10 per minute (`NUXT_RUNNER_PER_MINUTE`) and author runs to 60 (`NUXT_RUNNER_AUTHOR_PER_MINUTE`). Set the Runner's `RUNNER_PER_MINUTE` to at least the author budget. It defaults to 60. A container left at the previous default of 10 rejects author runs the app has already allowed. An image from before this default already reads the variable, so set it and recreate the container. A rebuild is unnecessary when the variable is set. Concurrency (`NUXT_RUNNER_CONCURRENCY` and `RUNNER_CONCURRENCY`) stays shared at 2.

If author verification returns a rate limit with runs left in `runnerBudget`, check the Runner’s per-subject limit. The app counts each request it sends. The Runner tracks its own window and supplies `Retry-After` on 429. With an older Runner image that omits the header, the app uses its own window.

From the app network, authenticated `GET /v1/health` checks the proxy, sandbox runtime and both images. `GET /v1/runtimes` lists runtime IDs, versions and commands. `POST /v1/runs` accepts up to 512 KiB of JSON. The ceilings are 5,000 ms wall time, 3,000 ms CPU time, 256 MiB memory, 64 tasks, 64 KiB each for stdin, stdout and stderr, and 1 MiB per file on a 16 MiB tmpfs. The [source file limits](adr/0054-runnable-and-annotated-code-blocks.md#several-files-in-one-block) also apply.

The supervisor reads CPU use and peak memory from the sandbox cgroup. When only current memory is available it samples every 50 ms. Without controller counters the supervisor can report only its own usage. Verify accounting on the target runtime before enabling it.

The app supplies stored hidden tests as `role: "hidden"`. Each test file runs in a separate child with its input supplied through a pipe. The [supervisor](adr/0053-code-runner-service.md#test-report-channel) authenticates the reporter stream and returns newline-delimited JSON events, including separate program output events. Keep this raw report server-side. Tests that import a submission share a Node process with it. For confidential assertions, exercise the learner program through a child process. Python unittest reporters run in isolated mode and use a subprocess for learner code. Pre-pull both images and run the [host checks](ops/runner-host.md#verification) before an upgrade.

### Runner tests

Run the [gVisor acceptance gate](ops/runner-host.md#gvisor-acceptance-gate) on the target host after every image or runtime change. The suites start temporary HTTP servers on loopback and skip if the requested Engine or runtime is unavailable. CI sets `NODE_ENV=test` and `RUNNER_TEST_ALLOW_RUNC=1` for trusted fixtures on a disposable GitHub runner. Never set the flag in deployment.

The command arguments initially carry the encoded files. Clearing them does not guarantee confidentiality on every runtime. Verify under `runsc` that learner code cannot read the hidden marker through sandbox procfs.

## Migrations and rollback

For the separate, one-time data operation in ADR 0058, see [Move legacy Exercises](ops/migrate-legacy-exercises.md). Deploying the schema does not run that job.

On startup, the container connects to PostgreSQL and takes a session-level advisory lock. Drizzle applies the pending SQL migrations shipped in the image. Other starting replicas wait for the lock, then check the same migration journal. The server starts only after migration succeeds. A failed migration exits the process so the failure is visible in the container logs.

To migrate separately, export `DATABASE_URL` in the calling shell and run the image once. This command exits when migrations finish.

```sh
docker run --rm -e DATABASE_URL startodel:local node migrate.mjs
```

You can then start the application with `RUN_MIGRATIONS=false`. This flag skips the automatic step only. Take a database backup before upgrading. Before redeploying a previous image or rebuilding its commit, check the [Board rollback procedure](#rolling-back-board-tools). Applied migrations persist. If that version requires the old schema, stop all application replicas, restore the matching backup and start the previous version. Restoring a backup discards writes made after that backup.

For [Board undo](adr/0072-selective-board-undo.md), apply both 0064 and 0065 before serving the new image. Keep both migrations when rolling back to the preceding Board revision events image. During overlap or rollback, PostgreSQL rejects attempts by that image to reuse a retired ID or append a focus step from a stale base. The previous image reports HTTP 500 for these conflicts and the transaction rolls back. Reload the Board and submit the edit against the current revision with fresh IDs. The new image reports HTTP 409. Edits committed by the previous image remain in history without an undo action.

### Rolling out Code Block experiments

[Code Block experiments](adr/0087-code-block-experiments.md) use the existing Lesson and Translation JSONB columns. There is no migration. Earlier readers reject rich Blocks, drop translated text or silently erase a field on replacement. Merging to `main` can deploy an image. **Keep writes disabled until both the readers and the separately reviewed panel have finished rolling out.**

1. **Stage the readers.** Start with the writer-disabled reader and panel build at `fd75560d8508c191b281e2c76e29140b4280c251`. Keep `NODE_ENV=production`. The test override is for isolated fixtures only. Do not seed, import or manually write experiments in a shared database. Confirm legacy Lessons, Translations, public readings and unrelated edits still work. Check each instance's `update_lesson` description says `Code Block experiment writes are disabled`.
2. **Verify the panel and fleet.** Record the exact reader and panel commits, deployed image digests, active replicas and tasks for every service sharing the database. Include Session, MCP, public and enrolled readers, review, import and background workers. Drain in-flight requests and stop all older consumers. Check the restart and scaling templates. Pin and test a rollback image that includes both the readers and the panel with writes disabled. A response through a load balancer cannot prove this inventory. If any consumer is uncertain, stay disabled.
3. **Rehearse both phases on an isolated database.** Exercise a legacy Lesson and paired original and Translation preview and apply through MCP. Check the enabled panel, optional reveal without Run, review redaction, public fallback and replay. Return to that rollback image. Verify the panel still shows the instructions and optional reveal in both languages, unrelated edits preserve the experiment and blocked mutations and stale replacements leave no partial writes.
4. **Approve enablement separately.** This release [enables writes by default](../packages/db/src/code-experiments.ts). Attach the inventory and rehearsal results before approving it. No production environment change is needed. During this rollout a reader-only task may still reject edits. Refresh tool discovery and check each instance’s `update_lesson` says `A runnable edit-code Block can include experiment` before authoring real content.
5. **Keep the verified writer-disabled image at `fd75560d` as the rollback floor.** If you need to stop experiment writes, restore the pinned image from step 1. Never roll back to an older build, strip fields, rewrite Translation hashes or rewind the database to roll back this feature.

### Rolling out longer Board presentations

Earlier images reject drafts and public snapshots with more than 32 steps, including Lesson pins. No migration is required. Before deploying, block and drain `/mcp` and Session Board writes at every ingress, including edits, undo and publication. Replace all replicas sharing the database, including internal callers, public readers and pin validators. Verify the deployed digests and drain old requests before reopening writes. Reload open workspaces and refresh the MCP tool list for the expanded step index range.

Rehearse a longer route, review, publication and Lesson pin on an isolated database first. Once longer paths may have been written, roll forward with compatible readers and undo handling. A short current draft does not rule out a longer immutable snapshot or a restorable path in history.

### Rolling out Board measurements

This release [enables visual writes by default](../packages/db/src/board-details.ts). Ordinary paragraph, list and code writes remain available. No migration, backfill or environment change is needed.

1. **Deploy readers first.** Verify every instance serving the database is on #729 (`58112626ff1207a41d3c84c913eacd564a63b75d`) or a compatible build before approving the writer release. Drain older readers. Keep the #729 reader-only image for rollback.
2. Rehearse preview, save, retry, undo, review, publication, Lesson pins and revocation on disposable data. After approval, deploy the writer to all instances. Refresh MCP tools once and check that `apply_board_ops` offers `dryRun` and advertises `Visual writes enabled` for all 19 variants across `measure`, `compare`, `tabular`, `sequence`, `relation` and `accent`.
3. **Roll back no further than #729** once writers can receive traffic. Restoring that image stops new visual writes. Earlier readers can reject drafts, inverses and immutable snapshots even after undo or clearing details. Never route reads to them, strip fields, rewrite versions or repoint pins. This supersedes the older Board rollback instructions below.

### Rolling out Board details

[Structured Board content](adr/0082-board-details.md) extends strict v1 JSON without a SQL migration. An older reader can reject a draft or fail to resolve a Lesson pin. This release [enables writes by default](../packages/db/src/board-details.ts). A push to `main` may deploy the image automatically. **Complete the reader checks before merging the enablement PR.**

1. **Deploy readers first.** Use the reader-only release at `d8e5c67e82d63711ac1a73f731de6f195dae8c21`. Session and MCP additions and edits must omit `details`, including `null`. A removal or undo cannot change blocks. New rich publications are blocked. The server returns `DETAILS_DISABLED` before committing the batch. Plain edits, layout, unchanged blocks, exact receipt replays, issued versions and revocation continue to work. The only override is for isolated test processes. Keep `NODE_ENV=production` in deployed images.
2. **Verify the rollout before enabling.** Record the deployed image digest and active tasks for each service sharing this database, including internal callers, MCP, Session, previews, public readers, Lesson pin validation and background jobs. Drain old requests and confirm every older task has stopped. Verify the rollback image and any autoscaling template contain these readers. Check each instance’s `apply_board_ops` description says `content.details writes disabled`. A single healthy response through a load balancer cannot establish this. If the inventory or rollout is uncertain, stay on the reader-only release.
3. **Enable separately.** Exercise both phases on an isolated database with a legacy version, an MCP edit, a publication, a Lesson pin and undo. Confirm both snapshots still resolve after undo. Review the results and the rollout evidence before approving the writer release. No production environment edit is needed. During this second rollout all readers understand blocks, although a reader-only task may still reject a write. Refresh tool discovery after rollout and confirm every instance shows `content.details writes enabled`. Refresh open Board tabs before previewing publication.
4. Before the visual release, `d8e5c67e` was the rollback floor for ordinary details. Follow the [visual rollback procedure](#rolling-out-board-measurements) once visual writers can receive traffic, even after clearing details or undoing a change. Never strip details, rewrite versions or repoint Lesson pins.

### Rolling out Board card sizes

[Card resizing](adr/0079-board-card-size.md) needs no SQL migration. Earlier images strictly validate the v1 JSON and cannot read resized documents or versions. Before switching, block Session POSTs to `/api/boards/<uuid>/changes` at every ingress and drain in-flight writes. Replace all replicas, including those handling MCP, publication and Lessons, before restoring that route. Use maintenance mode if a client can bypass the block.

Once a resize has committed, **keep a resize-aware image on every replica**, including during rollback. Undo leaves a size revision and immutable receipts. Old writers also cannot check the size revision before deleting a card. Roll forward with a compatible fix or revert only the UI while retaining the document, receipt and snapshot support. Never strip dimensions or rewrite an issued version.

### Rolling out Board title changes

Migration 0071 changes only the Agent receipt check. The previous check rejects Agent renames. The previous history reader throws on their inverse-free receipts, including after another title change.

1. At every ingress, including internal callers, return 503 for all `/mcp` requests. Drain in-flight calls. Verify an unauthenticated POST returns 503 before authentication. If any caller can bypass the block, use maintenance mode.
2. Apply 0071 once and keep MCP blocked until **every** replica serving Boards and history runs the compatible image. During overlap, old graph and Session writes still work. On a disposable upgraded database, use an existing credential to find a Board, add a card and rename it. Verify the Owner’s `GET /api/boards/<uuid>/changes` returns an Agent rename without undo, the graph change can still be undone and the same credential replays the rename across replicas. Then restore MCP traffic.
3. To roll back before any Agent rename, block and drain MCP again. Verify `SELECT NOT EXISTS (SELECT 1 FROM board_changes WHERE actor = 'mcp' AND inverse IS NULL AND edit_inverse IS NULL)` returns true. Retain 0071. After replacing all replicas, verify the prior catalog omits both new Tools before reopening MCP.
4. After a rename or if uncertain, roll forward or disable the new Tools while retaining compatible history readers. Never route history to the old image. For an emergency mixed rollback, block and drain `/mcp` and all reads of `/api/boards/<uuid>/changes` (including HEAD) at every ingress before introducing an old replica. Probe both routes for 503 and keep them blocked until all readers are compatible. Use maintenance mode if isolation cannot be guaranteed. Keep the migration and every receipt intact. Also follow the older restrictions below if rolling back further.

### Rolling out private Board reviews

Apply [migration 0070](adr/0080-board-claim-reviews.md) before serving `get_board_review` and `record_board_review`. Use the same `NUXT_APP_SECRET` across replicas. Rotation invalidates outstanding review tokens. Refresh the reads before submitting new findings. On rollback keep the table and its trigger. Earlier images ignore review receipts. The [title change restrictions](#rolling-out-board-title-changes) still apply after migration 0071, along with the card size and Board Tool restrictions.

### Rolling back Board Tools

After the [visual release](#rolling-out-board-measurements), the earlier images below are incompatible even for reads. Use the #729 rollback procedure above.

Apply migration 0069 before starting the [Board Tools](adr/0077-board-learning-tools.md) image. It extends creation and graph receipts. Existing MCP Tokens and Connections acquire these Tools as soon as they reach a new replica. Block `/mcp` and drain requests throughout the switch until all replicas support actor-aware replay.

After any MCP Board write, or if unsure, **keep migration 0069 and disable Board writes before routing traffic to an older image**. A Session on `6b6a4dc0` can repeat an Agent's creation request ID and title, or an identical `editNode` batch, and receive success. No row changes, so a write trigger cannot prevent the false acknowledgement. Disconnecting the Agent or undoing the change leaves the receipt intact.

1. At every ingress return HTTP 503 for `/mcp` and for every method except GET and HEAD on `/api/boards` and its descendants. Include normalized paths and internal callers. If clients can bypass these rules, keep the service in maintenance. Drain in-flight requests.
2. Check that empty POSTs to `/mcp`, `/api/boards` and `/api/boards/<uuid>/changes` return 503 before authentication. Deploy the previous image with `RUN_MIGRATIONS=false`. Preserve documents and receipts. Repeat the probes.
3. Keep Board writes blocked on `6b6a4dc0`. Once all replicas run that image, ordinary MCP traffic can resume after verifying on an isolated instance with an active learner credential that `create_board`, `get_board` and `apply_board_ops` are absent from the catalog and all three calls fail. Otherwise leave `/mcp` blocked.
4. Test a candidate image against a disposable migrated database. Through MCP on a compatible image, create a Board, add a card and edit its label. As that Owner, send the matching creation `requestId` and original title as `name` to the candidate's Session endpoint. Repeat the edit with the exact same `requestId`, `baseRevision` and `ops` at `/api/boards/<uuid>/changes`. Require HTTP 409 with `REQUEST_REUSED` in both cases, one Board and an unchanged revision. The original credential must still replay both original receipts on the compatible image. See the creation and focus receipt tests in `apps/web/test/boards-http.ts`.
5. Block `/mcp` again during the switch. Restore writes and MCP traffic only after every serving replica passes the actor checks.
