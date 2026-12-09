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

| Tool                     | When to call it                                                                                                                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_platform_overview`  | Count registered, active and agent-connected Users, content and learning activity. Traffic includes rolling 7- and 30-day Page Visits and Daily-unique Visitors.                                                  |
| `get_signup_funnel`      | Find where a signup cohort stops progressing, from the Onboarding Questionnaire through the first completed Review. Pass an inclusive UTC `since` date or a number of calendar `days`. Omit both for all signups. |
| `get_growth`             | Compare signups, first Lesson reads and distinct active Users by UTC day or Monday-start week. For example, pass `{"days":90,"interval":"week"}`. The default covers 30 days in daily buckets.                    |
| `get_content_health`     | Check Track Visibility, current Block Audit coverage, Invite Code redemption and the ten Topics with the most currently enrolled learners. Private-only Topics have a null title.                                 |
| `get_traffic`            | Count Page Visits and Daily-unique Visitors by source, device and landing path. Set `limit` for the top paths (default 10, maximum 100). Set `interval` to `day` or `week` for the series.                        |
| `get_acquisition_funnel` | Compare visitor-days, signups, agent connections, first authored or joined Tracks and first marked Lesson reads, overall and by first-touch source. Each conversion divides by the preceding count.               |

Both traffic reports accept `since` (inclusive UTC date) or `days` (UTC calendar days including today, default 30). Start with `collectedSince`, the first Page Visit or null. Visits before collection began are unknown. Individual visits are retained for 13 months. The server counts HTML landings. Client-side navigation and upstream cache hits do not reach collection. Counts sum distinct visitors per UTC day, including in weekly buckets. Weeks start on Monday and include only visits in the requested period.

Traffic groups each visit under its UTM source, external referrer host or direct entry, in that order. Acquisition assigns each visitor-day to the earliest of those sources. Unmatched signups appear under `unattributed`. A Signup Source requires the same browser, network and host on the signup day. Unmatched signups and shared browsers can raise visitor-to-signup conversion above 100%. A zero denominator gives null. See [ADR 0047](adr/0047-first-party-traffic.md).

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

## Migrations and rollback

On startup, the container connects to PostgreSQL and takes a session-level advisory lock. Drizzle applies the pending SQL migrations shipped in the image. Other starting replicas wait for the lock, then check the same migration journal. The server starts only after migration succeeds. A failed migration exits the process so the failure is visible in the container logs.

To migrate separately, export `DATABASE_URL` in the calling shell and run the image once. This command exits when migrations finish.

```sh
docker run --rm -e DATABASE_URL startodel:local node migrate.mjs
```

You can then start the application with `RUN_MIGRATIONS=false`. This flag skips the automatic step only. Take a database backup before upgrading. To roll back the application, redeploy the previous image or rebuild its commit. Applied migrations persist. If that version requires the old schema, stop all application replicas, restore the matching backup and start the previous version. Restoring a backup discards writes made after that backup.
