import { auditTrackGreen } from "../../../packages/db/test/audit-fixture";
import { chromium, chromePath } from "./browser";
import en from "../i18n/locales/en.json";
import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";

export function enrollmentHttpTests(
  database: () => Database,
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
  origin: () => string,
) {
  test("an enrolled learner never receives the author's internal id or private Track fields", async () => {
    const a = await signIn("enroll-author"),
      b = await signIn("enroll-learner");
    const { user, handle } = await (await request("/api/me", a)).json();
    const db = database();
    const author = forUser(db, user.id);
    const track = await author.createTrack({
      title: "Enrolled reads",
      slug: "enrolled-" + crypto.randomUUID(),
    });
    const topic = await author.upsertTopic({ slug: "enrolled-read", title: "Enrolled read" });
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Readable",
      blocks: [{ id: "t", type: "theory", markdown: "Shared with learners." }],
    }))!;
    await author.attachTopics(track.id, [topic.slug]);
    await db.$client.query("update tracks set visibility='public', pin_order=1 where id=$1", [
      track.id,
    ]);
    expect(
      (await request("/api/tracks/enroll", b, "POST", { login: handle, slug: track.slug })).status,
    ).toBe(201);

    const privateFields = ["publishedTermsVersion"];
    const leaks = (value: unknown) => {
      expect(value).not.toHaveProperty("error");
      const text = JSON.stringify(value);
      expect(text).not.toContain(user.id);
      for (const field of privateFields) expect(text).not.toContain(`"${field}"`);
    };
    const get = async (path: string) => {
      const response = await request(path, b);
      expect(response.status).toBe(200);
      return response.json();
    };
    const list = await get("/api/tracks");
    expect(list).toMatchObject([
      { id: track.id, enrolled: true, author: handle, userId: null, pinOrder: null },
    ]);
    for (const body of [
      list,
      await get("/api/tracks/" + track.id),
      await get("/api/tracks/" + track.id + "/graph"),
      await get("/api/lessons/" + lesson.id),
      await get("/api/topics/" + topic.id),
    ])
      leaks(body);

    const { token } = await (
      await request("/api/mcp-tokens", b, "POST", { name: "Enrolled learner" })
    ).json();
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const response = await rpc(
        "tools/call",
        { name, arguments: args },
        { authorization: "Bearer " + token },
      );
      return (await response.json()).result.structuredContent;
    };
    const listed = await call("list_tracks");
    expect(listed.items).toMatchObject([
      { id: track.id, author: handle, userId: null, pinOrder: null },
    ]);
    for (const body of [
      listed,
      await call("get_track", { id: track.id }),
      await call("get_track_graph", { trackId: track.id }),
      await call("get_track_content", { trackId: track.id }),
      await call("get_lesson", { id: lesson.id }),
      await call("get_topic", { id: topic.id }),
      await call("list_lessons", { id: topic.id }),
    ])
      leaks(body);
    expect(await call("check_track", { trackId: track.id })).toEqual({ error: "Not found" });
  });
  test("Invite Track story, content and code management respect the viewer on every surface", async () => {
    const a = await signIn("invite-author"),
      b = await signIn("invite-reader");
    const me = await (await request("/api/me", a)).json();
    const author = forUser(database(), me.user.id);
    const track = await author.createTrack({
      title: "Inside an invite",
      slug: "invite-" + crypto.randomUUID(),
      description: "Story for visitors",
    });
    const topic = await author.upsertTopic({
      slug: "query-internals",
      title: "Restricted topic title",
      summary: "Select an operation.",
    });
    await author.attachTopics(track.id, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Restricted lesson title",
      summary: "Identify a scan.",
      terms: [{ id: "scan", term: "Scan", definition: "Visit rows." }],
      blocks: [
        {
          type: "quiz",
          id: "private-question",
          questions: [
            {
              prompt: "Which operation?",
              options: [{ text: "Plan" }, { text: "Scan" }],
              correctIndex: 1,
            },
          ],
        },
      ],
    }))!;
    const api = "/api/public/catalog/tracks/" + track.slug,
      path = "/t/" + track.slug;
    const tokens = await Promise.all(
      [a, b].map(
        async (cookie) =>
          (await (await request("/api/mcp-tokens", cookie, "POST", { name: "Invites" })).json())
            .token,
      ),
    );
    const call = async (viewer: number, name: string, args: Record<string, unknown>) =>
      (
        await (
          await rpc(
            "tools/call",
            { name, arguments: args },
            { authorization: "Bearer " + tokens[viewer] },
          )
        ).json()
      ).result.structuredContent;
    const codesPath = "/api/tracks/" + track.id + "/invite-codes";
    const ref = { trackId: track.id },
      batch = { count: 2, label: "December" };
    const content = await call(0, "get_track_content", ref);
    const block = content.topics[0].lessons[0].blocks[0];
    const run = await call(0, "start_audit_run", ref);
    expect(run.connectionId).toBeNull();
    await author.updateLessonBlock(lesson.id, block.id, {
      ...lesson.blocks[0],
      title: "Choose an operation",
    });
    const outdated = { lessonId: lesson.id, blockId: block.id, hash: block.hash, level: "green" };
    expect(
      (await call(0, "record_block_audits", { runId: run.id, audits: [outdated] })).error,
    ).toMatch(/Block Hash/);
    const updated = await call(0, "get_track_content", ref);
    const current = updated.topics[0].lessons[0].blocks[0];
    const audit = {
      lessonId: lesson.id,
      blockId: block.id,
      hash: current.hash,
      level: "green",
      comment: "Author audit sentinel",
    };
    const submission = { runId: run.id, audits: [audit] };
    expect(block.audit).toBe("unchecked");
    expect(await call(0, "record_block_audits", submission)).toEqual({ recorded: 1 });
    expect((await call(0, "record_block_audits", submission)).error).toMatch(/only once/);
    const subjectSubmission = {
      runId: run.id,
      audits: [
        {
          kind: "track_text",
          ...ref,
          hash: content.textHash,
          level: "red",
          category: "facts",
          comment: "Correct the Track description.",
        },
        {
          kind: "track_flow",
          ...ref,
          hash: updated.flowHash,
          level: "red",
          category: "gaps",
          comment: "Add the missing prerequisite Topic.",
        },
      ],
    };
    expect(await call(0, "record_subject_audits", subjectSubmission)).toEqual({ recorded: 2 });
    const inspected = updated.topics[0].lessons[0];
    const finding = {
      blockId: current.id,
      comment: "The Quiz asks for a scan without explaining it.",
      correction: "Trace a scan before asking for the operation.",
    };
    const grade = {
      accuracy: 4,
      clarity: 2,
      practice: 4,
      pacing: 4,
      style: 5,
      evidence: {
        blockId: current.id,
        distinction: "A scan visits rows to find matches.",
        changedCase: "With no matching rows a full scan still visits the table.",
      },
      findings: {
        clarity: finding,
        accuracy: { blockId: current.id, comment: "The key identifies a scan." },
        practice: { blockId: current.id, comment: "The Quiz contrasts two operations." },
        pacing: { blockId: current.id, comment: "The heading prepares the choice." },
        style: { blockId: current.id, comment: "The prompt uses a short direct question." },
      },
    };
    const lessonSubmission = {
      runId: run.id,
      rubrics: [
        {
          lessonId: lesson.id,
          revision: inspected.revision,
          hash: inspected.rubricHash,
          rubric: grade,
        },
      ],
    };
    expect(await call(1, "record_lesson_rubrics", lessonSubmission)).toEqual({
      error: "Not found",
    });
    expect(await call(0, "record_lesson_rubrics", lessonSubmission)).toEqual({ recorded: 1 });
    expect((await call(0, "record_lesson_rubrics", lessonSubmission)).error).toMatch(/only once/);
    const rubric = { accuracy: 3, clarity: 4, practice: 5, pacing: 3, style: 4 };
    const finished = await call(0, "finish_audit_run", { runId: run.id, rubric });
    expect(finished.finishedAt).toEqual(expect.any(String));
    const ownerAudit = await request("/api/tracks/" + track.id + "/audit", a);
    expect(ownerAudit.status).toBe(200);
    expect(await ownerAudit.json()).toMatchObject({
      latestRubric: { runId: run.id, finishedAt: finished.finishedAt, ...rubric },
      runs: [{ id: run.id, rubric, lessonRubricCount: 1 }],
      lessons: [{ id: lesson.id, rubric: { ...grade, status: "current", weakAxes: ["clarity"] } }],
    });
    expect((await call(0, "record_block_audits", submission)).error).toMatch(/finished/);
    expect((await call(0, "get_track_content", ref)).topics[0].lessons[0].blocks[0].audit).toBe(
      "green",
    );
    expect((await call(0, "list_audit_runs", ref)).items).toMatchObject([
      { id: run.id, trackId: track.id },
    ]);
    expect(await call(0, "get_track_audit", ref)).toMatchObject({
      inviteReady: true,
      subjects: { trackFlow: { checked: true, level: "red" }, counts: { red: 2, unchecked: 5 } },
      lessons: [
        {
          blocks: [{ comment: audit.comment }],
          rubric: { ...grade, runId: run.id, status: "current" },
        },
      ],
      lessonRubrics: {
        counts: { current: 1, missing: 0, stale: 0 },
        weakest: [{ lessonId: lesson.id, minimum: 2, axes: ["clarity"] }],
      },
    });
    await author.setTrackVisibility(track.id, "public", true);
    const peek = api + "/lessons/" + lesson.id + "/peek";
    for (const publicPath of [api, api + "/lessons/" + lesson.id, peek]) {
      const response = await request(publicPath);
      expect(response.status).toBe(200);
      const projection = await response.json();
      expect(JSON.stringify(projection)).not.toMatch(
        /Author audit sentinel|"audit"|"auditRuns"|rubric|Trace a scan/,
      );
      for (const block of projection.blocks ?? []) expect(block).not.toHaveProperty("hash");
    }
    expect(
      (
        await request("/api/tracks/" + track.id + "/visibility", a, "PATCH", {
          visibility: "invite",
          acceptTerms: true,
        })
      ).status,
    ).toBe(200);
    expect((await request(peek)).status).toBe(404);
    const issued = await call(0, "issue_invite_codes", { ...ref, ...batch });
    const [first, second] = issued.items;
    const listed = await call(0, "list_invite_codes", ref);
    expect(listed.items).toHaveLength(2);
    expect(JSON.stringify(listed)).not.toContain(first.code);
    for (const [name, args] of [
      ["issue_invite_codes", { ...ref, ...batch }],
      ["list_invite_codes", ref],
      ["revoke_invite_code", { ...ref, codeId: first.id }],
      ["get_track_graph", ref],
      ["get_track_content", ref],
      ["search_track_content", { ...ref, query: "operation" }],
      ["get_topic", { id: topic.id }],
      ["get_lesson", { id: lesson.id }],
    ] as const)
      expect(await call(1, name, args)).toEqual({ error: "Not found" });
    for (const [url, method, body] of [
      [codesPath, "GET"],
      [codesPath, "POST", batch],
      [codesPath + "/" + first.id, "DELETE"],
    ] as const)
      expect((await request(url, b, method, body)).status).toBe(404);
    for (const cookie of ["", b]) {
      for (const prefix of [api, `/api/public/${me.handle}/${track.slug}`]) {
        const response = await request(prefix, cookie);
        expect(response.status).toBe(200);
        if (!cookie) expect(response.headers.getSetCookie()).toEqual([]);
        const story = await response.json();
        expect(story).toMatchObject({
          title: track.title,
          description: track.description,
          author: { login: me.handle },
        });
        for (const field of ["topics", "edges", "sources", "blocks", "lessons"])
          expect(story).not.toHaveProperty(field);
        expect((await request(prefix + "/lessons/" + lesson.id, cookie)).status).toBe(404);
      }
      const page = await request(path, cookie);
      expect(page.status).toBe(200);
      const html = await page.text();
      expect(html).toMatch(/name="robots" content="noindex"/);
      expect(html).toContain("I have a code");
      for (const field of [topic.title, lesson.title, lesson.id, "Which operation?"])
        expect(html).not.toContain(field);
      expect((await request(path + "/lessons/" + lesson.id, cookie)).status).toBe(404);
    }
    expect(await (await request("/api/public/" + me.handle)).json()).toMatchObject({ tracks: [] });
    expect(await (await request("/sitemap.xml")).text()).not.toContain(track.slug);
    expect((await request("/og/t/" + track.slug + ".png")).status).toBe(200);
    expect((await request("/og/t/" + track.slug + "/lessons/" + lesson.id + ".png")).status).toBe(
      404,
    );
    expect((await call(1, "list_tracks", {})).items).toEqual([]);
    expect(await call(0, "get_track_content", ref)).toMatchObject({
      topics: [
        {
          lessons: [
            { id: lesson.id, blocks: [{ type: "quiz", questions: [{ correctIndex: 1 }] }] },
          ],
        },
      ],
    });
    expect(await (await request(path, a)).text()).toContain(topic.title);
    const enroll = (code?: string) =>
      request("/api/tracks/enroll", b, "POST", { login: me.handle, slug: track.slug, code });
    const authorPages = ["audit", "analytics", "codes"].map(
      (section) => "/tracks/" + track.slug + "/" + section,
    );
    for (const page of authorPages) expect((await request(page, b)).status, page).toBe(404);
    expect((await enroll()).status).toBe(404);
    expect((await enroll(first.code)).status).toBe(201);
    for (const page of authorPages) expect((await request(page, b)).status, page).toBe(404);
    for (const [name, args] of [
      ["start_audit_run", ref],
      ["get_track_audit", ref],
      ["list_audit_runs", ref],
      ["record_block_audits", submission],
      ["record_subject_audits", subjectSubmission],
      ["record_lesson_rubrics", lessonSubmission],
      ["finish_audit_run", { runId: run.id }],
    ] as const)
      expect(await call(1, name, args)).toEqual({ error: "Not found" });
    expect((await request("/api/tracks/" + track.id + "/audit", b)).status).toBe(404);
    const shared = await call(1, "get_track_content", ref);
    expect(JSON.stringify(shared)).not.toMatch(
      /"(?:textHash|textAudit|summaryHash|summaryAudit|flowHash|flowAudit|rubricHash|rubric|hash|audit)"/,
    );
    const sharedMarkdown = await call(1, "get_track_content", { ...ref, format: "markdown" });
    expect(sharedMarkdown.topics[0].lessons[0].markdown).not.toMatch(
      /Lesson (?:summary|flow) hash|Subject Hash|Block Hash/,
    );
    const analytics = await call(0, "get_track_analytics", { id: track.id });
    expect(analytics.counts.learners).toBe(1);
    expect(JSON.stringify(analytics)).not.toMatch(/Author audit sentinel|blockAudits|auditRuns/);
    for (const cookie of [a, b]) {
      expect(await (await request(api, cookie)).json()).toMatchObject({
        topics: [{ title: topic.title }],
      });
      const preview = await (await request(api + "/lessons/" + lesson.id, cookie)).json();
      expect(await (await request(peek, cookie)).json()).toEqual({
        id: lesson.id,
        title: preview.title,
        lang: preview.shownLanguage,
        blocks: preview.blocks,
      });
      expect(preview.blocks[0].questions[0]).not.toHaveProperty("correctIndex");
      expect(JSON.stringify(preview)).not.toMatch(/Author audit sentinel|"audit"|"blockHash"/);
      expect((await request(path + "/lessons/" + lesson.id, cookie)).status).toBe(302);
    }
    expect(await call(0, "revoke_invite_code", { ...ref, codeId: first.id })).toMatchObject({
      id: first.id,
    });
    expect((await request(api + "/lessons/" + lesson.id, b)).status).toBe(404);
    expect((await request(peek, b)).status).toBe(404);
    const failed = await enroll(first.code);
    expect(failed.status).toBe(404);
    expect((await (await enroll("unknown")).json()).message).toBe((await failed.json()).message);
    expect((await request(codesPath + "/" + second.id, a, "DELETE")).status).toBe(200);
    expect((await enroll(second.code)).status).toBe(404);
    expect((await call(0, "list_invite_codes", ref)).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: first.id, status: "revoked", redeemer: expect.any(String) }),
      ]),
    );
  });

  test("re-enrolling with a spare Invite Code preserves both the code and Lesson access", async () => {
    const owner = await signIn("enroll-author"),
      reader = await signIn("exercise-stranger");
    const { user, handle } = await (await request("/api/me", owner)).json();
    const author = forUser(database(), user.id);
    const track = await author.createTrack({
      title: "Spare codes",
      slug: "spare-" + crypto.randomUUID(),
    });
    const topic = await author.upsertTopic({ slug: "spare-codes", title: "Reading" });
    await author.attachTopics(track.id, [topic.slug]);
    const lesson = (await author.createLesson({
      topicId: topic.id,
      title: "Reading",
      blocks: [{ id: "text", type: "theory", markdown: "Text." }],
    }))!;
    await auditTrackGreen(author, track.id);
    await author.setTrackVisibility(track.id, "invite", true);
    const [first, active, left] = (await author.issueInviteCodes(track.id, {
      count: 3,
      label: "Readers",
    }))!;
    const enroll = (code: string) =>
      request("/api/tracks/enroll", reader, "POST", { login: handle, slug: track.slug, code });
    const codesPath = "/api/tracks/" + track.id + "/invite-codes";
    const created = await enroll(first!.code);
    expect(created.status).toBe(201);
    const { id } = await created.json();
    for (const spare of [active!, left!]) {
      if (spare === left)
        expect((await request("/api/tracks/" + track.id + "/leave", reader, "POST")).status).toBe(
          200,
        );
      const resumed = await enroll(spare.code);
      expect(resumed.status).toBe(200);
      expect(await resumed.json()).toMatchObject({ id, leftAt: null, revokedAt: null });
      const codes = await request(codesPath, owner);
      expect(codes.status).toBe(200);
      expect(await codes.json()).toContainEqual(
        expect.objectContaining({ id: spare.id, status: "unused", redeemer: null }),
      );
      expect((await request(codesPath + "/" + spare.id, owner, "DELETE")).status).toBe(200);
      expect((await request("/api/lessons/" + lesson.id, reader)).status).toBe(200);
    }
  });

  test.runIf(!!chromePath())(
    "the author can issue a batch and confirm or cancel revocation in the workspace",
    async () => {
      const browser = await chromium.launch({ executablePath: chromePath() });
      try {
        const session = async (login: string) => {
          const cookie = await signIn(login);
          const me = await (await request("/api/me", cookie)).json();
          const data = forUser(database(), me.user.id);
          await data.updateProfile({ onboardedAt: new Date() });
          const page = await browser.newPage();
          page.setDefaultTimeout(5000);
          const [name, value] = cookie.split("=");
          await page.context().addCookies([{ name: name!, value: value!, url: origin() }]);
          return { page, data };
        };
        const owner = await session("invite-ui-author"),
          learner = await session("invite-ui-reader");
        const track = await owner.data.createTrack({
          title: "Invitation workshop",
          slug: "workshop-" + crypto.randomUUID(),
        });
        const topic = await owner.data.upsertTopic({ slug: "invitations", title: "Invitations" });
        await owner.data.attachTopics(track.id, [topic.slug]);
        const quiz = {
          id: "invite",
          type: "quiz",
          questions: [
            {
              prompt: "What grants access?",
              options: [{ text: "Code" }, { text: "Title" }],
              correctIndex: 0,
            },
          ],
        };
        const lesson = (await owner.data.createLesson({
          topicId: topic.id,
          title: "Inviting a reader",
          blocks: [quiz],
        }))!;
        await auditTrackGreen(owner.data, track.id);
        const { page } = owner;
        const workspace = origin() + "/tracks/" + track.slug;
        await page.goto(workspace);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        const nav = page.getByRole("navigation", { name: en.trackPages.label });
        await nav.getByRole("link", { name: en.trackPages.track, exact: true }).waitFor();
        expect(await nav.getByRole("link", { name: en.trackPages.codes }).count()).toBe(0);
        expect(await page.getByRole("link", { name: en.invite.title, exact: true }).count()).toBe(
          0,
        );
        const summary = page.locator(".s-track-summary summary");
        await summary.click();
        await page
          .getByRole("link", { name: en.audit.title, exact: true })
          .getByText(en.audit.inviteReady)
          .waitFor();
        await page.getByRole("button", { name: en.track.actions }).click();
        await page.getByRole("menuitem", { name: en.visibility.title }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByText(en.access.invite, { exact: true }).click();
        await dialog.getByText(en.audit.ready).waitFor();
        await dialog.getByRole("checkbox").check();
        await dialog.getByRole("button", { name: en.common.save }).click();
        await dialog.waitFor({ state: "hidden" });
        await nav.getByRole("link", { name: en.trackPages.codes }).click();
        await page.waitForURL(workspace + "/codes");
        await nav
          .getByRole("link", { name: en.trackPages.codes })
          .and(page.locator('[aria-current="page"]'))
          .waitFor();
        await page.getByLabel(en.invite.label).fill("Workshop participants");
        await page.getByRole("button", { name: en.invite.issue }).click();
        const code = await dialog.locator(".s-copy__value").innerText();
        expect(code).toMatch(/^[a-f0-9]{20}$/);
        await dialog.getByRole("button", { name: en.ui.close }).click();
        await page.reload();
        expect(await page.content()).not.toContain(code);
        await page.getByText("…" + code.slice(-4), { exact: true }).waitFor();
        await learner.page.goto(origin() + "/t/" + track.slug);
        await learner.page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await learner.page.getByLabel(en.invite.field).fill(code);
        await learner.page.getByRole("button", { name: en.public.startTrack }).click();
        await learner.page.waitForURL(origin() + "/lessons/" + lesson.id + "?track=" + track.slug);
        await learner.page.goto(workspace);
        expect(await learner.page.getByRole("heading", { name: en.audit.title }).count()).toBe(0);
        await learner.data.recordQuizAttempt(lesson.id, quiz.id, [0], "ui");
        await owner.data.updateLessonBlock(lesson.id, quiz.id, {
          ...quiz,
          title: "Using your code",
        });
        expect(await learner.page.getByRole("heading", { name: en.invite.title }).count()).toBe(0);
        expect(
          await learner.page.getByRole("navigation", { name: en.trackPages.label }).count(),
        ).toBe(0);
        await page.goto(workspace);
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await summary.click();
        const card = (name: string) => page.getByRole("link", { name, exact: true });
        const count = (name: string, label: string) =>
          card(name).getByText(label, { exact: true }).locator("..").locator("dd").innerText();
        expect(await count(en.audit.title, en.audit.greenBlocks)).toBe("0 / 1");
        expect(await count(en.audit.title, en.audit.uncheckedBlocks)).toBe("1");
        expect(await count(en.analytics.title, en.analytics.totalLearners)).toBe("1");
        expect(await count(en.invite.title, en.invite.issued)).toBe("1");
        expect(await count(en.invite.title, en.invite.redeemedCount)).toBe("1");
        expect(await count(en.invite.title, en.invite.revokedCount)).toBe("0");
        const auditRequests: string[] = [];
        const record = (request: { url(): string }) =>
          auditRequests.push(new URL(request.url()).pathname);
        page.on("request", record);
        await card(en.audit.title).click();
        await page.waitForURL(workspace + "/audit");
        await page.getByText(en.audit.trackFlow, { exact: true }).waitFor();
        await page
          .getByText(en.audit.topicFlow.replace("{title}", topic.title), { exact: true })
          .waitFor();
        await page
          .getByRole("row")
          .filter({ hasText: quiz.id })
          .getByText(en.audit.level.unchecked, { exact: true })
          .waitFor();
        await page.getByText(/1 answer will become outdated/).waitFor();
        page.off("request", record);
        for (const path of [
          `/api/tracks/${track.id}/audit`,
          `/api/tracks/${track.slug}`,
          `/api/tracks/${track.slug}/graph`,
        ]) {
          expect(auditRequests).not.toContain(path);
        }
        await owner.data.setTrackVisibility(track.id, "private", false);
        await page.reload();
        await page.waitForFunction("window.useNuxtApp?.().isHydrating === false");
        await nav.getByRole("link", { name: en.trackPages.codes }).click();
        await page.getByText(en.invite.redeemed, { exact: true }).waitFor();
        await page.getByRole("button", { name: en.invite.revoke }).click();
        await dialog.getByRole("button", { name: en.common.cancel }).click();
        expect(await learner.data.getTrack(track.id)).toBeTruthy();
        await page.getByRole("button", { name: en.invite.revoke }).click();
        await dialog.getByRole("button", { name: en.invite.revoke }).click();
        await page.getByText(en.invite.revoked, { exact: true }).waitFor();
        expect(await learner.data.getTrack(track.id)).toBeUndefined();
        await nav.getByRole("link", { name: en.trackPages.track, exact: true }).click();
        await summary.click();
        expect(await count(en.invite.title, en.invite.revokedCount)).toBe("1");
        expect(await count(en.invite.title, en.invite.redeemedCount)).toBe("0");
      } finally {
        await browser.close();
      }
    },
    30_000,
  );

  test("redeeming a code is limited independently by account and client address", async () => {
    const a = await signIn("invite-author"),
      b = await signIn("invite-reader");
    const attempt = (cookie: string, address: string) =>
      fetch(origin() + "/api/tracks/enroll", {
        method: "POST",
        headers: { cookie, "content-type": "application/json", "x-forwarded-for": address },
        body: JSON.stringify({ login: "absent", slug: "absent", code: "unknown" }),
      });
    const limited = async (cookie: string, address: string) => {
      for (let i = 0; i <= 20; i++) {
        const response = await attempt(cookie, address);
        if (response.status === 429) return;
        expect(response.status).toBe(404);
      }
      throw new Error("Repeated redemptions were allowed");
    };
    await limited(a, "192.0.2.1");
    expect((await attempt(a, "192.0.2.2")).status).toBe(429);
    expect((await attempt(b, "192.0.2.1")).status).toBe(429);
    expect((await attempt(b, "192.0.2.2")).status).toBe(404);
  });
}
