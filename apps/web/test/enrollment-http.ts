import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";

export function enrollmentHttpTests(
  database: () => Database,
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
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
    await db.$client.query("update tracks set public=true, pin_order=1 where id=$1", [track.id]);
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
}
