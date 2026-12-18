import { forUser, type Database } from "@startodel/db";
import { blockHash, TrackExerciseInput } from "@startodel/core";
import { expect, test } from "vite-plus/test";
import { exerciseAuditHasher } from "../../../packages/db/src/track-exercise-audits.ts";
import { explanation } from "../../../packages/db/test/exercise-lesson";

import { chromePath, chromium } from "./browser";
import { startBuiltServer } from "./built-server";

export function exerciseAuditHttpTests(
  database: () => Database,
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
  secret: string,
) {
  test.each(["answer", "order"] as const)(
    "Track Exercise audits bind the original %s key at both Invite Gates and stay author-only",
    async (kind) => {
      const session = async (login: string) => {
        const cookie = await signIn(login);
        const { user, handle } = await (await request("/api/me", cookie)).json();
        const data = forUser(database(), user.id, undefined, undefined, secret);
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
        return { data, cookie, handle, call, token };
      };
      const author = await session("ex-audit-author-" + kind),
        reader = await session("ex-audit-reader-" + kind);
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
        kind,
        title: "Arrange the stops",
        difficulty: "easy",
        introduction: "Follow the path.",
        capstone: false,
        statement: explanation.statement,
        explanation: "Follow the arrows.",
        hints: [],
        ...(kind === "answer"
          ? { mode: "number", value: 16, tolerance: 0 }
          : { items: ["lake", "bridge", "square"].map((id) => ({ id, text: id })) }),
      });
      const subjectContent = async () => call("get_track_content", ref);
      const before = await subjectContent();
      const exercise = (await data.createTrackExercise(track.id, {
        body,
        unlockedBy: [lesson.id],
        ...(kind === "answer" && {
          translation: { language: "ru", exercise: { title: "Задача про остановки" } },
        }),
      }))!;
      const exerciseRef = { exerciseId: exercise.id };
      const entry = await call("get_track_exercise", exerciseRef);
      expect(entry.hash).not.toBe(entry.auditHash);
      expect(entry.auditHash).not.toBe(blockHash(body));
      expect(entry).toMatchObject({
        auditHash: exerciseAuditHasher(secret)(body),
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
      const missingExercise = crypto.randomUUID();
      expect((await save(first, [block, { ...audit, exerciseId: missingExercise }])).error).toBe(
        `audits[1] exerciseId ${missingExercise} was not found on this Track.`,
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

      const otherSecret = "exercise-audit-http-rotated-fixture";
      const rotated = await startBuiltServer({
        DATABASE_URL: process.env.DATABASE_URL_TEST,
        NUXT_APP_SECRET: otherSecret,
      });
      try {
        const rotatedCall = async (name: string, args: Record<string, unknown>) => {
          const response = await fetch(rotated.origin + "/mcp", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              accept: "application/json, text/event-stream",
              authorization: "Bearer " + author.token,
            },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "tools/call",
              params: { name, arguments: args },
            }),
          });
          expect(response.status).toBe(200);
          return (await response.json()).result.structuredContent;
        };
        const rotatedHash = exerciseAuditHasher(otherSecret)(body);
        expect(rotatedHash).not.toBe(entry.auditHash);
        expect(await rotatedCall("get_track_exercise", exerciseRef)).toMatchObject({
          hash: entry.hash,
          auditHash: rotatedHash,
          audit: "unchecked",
        });
        const rotatedReport = await rotatedCall("get_track_audit", ref);
        expect(rotatedReport.inviteReady).toBe(false);
        expect(rotatedReport.exercises[0]).toMatchObject({ hash: rotatedHash, level: "unchecked" });
        expect(rotatedReport.subjects.trackFlow.currentHash).not.toBe(content.flowHash);
        expect(
          (await rotatedCall("set_track_visibility", { ...ref, visibility: "invite" })).error,
        ).toContain("Exercise " + exercise.id + ": unchecked");
      } finally {
        await rotated.close();
      }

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
      const localizedRead = () =>
        reader.call("read_track_exercise", { ...exerciseRef, language: "ru" });
      if (kind === "answer") {
        expect(entry.translations).toMatchObject([{ language: "ru", status: "current" }]);
        expect(await localizedRead()).toMatchObject({ body: { title: "Задача про остановки" } });
      }
      const keyOnly =
        kind === "answer"
          ? { ...body, value: 18 }
          : { ...body, correctOrder: ["square", "bridge", "lake"] };
      const edited = await call("update_track_exercise", {
        ...exerciseRef,
        expectedRevision: entry.revision,
        body: keyOnly,
      });
      expect(edited).not.toHaveProperty("error");
      const updated = await call("get_track_exercise", exerciseRef);
      expect(updated.body).toEqual(entry.body);
      expect(updated.auditHash).not.toBe(entry.auditHash);
      if (kind === "answer") {
        expect(updated.translations).toEqual([{ ...entry.translations[0], status: "stale" }]);
        expect(updated.translations[0].exercise).not.toHaveProperty("value");
        expect(await localizedRead()).toMatchObject({ body: { title: "Arrange the stops" } });
      }
      expect((await report()).inviteReady).toBe(false);
      expect((await subjectContent()).flowHash).not.toBe(content.flowHash);
      // Reset to private so we exercise a new opening, not an already-open Track.
      expect((await request(path, author.cookie, "PATCH", { visibility: "private" })).status).toBe(
        200,
      );
      expect((await httpGate()).status).toBe(409);
      expect(
        (await call("set_track_visibility", { ...ref, visibility: "invite" })).error,
      ).toContain("Exercise " + exercise.id + ": unchecked");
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
          expect(visible).toContain("Arrange the stops");
          expect(visible).toContain(
            prefix
              ? "Предыдущая оценка: Crossings verified."
              : "Previous audit: Crossings verified.",
          );
        }
      } finally {
        await browser?.close();
      }
    },
    30000,
  );
}
