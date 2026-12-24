# Startodel agent skills

The installable skills cover onboarding, building Tracks on any subject, an optional repository workflow, [rebuilding an existing Track](skills/startodel-rebuild-track/SKILL.md), GrillSessions, Reviews, Content Audits and [explaining a question on a Board](skills/startodel-explain-on-board/SKILL.md). Both Track building skills teach comparison and deep-dive modes, then guide the agent through writing a Lesson. Choose the repository workflow only when the learning goal depends on a specific revision. It adds a trace through source and tests.

Each folder under [skills](skills/) contains a generated `SKILL.md` with workflow steps and shared rules. The two build skills also include worked Lessons at different levels, reference Topics on an Athenian agenda and a Node.js stream and a roadmap template under `references/`. Edit the [agent guide](../../docs/agent-guide/README.md) and run `pnpm guide:build && pnpm skills:build` at the repository root to update the MCP resources and installable skills together.

For a build, rebuild or Content Audit start with [Review the teaching across a Track](../../docs/agent-guide/references/teaching-review.md) or call `read_guide` with `name: "teaching-review"`. One author traces each objective across the full route, arranges fresh contexts and follows repairs through changed cases. Resume with `list_track_probes` and `get_probe_evidence`. Report these findings separately from grades. See the [worked progression across two Topics](../../docs/agent-guide/references/lesson-design.md) and [flagship rubric](../../docs/agent-guide/references/flagship-standard.md). MCP clients can use `read_guide` with the names `rebuild-track`, `lesson-design`, `content-audit` and `flagship-standard`.

The build, rebuild and Content Audit skills include the same [editorial standard](../../docs/agent-guide/references/editorial-standard.md) and [Exercise quality bar and self-review checklist](../../docs/agent-guide/references/exercise-quality.md) under `references/`. MCP clients can call `read_guide` with `name: "editorial-standard"` or `name: "exercise-quality"`.

## Install

1. Use the existing learner Connection. If the client is not connected yet, connect it to your installation’s `/mcp` endpoint with OAuth or an MCP Token. [Connection instructions](../../README.md#connect-your-agent-in-3-steps)
2. From the root of a Startodel checkout, copy the **whole skill folders** to your client’s user or project skills directory. For a client that reads user skills from `~/.agents/skills/`, run the following command.

   ```sh
   mkdir -p ~/.agents/skills
   cp -R packages/skills/skills/startodel-* ~/.agents/skills/
   ```

3. Check that each installed folder contains `SKILL.md` and that each Track skill opens its linked local references. Ask the connected agent to call `get_guide` for the Next Step.
