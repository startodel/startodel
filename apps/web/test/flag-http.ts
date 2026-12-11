import { forUser, type Database } from "@startodel/db";
import { tracks } from "@startodel/db/schema";
import { createFlagSource, startFlagTrack } from "../../../packages/db/test/flag-fixtures";
import { expect, test } from "vite-plus/test";
import { fixtureIdentity } from "../../../packages/db/test/fixture-identity";

export function flagHttpTests(
  database: () => Database,
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
) {
  test("feedback on a shared Lesson stays in the selected Track over HTTP", async () => {
    const db = database();
    async function member(login: string) {
      const cookie = await signIn(login);
      const { user } = await (await request("/api/me", cookie)).json();
      return { cookie, id: user.id, data: forUser(db, user.id) };
    }
    const a = await member("flag-source-a");
    const b = await member("flag-source-b");
    const learner = await member("flag-learner");
    const sourceA = await createFlagSource(db, a.id);
    const sourceB = await createFlagSource(db, b.id);
    const copied = await startFlagTrack(learner.data, a.data, sourceA);
    const reused = await startFlagTrack(learner.data, b.data, sourceB);
    expect(reused.lessonId).not.toBe(copied.lessonId);
    const pathA = `/api/lesson-flags/workspace/${copied.track}/${copied.lessonId}`;
    const pathB = `/api/lesson-flags/workspace/${reused.track}/${reused.lessonId}`;
    async function submit(path: string, comment: string) {
      const response = await request(path, learner.cookie, "POST", { kind: "error", comment });
      expect(response.status).toBe(200);
      return response.json();
    }

    const first = await submit(pathA, "Copied Lesson");
    expect(await (await request(pathB, learner.cookie)).json()).toEqual([]);
    const second = await submit(pathB, "Reused Lesson");
    expect(second.id).not.toBe(first.id);
    const editedFirst = { ...first, comment: "Edit in first Track" };
    const editedSecond = { ...second, comment: "Edit in second Track" };
    expect(await submit(pathB, editedSecond.comment)).toEqual(editedSecond);
    expect(await submit(pathA, editedFirst.comment)).toEqual(editedFirst);
    expect(await (await request(pathA, learner.cookie)).json()).toEqual([editedFirst]);
    expect(await (await request(pathB, learner.cookie)).json()).toEqual([editedSecond]);

    const direct = await submit(
      `/api/lesson-flags/public/${sourceB.track.slug}/${sourceB.target.lessonId}`,
      "Original Lesson",
    );
    expect(await (await request("/api/flags", a.cookie)).json()).toMatchObject([
      { ...editedFirst, trackId: sourceA.track.id, lessonId: sourceA.target.lessonId },
    ]);
    expect(await (await request("/api/flags", b.cookie)).json()).toMatchObject([
      { ...direct, trackId: sourceB.track.id, lessonId: sourceB.target.lessonId },
    ]);
    const inbox = await (await request("/api/flags", learner.cookie)).json();
    expect(inbox).toEqual([]);
    expect(direct.id).toBe(second.id);
    expect(await (await request("/api/dashboard", learner.cookie)).json()).toMatchObject({
      openFlagCount: 0,
    });
    expect((await request(pathB, b.cookie)).status).toBe(404);
    expect((await request(pathB, b.cookie, "POST", { kind: "error" })).status).toBe(404);
  });

  test("public Lesson feedback stays private and only routed authors can act over HTTP or MCP", async () => {
    const a = await signIn("flag-author");
    const providerLogin = "flag-reader";
    const b = await signIn(providerLogin);
    const handle = fixtureIdentity("public-learner");
    expect((await request("/api/profile/public", b, "PATCH", { handle })).status).toBe(200);
    const { user } = await (await request("/api/me", a)).json();
    const db = database();
    const own = forUser(db, user.id);
    const [track] = await db
      .insert(tracks)
      .values({
        userId: user.id,
        slug: fixtureIdentity("flags"),
        title: "Transactions",
        language: "en",
        availableLanguages: ["en"],
        visibility: "public",
      })
      .returning();
    const topic = await own.upsertTopic({ slug: "flags", title: "Isolation" });
    await own.attachTopics(track!.id, [topic.slug]);
    const lesson = (await own.createLesson({
      topicId: topic.id,
      title: "Snapshots",
      blocks: [{ id: "snap", type: "theory", markdown: "A consistent snapshot." }],
    }))!;
    const path = "/api/lesson-flags/public/" + track!.slug + "/" + lesson.id;
    const comment = "What happens on the next read?";
    expect((await request(path)).status).toBe(401);
    expect(
      (await request(path, b, "POST", { kind: "unclear", comment: "x".repeat(501) })).status,
    ).toBe(400);
    const submitted = await request(path, b, "POST", { kind: "unclear", blockId: "snap", comment });
    expect(submitted.status).toBe(200);
    const { id } = await submitted.json();
    expect(await (await request(path, b)).json()).toEqual([
      { id, blockId: "snap", kind: "unclear", comment },
    ]);
    expect(await (await request(path, a)).json()).toEqual([]);
    const publicPath = "/api/public/catalog/tracks/" + track!.slug + "/lessons/" + lesson.id;
    const preview = await (await request(publicPath)).json();
    expect(preview.id).toBe(lesson.id);
    expect(JSON.stringify(preview)).not.toContain(providerLogin);
    expect(JSON.stringify(preview)).not.toContain(handle);
    expect(JSON.stringify(preview)).not.toContain(comment);
    expect(await (await request(publicPath, b)).json()).toEqual(preview);
    expect(await (await request("/api/flags", b)).json()).toEqual([]);
    const inbox = await request("/api/flags", a);
    expect(inbox.headers.get("cache-control")).toBe("private, no-store");
    const flags = await inbox.json();
    expect(flags).toMatchObject([{ id, login: handle }]);
    expect(JSON.stringify(flags)).not.toContain(providerLogin);
    for (const path of ["/flags", "/ru/flags"]) {
      const page = await request(path, a);
      expect(page.status, path).toBe(200);
      expect(page.headers.get("cache-control"), path).toBe("private, no-store");
      const html = await page.text();
      expect(html).toContain("@" + handle);
      expect(html).not.toContain(providerLogin);
    }
    for (const cookie of ["", a]) {
      const redirect = await request("/en/flags", cookie);
      expect(redirect.status).toBe(301);
      expect(redirect.headers.get("location")).toBe("/flags");
      expect(redirect.headers.get("cache-control")).toBe("private, no-store");
    }
    expect((await request("/api/flags/" + id, b, "PATCH", { status: "resolved" })).status).toBe(
      404,
    );
    expect((await request("/api/flags/" + id, a, "DELETE")).status).toBe(404);
    const token = async (cookie: string) =>
      (await (await request("/api/mcp-tokens", cookie, "POST", { name: "Feedback" })).json()).token;
    const call = async (token: string, name: string, args: Record<string, unknown>) =>
      (
        await (
          await rpc("tools/call", { name, arguments: args }, { authorization: "Bearer " + token })
        ).json()
      ).result;
    const author = await token(a),
      reader = await token(b);
    const catalog = await (
      await rpc("tools/list", {}, { authorization: "Bearer " + author })
    ).json();
    expect(catalog.result.tools).toContainEqual(
      expect.objectContaining({ name: "list_flags", annotations: { readOnlyHint: true } }),
    );
    expect((await call(reader, "list_flags", {})).structuredContent.items).toEqual([]);
    expect((await call(reader, "list_flags", { track: track!.id })).isError).toBe(true);
    expect((await call(reader, "resolve_flag", { id })).isError).toBe(true);
    const trackAudit = () => call(author, "get_track_audit", { trackId: track!.id });
    expect((await trackAudit()).structuredContent.lessons).toMatchObject([
      { id: lesson.id, learnerFlags: { unclear: 1, tooHard: 0 } },
    ]);
    expect((await call(reader, "get_track_audit", { trackId: track!.id })).isError).toBe(true);
    const listed = await call(author, "list_flags", { track: track!.slug });
    expect(JSON.stringify(listed)).not.toContain(providerLogin);
    expect(listed.structuredContent.items).toEqual([
      expect.objectContaining({
        id,
        lessonId: lesson.id,
        blockId: "snap",
        excerpt: "A consistent snapshot.",
        login: handle,
        status: "open",
      }),
    ]);
    expect((await call(author, "resolve_flag", { id })).structuredContent).toEqual({
      id,
      status: "resolved",
    });
    expect((await trackAudit()).structuredContent.lessons[0].learnerFlags).toEqual({
      unclear: 0,
      tooHard: 0,
    });
    expect((await call(author, "list_flags", {})).structuredContent.items).toEqual([]);
    expect(
      (await call(author, "list_flags", { status: "resolved" })).structuredContent.items,
    ).toHaveLength(1);
    expect((await request("/api/flags/" + id, a, "PATCH", { status: "open" })).status).toBe(200);
    expect((await request("/api/flags/" + id, b, "DELETE")).status).toBe(200);
    for (let i = 1; i < 20; i++)
      expect((await request(path, b, "POST", { kind: "error" })).status).toBe(200);
    const limited = await request(path, b, "POST", { kind: "too-hard" });
    expect(limited.status).toBe(429);
    expect(await limited.text()).toContain("20 flags per hour");
  });
}
