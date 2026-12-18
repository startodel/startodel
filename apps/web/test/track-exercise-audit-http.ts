import { forUser, type Database } from "@startodel/db";
import { blockHash, TrackExerciseInput } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { explanation } from "../../../packages/db/test/exercise-lesson";

import { chromePath, chromium } from "./browser";

export function exerciseAuditHttpTests(
  database: () => Database,
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
) {
  test("Track Exercise audits bind the original body at both Invite Gates and stay author-only", async () => {
    const session = async (login: string) => {
      const cookie = await signIn(login);
      const { user, handle } = await (await request("/api/me", cookie)).json();
      const data = forUser(database(), user.id);
      await data.updateProfile({ onboardedAt: new Date() });
      const { token } = await (
        await request("/api/mcp-tokens", cookie, "POST", { name: "Audit exercise" })
      ).json();
      const call = async (name: string, args: Record<string, unknown>) => {
        const res = await rpc(
          "tools/call",
          { name, arguments: args },
          { authorization: "Bearer " + token },
        );
        return (await res.json()).result.structuredContent;
      };
      return { data, cookie, handle, call };
    };
    const author = await session("ex-audit-author"),
      reader = await session("ex-audit-reader");
    const { call, data } = author;
    const track = await data.createTrack({
      title: "Ancient cities",
      slug: "ex-audit-" + crypto.randomUUID(),
      language: "en",
      availableLanguages: ["en", "ru"],
    });
    const topic = await data.upsertTopic({ slug: "cities", title: "Cities" });
    await data.attachTopics(track.id, [topic.slug]);
    const lesson = (await data.createLesson({
      topicId: topic.id,
      title: "Port towns",
      blocks: [{ type: "theory", id: "ports", markdown: "Goods travelled by sea." }],
    }))!;
    const ref = { trackId: track.id };
    const body = TrackExerciseInput.shape.body.parse({
      type: "exercise",
      kind: "order",
      title: "Arrange the stops",
      difficulty: "easy",
      introduction: "Follow the path.",
      capstone: false,
      statement: explanation.statement,
      explanation: "Follow the arrows.",
      hints: [],
      items: ["lake", "bridge", "square"].map((id) => ({ id, text: id })),
    });
    const subjectContent = async () => call("get_track_content", ref);
    const before = await subjectContent();
    const exercise = (await data.createTrackExercise(track.id, { body, unlockedBy: [lesson.id] }))!;
    const exerciseRef = { exerciseId: exercise.id };
    const entry = await call("get_track_exercise", exerciseRef);
    expect(entry.hash).not.toBe(entry.auditHash);
    expect(entry).toMatchObject({
      auditHash: blockHash(body),
      audit: "unchecked",
    });
    expect((await call("list_track_exercises", ref)).items).toMatchObject([
      { id: exercise.id, auditHash: entry.auditHash, hash: entry.hash, audit: "unchecked" },
    ]);
    const report = () => call("get_track_audit", ref);
    const initial = await report();
    const content = await subjectContent();
    expect(content).not.toHaveProperty("exercises");
    expect(content.flowHash).not.toBe(before.flowHash);
    expect(initial.subjects.trackFlow.currentHash).toBe(content.flowHash);
    const run = async () => (await call("start_audit_run", ref)).id;
    const save = (runId: string, audits: unknown[]) =>
      call("record_block_audits", { runId, audits });
    const first = await run(),
      block = {
        lessonId: lesson.id,
        blockId: "ports",
        hash: initial.lessons[0].blocks[0].hash,
        level: "green",
      };
    const audit = { ...exerciseRef, hash: entry.auditHash, level: "green" };
    // The failed target comes second. Neither half may commit, including when the Exercise insert conflicts.
    expect((await save(first, [block, { ...audit, hash: entry.hash }])).error).toContain(
      exercise.id,
    );
    expect((await save(first, [block, { ...audit, exerciseId: crypto.randomUUID() }])).error).toBe(
      "Not found",
    );
    expect((await save(first, [block, audit, audit])).error).toMatch(/only once/);
    expect((await report()).lessons[0].blocks[0].level).toBe("unchecked");
    const pending = { visibility: "invite", acceptTerms: true };
    const path = "/api/tracks/" + track.id + "/visibility";
    const httpGate = () => request(path, author.cookie, "PATCH", pending);
    for (const level of ["unchecked", "yellow", "red"] as const) {
      if (level !== "unchecked") {
        const feedback = {
          ...audit,
          level,
          category: "clarity",
          comment: "Explain the crossings.",
        };
        expect(
          await save(
            level === "yellow" ? first : await run(),
            level === "yellow" ? [block, feedback] : [feedback],
          ),
        ).toEqual({ recorded: level === "yellow" ? 2 : 1 });
      }
      const mcp = await call("set_track_visibility", { ...ref, visibility: "invite" });
      expect(mcp.error).toContain("Exercise " + exercise.id + ": " + level);
      const http = await httpGate();
      expect(http.status).toBe(409);
      const expected = { code: "exercise_audit_" + level, params: { exercise: exercise.id } };
      expect((await http.json()).data.issues).toEqual(
        level === "unchecked"
          ? [{ code: "audit_unchecked", params: { lesson: lesson.id, block: "ports" } }, expected]
          : [expected],
      );
      expect((await report()).inviteReady).toBe(false);
    }
    const last = await run();
    expect(
      await call("record_subject_audits", {
        runId: last,
        audits: [
          {
            ...ref,
            kind: "track_flow",
            hash: content.flowHash,
            level: "yellow",
            category: "gaps",
            comment: "Add a stop.",
          },
        ],
      }),
    ).toEqual({ recorded: 1 });
    expect(await save(last, [{ ...audit, comment: "Crossings verified." }])).toEqual({
      recorded: 1,
    });
    expect((await save(last, [audit])).error).toMatch(/only once/);
    await call("finish_audit_run", { runId: last });
    expect((await save(last, [audit])).error).toMatch(/finished/);
    expect((await report()).inviteReady).toBe(true);
    expect((await httpGate()).status).toBe(200);
    const [code] = (await data.issueInviteCodes(track.id, { count: 1, label: "Audit reader" }))!;
    expect(
      (
        await request("/api/tracks/enroll", reader.cookie, "POST", {
          login: author.handle,
          slug: track.slug,
          code: code!.code,
        })
      ).status,
    ).toBe(201);
    await reader.data.markLessonRead(lesson.id);
    for (const [name, args] of [
      ["list_track_exercises", ref],
      ["get_track_exercise", exerciseRef],
      ["get_track_audit", ref],
    ] as const) {
      expect(await reader.call(name, args)).toEqual({ error: "Not found" });
    }
    for (const [name, args] of [
      ["get_track_content", ref],
      ["get_guide", { mode: "author", track: track.id }],
      ["read_track_exercise", exerciseRef],
    ] as const) {
      const projected = await reader.call(name, args);
      expect(projected).not.toHaveProperty("error");
      expect(JSON.stringify(projected)).not.toContain(entry.auditHash);
      expect(JSON.stringify(projected)).not.toMatch(/"auditHash"|"audit":|"blockIssues":/);
    }
    const edited = { ...body, title: "Revised stops" };
    await data.updateTrackExercise(exercise.id, { body: edited }, exercise.revision);
    const page = "/tracks/" + track.slug + "/audit";
    const executablePath = chromePath();
    const browser = executablePath ? await chromium.launch({ executablePath }) : null;
    try {
      const rendered = await browser?.newPage({ javaScriptEnabled: false });
      for (const [prefix, heading, summary] of [
        ["", "Track Exercises", "0 of 1 Exercises green"],
        ["/ru", "Задачи", "Зелёных задач: 0 из 1"],
      ]) {
        const response = await request(prefix + page, author.cookie);
        expect(response.status).toBe(200);
        const html = await response.text();
        if (rendered) await rendered.setContent(html);
        const visible = rendered ? await rendered.locator("body").innerText() : html;
        expect(visible).toContain(heading);
        expect(visible).toContain(summary);
        expect(visible).toContain("Revised stops");
        expect(visible).toContain(
          prefix ? "Предыдущая оценка: Crossings verified." : "Previous audit: Crossings verified.",
        );
      }
    } finally {
      await browser?.close();
    }
  }, 30000);
}
