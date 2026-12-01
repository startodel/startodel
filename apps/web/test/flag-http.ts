import { forUser, type Database } from "@startodel/db";
import { tracks } from "@startodel/db/schema";
import { expect, test } from "vite-plus/test";

export function flagHttpTests(
  database: () => Database,
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
) {
  test("public Lesson feedback stays private and only routed authors can act over HTTP or MCP", async () => {
    const a = await signIn("flag-author");
    const b = await signIn("flag-reader");
    const { user } = await (await request("/api/me", a)).json();
    const db = database();
    const own = forUser(db, user.id);
    const [track] = await db
      .insert(tracks)
      .values({
        userId: user.id,
        slug: "flags-" + crypto.randomUUID(),
        title: "Transactions",
        language: "en",
        availableLanguages: ["en"],
        public: true,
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
    expect(JSON.stringify(preview)).not.toContain("flag-reader");
    expect(JSON.stringify(preview)).not.toContain(comment);
    expect(await (await request(publicPath, b)).json()).toEqual(preview);
    expect(await (await request("/api/flags", b)).json()).toEqual([]);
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
    expect(
      (await call(author, "list_flags", { track: track!.slug })).structuredContent.items,
    ).toEqual([
      expect.objectContaining({
        id,
        lessonId: lesson.id,
        blockId: "snap",
        excerpt: "A consistent snapshot.",
        login: "flag-reader",
        status: "open",
      }),
    ]);
    expect((await call(author, "resolve_flag", { id })).structuredContent).toEqual({
      id,
      status: "resolved",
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
