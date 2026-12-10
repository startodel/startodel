import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";

export function analyticsHttpTests(
  database: () => Database,
  request: (path: string, cookie?: string, method?: string, body?: unknown) => Promise<Response>,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
) {
  test("only the original Track Owner can read Author Analytics through Session and MCP", async () => {
    const a = await signIn("analytics-author"),
      b = await signIn("analytics-reader");
    const me = await (await request("/api/me", a)).json();
    const db = database();
    const author = forUser(db, me.user.id);
    const track = await author.createTrack({
      title: "Query costs",
      slug: "cost-" + crypto.randomUUID(),
    });
    const topic = await author.upsertTopic({ slug: "plan-cost", title: "Plan cost" });
    const q = {
      prompt: "What does cost estimate?",
      options: [{ text: "Time" }, { text: "Work" }],
      correctIndex: 1,
    };
    await author.createLesson({
      topicId: topic.id,
      title: "Costs",
      blocks: [
        { id: "q", type: "quiz", questions: [q, { ...q, prompt: "Which unit is relative?" }] },
      ],
    });
    await author.attachTopics(track.id, [topic.slug]);
    await db.$client.query("update tracks set visibility='public' where id=$1", [track.id]);
    const enrollment = await (
      await request("/api/tracks/enroll", b, "POST", { login: me.handle, slug: track.slug })
    ).json();
    const reader = await (await request("/api/me", b)).json();
    const learner = forUser(db, reader.user.id);
    const [lesson] = await learner.listLessonSummaries(topic.id);
    await learner.recordQuizAttempt(
      lesson!.id,
      "q",
      [{ unknown: true }, { choice: 0, confidence: "sure" }],
      "mcp",
      [{ questionIndex: 0, variant: null, response: { choice: 1 } }],
    );
    const path = "/api/tracks/" + track.id + "/analytics";
    for (const suffix of ["", "/" + enrollment.id]) {
      expect((await request(path + suffix)).status).toBe(401);
      expect((await request(path + suffix, b)).status).toBe(404);
      expect((await request(path + suffix, a)).status).toBe(200);
    }
    const token = async (cookie: string) =>
      (
        await (
          await request("/api/mcp-tokens", cookie, "POST", { name: "Author Analytics" })
        ).json()
      ).token;
    const call = async (token: string, args: Record<string, unknown>) =>
      (
        await (
          await rpc(
            "tools/call",
            { name: "get_track_analytics", arguments: args },
            { authorization: "Bearer " + token },
          )
        ).json()
      ).result;
    const ownerToken = await token(a),
      readerToken = await token(b);
    expect((await call(ownerToken, { slug: track.slug })).structuredContent).toMatchObject({
      counts: { learners: 1 },
      quizTotals: { dontKnowRate: 0.5, confidentWrongRate: 1 },
      questions: [
        {
          accuracy: null,
          dontKnowRate: 1,
          confidentWrongRate: null,
          reasks: 1,
          recovered: 1,
          recoveredRate: 1,
        },
        { dontKnowRate: 0, confidentWrongRate: 1 },
      ],
    });
    const detail = (await call(ownerToken, { id: track.id, enrollmentId: enrollment.id }))
      .structuredContent;
    expect(detail.answers).toMatchObject([
      { unknown: true, correct: null, reaskCorrect: true },
      { confidence: "sure" },
    ]);
    for (const answer of detail.answers) expect(answer).not.toHaveProperty("reasoning");
    expect(detail.learner.handle).toBe(reader.handle);
    expect((await call(readerToken, { id: track.id })).structuredContent).toEqual({
      error: "Not found",
    });
    expect(
      (await call(readerToken, { id: enrollment.id, enrollmentId: enrollment.id }))
        .structuredContent,
    ).toEqual({
      error: "Not found",
    });
    const edit = (
      await (
        await rpc(
          "tools/call",
          { name: "update_lesson", arguments: { id: lesson!.id, title: "Foreign edit" } },
          { authorization: "Bearer " + readerToken },
        )
      ).json()
    ).result;
    expect(edit.structuredContent).toEqual({ error: "Not found" });
    expect((await author.getLesson(lesson!.id))?.title).toBe("Costs");
    const left = await learner.leaveTrack(track.id);
    expect(
      (await call(ownerToken, { id: track.id, enrollmentId: enrollment.id })).structuredContent
        .learner.leftAt,
    ).toBe(left!.leftAt!.toISOString());
  });
}
