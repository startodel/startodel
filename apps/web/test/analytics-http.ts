import {
  pastAttempt,
  sourceExercise,
  explanation,
} from "../../../packages/db/test/exercise-lesson.ts";
import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";
import en from "../i18n/locales/en.json";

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
    const quiz = {
      id: "q",
      type: "quiz",
      questions: [q, { ...q, prompt: "Which unit is relative?" }],
    };
    await author.createLesson({
      topicId: topic.id,
      title: "Costs",
      blocks: [quiz],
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
    const exercise = await sourceExercise(db, author, track.id, lesson!.id, "ex");
    const details = {
      feedback: "Explain why <cost> is relative.",
      assessmentMethod: "agent_review" as const,
      evidence: "Two sample plans had equal cost.",
    };
    const result = await pastAttempt(db, learner, lesson!.id, "ex", "Work", track.id, {
      assessment: "partly",
      ...details,
      assessedAt: new Date(),
    });
    await author.updateTrackExercise(exercise.id, {
      body: { ...explanation, introduction: "Compare costs." },
    });
    const lessonPath = "/lessons/" + lesson!.id;
    const page = await (await request("/api" + lessonPath, b)).json();
    expect(page).not.toHaveProperty("exerciseAttempts");
    expect(await (await request("/api" + lessonPath, a)).json()).not.toHaveProperty(
      "exerciseAttempts",
    );
    await learner.updateProfile({ onboardedAt: new Date() });
    const html = await (await request(lessonPath, b)).text();
    expect(html).not.toContain(details.evidence);
    expect(html).not.toContain("Explain why &lt;cost&gt; is relative.");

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
    const overview = await call(ownerToken, { slug: track.slug });
    expect(overview.structuredContent).not.toHaveProperty("lessons");
    expect(overview.structuredContent.topics[0]).not.toHaveProperty("practice");
    expect(overview.structuredContent).toMatchObject({
      counts: { learners: 1 },
      topics: [{ exerciseCompletion: 1 }],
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
    const breakdown = await call(ownerToken, { id: track.id, breakdown: "lesson" });
    const { lessons, ...unchanged } = breakdown.structuredContent;
    expect(lessons).toMatchObject([
      {
        lessonId: lesson!.id,
        eligibleLearners: 1,
        readLearners: 0,
        quiz: {
          firstResponses: 2,
          correct: 0,
          accuracy: 0,
          dontKnow: 1,
          confidentWrong: 1,
          reAskRecovery: 1,
          outdatedResponses: 0,
        },
      },
    ]);
    expect(JSON.stringify(unchanged)).toBe(overview.content[0].text);
    expect(
      (await call(ownerToken, { id: track.id, enrollmentId: enrollment.id, breakdown: "lesson" }))
        .isError,
    ).toBe(true);
    const detail = (await call(ownerToken, { id: track.id, enrollmentId: enrollment.id }))
      .structuredContent;
    expect(detail.exercises).toMatchObject([
      {
        ...details,
        assessment: "partly",
        serverVerified: false,
        assessedAt: result.assessedAt!.toISOString(),
        outdated: true,
        versionStatus: "outdated",
      },
    ]);
    expect((await (await request(path + "/" + enrollment.id, a)).json()).exercises).toEqual(
      detail.exercises,
    );
    await author.updateProfile({ onboardedAt: new Date() });
    const report = await request(`/tracks/${track.slug}/analytics?learner=${enrollment.id}`, a);
    const rendered = (await report.text()).split('<script type="application/json"')[0]!;
    expect(rendered).toContain(details.evidence);
    expect(rendered).toContain(en.analytics.agentReview);
    expect(rendered).toContain(en.analytics.outdated);
    expect(rendered).not.toContain("Verified practice");
    expect(rendered).toContain(`datetime="${detail.exercises[0].assessedAt}"`);
    expect(detail.answers).toMatchObject([
      { unknown: true, correct: null, reaskCorrect: true },
      { confidence: "sure" },
    ]);
    for (const answer of detail.answers) expect(answer).not.toHaveProperty("reasoning");
    expect(detail.learner.handle).toBe(reader.handle);
    for (const args of [{ id: track.id }, { id: track.id, breakdown: "lesson" }]) {
      expect((await call(readerToken, args)).structuredContent).toEqual({ error: "Not found" });
    }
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
    await learner.markLessonRead(lesson!.id);
    const answer = "The optimizer estimates relative work.";
    const submitted = (await learner.checkTrackExercise(exercise.id, { answer }, async () => {
      throw new Error("An explanation does not run code");
    }))!;
    await learner.assessTrackExercise(exercise.id, submitted.id, "got-it", details);
    const sessionEntries = (await (await request(path + "/" + enrollment.id, a)).json()).exercises;
    const mcpEntries = (await call(ownerToken, { id: track.id, enrollmentId: enrollment.id }))
      .structuredContent.exercises;
    expect(sessionEntries).toMatchObject([
      { id: result.id, versionStatus: "outdated" },
      {
        id: submitted.id,
        lesson: "Costs",
        blockId: "ex",
        answer,
        ...details,
        assessment: "got-it",
        serverVerified: false,
        assessedAt: expect.any(String),
        versionStatus: "current",
        outdated: false,
      },
    ]);
    expect(mcpEntries).toEqual(sessionEntries);
    const left = await learner.leaveTrack(track.id);
    expect(
      (await call(ownerToken, { id: track.id, enrollmentId: enrollment.id })).structuredContent
        .learner.leftAt,
    ).toBe(left!.leftAt!.toISOString());
  });
}
