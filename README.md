# Startodel

**Your agent builds the course. Startodel makes you learn it.**

<img width="100%" alt="Startodel landing hero: Your agent builds the course. Startodel makes you learn it, with an example Node.js streams track graph" src="docs/assets/readme-hero.jpg" />

Startodel is an open-source, personal learning platform for experienced developers. There is no catalog of ready-made courses. You connect the agent you already use, such as Claude or ChatGPT, and it builds a Track for exactly what you need to learn: a graph of Topics drawn from documentation, best practices, interview questions or a GitHub repository. Startodel keeps the structure, the Lessons, your Mastery and the review schedule, so every session picks up where the last one stopped.

[Open Startodel](https://startodel.com) · [Design system](https://startodel.com/design) · [Roadmap](https://github.com/orgs/startodel/projects/1) · [Documentation](docs/README.md) · [Agent guide](docs/agent-guide/README.md)

## Why Startodel

- **Learn what you actually need.** A Track is built for your goals, what you already know and your grade, not for an average student.
- **Bring your own agent.** Your agent writes Tracks and Lessons and judges your answers. Startodel stays free and does not run a model of its own.
- **Practice as you learn.** Lessons mix theory, code, production callouts, links, YouTube videos and Quizzes. Track Exercises offer optional practice with hints and solutions.
- **Get grilled.** A Grill asks about 15 questions to answer in your own words. Weak Topics and due reviews come first.
- **Remember it.** Each Topic has a Mastery level from 0 (don't know) to 4 (internals) and a Leitner review schedule. **Next step** on the dashboard tells you what to do now.
- **Share what you built.** A Public Track has a short link at `/t/<slug>` in English or `/ru/t/<slug>` in Russian. Anyone can read it. Anyone can start an original Public Track. They study the author’s Lessons, so the author’s edits reach them at once, and keep their own progress. Starting a Track lets its author see your progress and answers in that Enrollment. Profile answers stay private.
- **Your Public Profile.** Your editable public handle sets the address, `/u/<handle>`. Visitors see your handle, display name, avatar, Public Tracks and any headline, bio or links you add. The profile and its heatmap are enabled by default. The heatmap shows daily counts of activity on Public Tracks. You can hide it, include private activity in the daily totals, or share Topic counts at each Mastery level for Public Tracks you have studied.
- **Yours to run.** The source code is MIT licensed. Self-host with one Docker image and PostgreSQL. The interface is in English and Russian.

## What's inside

- **Sign-in** with email (a one-time code or link) or a connected GitHub or Google account, on one page.
- **Home.** After sign-in, the dashboard offers two paths: connect an agent, or open a ready-made public Track. A link to someone else's Track opens that Track. Instructions for ChatGPT, Claude, Grok Bot and other agents are at `/settings/connect`.
- **MCP server** at [`https://startodel.com/mcp`](https://startodel.com/mcp) with Tools for Tracks, Topics, Lessons, progress, reviews and Grills. Agents connect with OAuth, or with a personal MCP Token. Every Tool acts only on its owner's data, except Platform Owner Tools, which read installation-wide aggregates ([ADR 0046](docs/adr/0046-platform-owner-tools.md)).
- **Agent guide and skills.** `get_guide` reads your learning state and suggests the next step. The [agent skills](packages/skills/README.md) cover onboarding, building a Track with or without a repository, [revising a Track](packages/skills/skills/startodel-rebuild-track/SKILL.md), Grills, reviews, [Content Audits](packages/skills/skills/startodel-content-audit/SKILL.md) and [visual explanations on Boards](packages/skills/skills/startodel-explain-on-board/SKILL.md).
- **Signal**, the design system. Every product page is built from the same components as its specimen in the [showcase](https://startodel.com/design). Interface for upcoming features is already drawn at [/design/planned](https://startodel.com/design/planned).

## Connect your agent in 3 steps

1. [Sign in to Startodel](https://startodel.com). The dashboard is the home.
2. Add `https://startodel.com/mcp` to your agent:
   - **ChatGPT** (web): Plugins → **+** → **Add custom MCP server**. Custom MCP servers are available on some ChatGPT plans only.
   - **Claude:** Customize → Connectors → **+** → **Add custom connector**.
   - **Grok Bot:** add a custom connector and paste the URL.
   - **Other MCP clients** such as Codex or Claude Code: add the URL as a Streamable HTTP server.
3. Open the sign-in window from your client, sign in to Startodel, and select **Allow**. Then ask your agent to call `get_guide` and build your first Track.

For a CLI or automation, open **Advanced** at `/settings/connect`. Create a personal MCP Token, copy it before dismissing the notice, and send `Authorization: Bearer <token>` with every request. Disconnect an OAuth app or revoke a token in **Settings → Connections**. Details are in the [agent guide](docs/agent-guide/README.md).

<details>
<summary>Example <code>mcp.json</code> with an MCP Token</summary>

The editor prompts for the token, so it never lands in the file. [Client configuration reference](https://code.visualstudio.com/docs/agents/reference/mcp-configuration#_input-variables-for-sensitive-data)

```json
{
  "servers": {
    "startodel": {
      "type": "http",
      "url": "https://startodel.com/mcp",
      "headers": { "Authorization": "Bearer ${input:startodel-token}" }
    }
  },
  "inputs": [
    {
      "id": "startodel-token",
      "type": "promptString",
      "description": "Startodel MCP Token",
      "password": true
    }
  ]
}
```

</details>

## Tech stack

- [Nuxt 4](https://nuxt.com) and Vue, with [@nuxtjs/i18n](https://i18n.nuxtjs.org) for English and Russian routes
- PostgreSQL with [Drizzle ORM](https://orm.drizzle.team)
- Sign-in with [nuxt-auth-utils](https://github.com/atinux/nuxt-auth-utils) (GitHub and Google OAuth and sealed Sessions) and email codes over SMTP
- [Model Context Protocol](https://modelcontextprotocol.io) over Streamable HTTP, with built-in OAuth (dynamic client registration, PKCE, rotating refresh tokens)
- [Vite+](https://viteplus.dev) for linting, formatting and tests
- A Docker image deployed with Dokploy

The pnpm workspace contains the web app in `apps/web`, framework-free domain types in `packages/core`, the database schema and migrations in `packages/db`, and the agent skills in `packages/skills` (`@startodel/skills`).

## Local development

You need Docker and the Node.js version from `.nvmrc`.

```sh
nvm install
npm install --global pnpm@12.23.0
pnpm install
cp .env.example .env
```

In `.env`, set `NUXT_APP_SECRET` to a random value of at least 32 characters (for example `openssl rand -base64 32`). For GitHub sign-in, [create a GitHub OAuth App](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app) with the callback `http://localhost:3000/auth/github` and fill in `NUXT_OAUTH_GITHUB_CLIENT_ID` and `NUXT_OAUTH_GITHUB_CLIENT_SECRET`. For Google, register a web client with the exact callback `http://localhost:3000/auth/google` and set `NUXT_OAUTH_GOOGLE_CLIENT_ID` and `NUXT_OAUTH_GOOGLE_CLIENT_SECRET`. The [Privacy Policy](docs/legal/privacy.en.md) describes the account data used by each method. In development, sign-in emails are captured instead of sent.

```sh
set -a; . ./.env; set +a
docker compose up -d --wait
pnpm db:migrate
pnpm dev
```

Open [localhost:3000](http://localhost:3000). [`/api/health`](http://localhost:3000/api/health) returns `{"ok":true,"db":"up"}` when the database answers.

Before you open a pull request, run `pnpm check` and `pnpm test`. Set `DATABASE_URL_TEST` to an empty PostgreSQL database to include the database and isolation tests. To run your own instance, follow the [deployment guide](docs/deploy.md).

## Documentation

- [Documentation index](docs/README.md): every guide and architecture decision record
- [Domain glossary](docs/CONTEXT.md)
- [Architecture decisions](docs/adr/)
- [Design concept](docs/design/CONCEPT.md) and [planned components](docs/design/PLANNED.md)
- [Deployment guide](docs/deploy.md)

## Roadmap

Planned work lives on the [Startodel Roadmap](https://github.com/orgs/startodel/projects/1) board, grouped into Now, Next and Later.

## Contributing

Issues and pull requests are welcome. Read the [contribution guide](CONTRIBUTING.md) for the branch workflow, commit style and interface language rules.

## License

The Startodel source code is [MIT licensed](LICENSE) © Nick Kosarev. Tracks and other user content belong to their authors. See the [Terms of Use](docs/legal/terms.en.md) for the permissions that come with publishing a Track. Send complaints, legal notices and privacy requests to abuse@startodel.com.
