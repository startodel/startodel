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

### Platform Owner reports

Set `NUXT_PLATFORM_OWNER_IDS` to a comma-separated list of internal User UUIDs on every replica. An empty value grants nobody access. A signed-in User can find their UUID in `user.id` at `/api/me`. Redeploy after adding or removing a UUID. The User’s existing OAuth Connections and personal MCP Tokens receive the updated catalog on their next `tools/list` request to `/mcp`.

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

## Optional study radio

The player is off by default. To enable it, prepare a persistent directory on the same host as the application, outside its source checkout, image and public web root. Set `NUXT_PUBLIC_LEARNING_RADIO=true` on the web application. Mount the whole directory, not just `playlist.json`, so the container sees atomic playlist replacements. With Docker Compose, use a read-only bind mount:

```yaml
# Apply to the web service in your deployment, not the database.
volumes:
  - type: bind
    source: ./radio-data
    target: /data/radio
    read_only: true
    bind:
      create_host_path: false
```

With `docker run`, use `--mount type=bind,src=/absolute/path/to/radio-data,dst=/data/radio,readonly`.

In a **Dokploy Application** (v0.31.7), open **Advanced → Volumes → Add Volume**, choose **Bind Mount**, enter the absolute host directory as **Host Path** and `/data/radio` as **Mount Path**, then redeploy. The Application form has [no read-only mount option](https://github.com/Dokploy/dokploy/issues/1950). Before deploying, make a host account **other than UID 1000** own the directory, `playlist.json` and the MP3s. Set the directory to `0755` and the files to `0644`. The unmodified app runs as `node` (UID 1000): it can read the files but cannot modify or replace them. This relies on filesystem permissions, not a read-only mount.

For any deployment, the directory must be traversable and its files readable by the app. If deploying multiple web replicas, provide the same data to all of them. Set `NUXT_LEARNING_RADIO_DIR` only if you change the default container path, `/data/radio`.

Place MP3s you have permission to use in that directory, with a UTF-8 `playlist.json`:

```json
{
  "version": 1,
  "tracks": [
    {
      "id": "study-001",
      "title": { "en": "First track", "ru": "Первый трек" },
      "file": "study-001.mp3",
      "durationMs": 150000
    }
  ]
}
```

Start each ID and filename with an ASCII letter or digit. IDs may also contain `_` and `-` (up to 64 characters total). Filenames are flat: the stem may also contain `_`, `-` and `.` (up to 120 characters), followed by lowercase `.mp3`. Both titles must be nonempty after trimming (up to 120 characters each). Use an integer duration of 1–86,400,000 milliseconds. The manifest accepts only the fields shown above, at most 500 entries and at most 256 KiB.

**Add a track without redeploying:**

1. As the host account that owns the catalog, copy the MP3 into the mounted directory under a new filename; give it mode `0644` (for example, `chmod 644 study-002.mp3`).
2. Copy the current `playlist.json` to `playlist.json.new` in the same directory. Append an entry with a new `id`, both titles, the exact `file` name and its `durationMs`. Run `chmod 644 playlist.json.new`, then `mv playlist.json.new playlist.json` from that directory to publish the complete catalog atomically.
3. Reload the signed-in desktop app to pick up the new track. No rebuild or redeploy is needed for catalog updates. Keep existing entries where possible: removing an ID can interrupt listeners when their player requests another byte range.

Browsers may reuse a track for one hour without contacting the server. If you replace an MP3 under the same ID, listeners receive the new bytes after their browser revalidates; use a new ID to avoid that delay. The catalog is not cached.

**If the player is missing:** Signed-out requests to `GET /api/radio` and `GET /api/radio/tracks/<id>` return **401** regardless of the flag. When signed in with the flag off, both return **404**. When signed in, inspect `GET /api/radio`: invalid JSON, a schema violation or a duplicate ID or filename makes the **whole** catalog empty (`{"tracks":[]}`), without an operator-facing log. The navigation control stays hidden on reload. With a valid manifest, a missing, unreadable, empty or symlinked MP3 skips only that entry; its track URL returns **404**.

The desktop player streams one shuffled station from same-origin MP3s, without repeating a track until the cycle ends. To roll back, turn off the flag and redeploy; the music directory is unchanged. Back up the directory separately. The repository's MIT license covers the implementation, not audio you provide.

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

You can then start the application with `RUN_MIGRATIONS=false`. This flag skips the automatic step only. Take a database backup before upgrading. To roll back the application, redeploy the previous image or rebuild its commit. Applied migrations persist. If that version requires the old schema, stop all application replicas, restore the matching backup and start the previous version. Restoring a backup discards writes made after that backup.
