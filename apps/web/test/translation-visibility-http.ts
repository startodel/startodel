import { explanation } from "../../../packages/db/test/exercise-lesson";
import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";

type Request = (
  path: string,
  cookie?: string,
  method?: string,
  body?: unknown,
) => Promise<Response>;

export function translationVisibilityHttpTests(
  database: () => Database,
  request: Request,
  signIn: (login: string) => Promise<string>,
  rpc: (method: string, params: unknown, headers: Record<string, string>) => Promise<Response>,
  origin: () => string,
) {
  test("published translations follow the granting Enrollment and current Track across MCP and workspace reads", async () => {
    const db = database();
    async function viewer(login: string) {
      const cookie = await signIn(login);
      const { user, handle } = await (await request("/api/me", cookie)).json();
      const { token } = await (
        await request("/api/mcp-tokens", cookie, "POST", { name: "Language fixture" })
      ).json();
      return {
        data: forUser(db, user.id),
        id: user.id as string,
        cookie,
        handle: handle as string,
        async call(name: string, args: Record<string, unknown>) {
          const body = await (
            await rpc("tools/call", { name, arguments: args }, { authorization: "Bearer " + token })
          ).json();
          const result = body.result.structuredContent;
          expect(result, name).toBeDefined();
          return result;
        },
      };
    }
    const owner = await viewer("translation-owner"),
      learner = await viewer("translation-reader");
    const track = await owner.data.createTrack({
      title: "Трек",
      language: "ru",
      slug: "publication-" + crypto.randomUUID(),
    });
    const topic = await owner.data.upsertTopic({
      title: "Карты",
      slug: "publication-maps",
      language: "ru",
    });
    const end = await owner.data.upsertTopic({
      title: "Маршруты",
      slug: "publication-routes",
      language: "ru",
    });
    await owner.data.attachTopics(track.id, [topic.slug, end.slug]);
    await owner.data.addEdge(topic.id, end.id);
    const blocks = (prefix: string) => [
      { type: "theory" as const, id: "read", markdown: prefix + " passage" },
      {
        type: "quiz" as const,
        id: "quiz",
        questions: [
          {
            prompt: prefix + " question?",
            options: [
              { text: prefix + " first" },
              { text: prefix + " second", feedback: prefix + " feedback" },
            ],
            correctIndex: 0,
            explanation: prefix + " explanation",
          },
        ],
      },
    ];
    const terms = (prefix: string) => [
      { id: "axis", term: prefix + " axis", definition: prefix + " definition" },
    ];
    const lesson = (await owner.data.createLesson({
      title: "Урок",
      topicId: topic.id,
      blocks: blocks("Исходный"),
      terms: terms("Исходный"),
    }))!;
    const marker = "EditionEN";
    await owner.data.updateTrack(track.id, {
      translation: {
        language: "en",
        title: marker + " track",
        audience: marker + " audience",
        description: marker + " description",
      },
    });
    await owner.data.updateTopic(topic.id, {
      language: "en",
      title: marker + " topic",
      summary: marker + " summary",
      objectives: [marker + " objective"],
    });
    await owner.data.updateTopic(end.id, { language: "en", title: marker + " endpoint" });
    await owner.data.updateLesson(
      lesson.id,
      {
        title: marker + " lesson",
        summary: marker + " abstract",
        terms: terms(marker),
        blocks: blocks(marker),
      },
      "en",
    );

    const exercise = (await owner.data.createTrackExercise(track.id, {
      body: { ...explanation, title: "Задача" },
      unlockedBy: [lesson.id],
      relatedLessons: [lesson.id],
      translation: { language: "en", exercise: { title: marker + " exercise" } },
    }))!;

    const other = await owner.data.createTrack({
      title: "Другой",
      language: "ru",
      availableLanguages: ["ru", "en"],
      slug: "other-" + crypto.randomUUID(),
    });
    await owner.data.attachTopics(other.id, [topic.slug]);
    for (const t of [track, other])
      await db.$client.query("update tracks set visibility='public' where id=$1", [t.id]);
    await learner.data.enrollTrack(owner.handle, track.slug);
    await learner.data.markLessonRead(lesson.id);
    await learner.data.recordReviewResult(topic.id, "weak");
    await owner.data.recordReviewResult(topic.id, "weak");
    const anchor = (await learner.data.getTopicBySlug(topic.slug))!;
    const state = async () => ({
      progress: (
        await db.$client.query("select * from lesson_progress where user_id=$1 and lesson_id=$2", [
          learner.id,
          lesson.id,
        ])
      ).rows,
      enrollment: (
        await db.$client.query("select * from enrollments where user_id=$1 and track_id=$2", [
          learner.id,
          track.id,
        ])
      ).rows,
      mastery: await learner.data.getMastery(topic.id),
    });
    const before = await state();
    expect(before.progress).toHaveLength(1);
    expect(before.enrollment).toHaveLength(1);

    // Every read must return real content (or the documented catalog-language error).
    // Check the entire envelope, including edges, suggested Topics and nested Quiz fields.
    async function catalog(
      who: typeof owner,
      language: string | undefined,
      translated: boolean,
      unavailable = false,
    ) {
      const lang = language ? { language } : {};
      const read = async (name: string, args: Record<string, unknown>, expected: string) => {
        const value = await who.call(name, { ...args, ...lang });
        expect(value, name).not.toHaveProperty("error");
        const serialized = JSON.stringify(value);
        expect(serialized, name).toContain(expected);
        if (!translated) expect(serialized, name).not.toContain(marker);
        return value;
      };
      for (const ref of [{ id: track.id }, { slug: track.slug }])
        await read("get_track", ref, translated ? marker + " audience" : "Трек");
      for (const ref of [{ trackId: track.id }, { track: track.slug }]) {
        const graph = await read(
          "get_track_graph",
          ref,
          translated ? marker + " objective" : topic.title,
        );
        expect(graph.edges[0]).toMatchObject({
          fromTitle: translated ? marker + " topic" : topic.title,
          toTitle: translated ? marker + " endpoint" : end.title,
        });
      }
      await read("get_topic", { id: topic.id }, translated ? marker + " abstract" : topic.title);
      for (const includeBlocks of [false, true]) {
        await read(
          "list_lessons",
          { topic: topic.id, includeBlocks },
          translated ? marker + (includeBlocks ? " feedback" : " lesson") : lesson.title,
        );
      }
      const full = await read(
        "get_lesson",
        { id: lesson.id },
        translated ? marker + " explanation" : "Исходный explanation",
      );
      expect(full.translation).toBe(
        translated ? "up_to_date" : unavailable ? "missing" : "original",
      );
      expect(full.terms[0].definition).toBe((translated ? marker : "Исходный") + " definition");
      for (const name of ["get_track_content", "search_track_content"]) {
        const ref = {
          track: track.slug,
          ...lang,
          ...(name === "search_track_content" && {
            query: translated || unavailable ? marker : "Исходный",
          }),
        };
        if (unavailable) {
          expect(await who.call(name, ref)).toEqual({
            error: "Language is not an Available Language of this Track",
          });
        } else {
          await read(name, ref, (translated ? marker : "Исходный") + " passage");
        }
      }
    }
    const explicit = (pub: boolean) => catalog(learner, "en", pub, !pub);
    await catalog(owner, "en", true);
    const status = (who: typeof owner) =>
      who.call("get_translation_status", { trackId: track.id, language: "en" });
    expect((await status(owner)).lessons[0].languages).toMatchObject([
      { language: "en", status: "up_to_date" },
    ]);
    expect(await status(learner)).toEqual({
      error: "Language is not an Available Language of this Track",
    });
    for (const language of [undefined, "ru"]) {
      await catalog(owner, language, false);
      await catalog(learner, language, false);
    }
    // A personal Topic slug resolves within its owner's catalog; enrollees use the member ID.
    expect((await owner.call("get_topic", { slug: topic.slug, language: "en" })).topic.title).toBe(
      marker + " topic",
    );
    expect(
      JSON.stringify(await learner.call("get_topic", { slug: topic.slug, language: "en" })),
    ).not.toContain(marker);

    async function workspace(pub: boolean) {
      for (const [path, expected] of [
        [`/api/tracks/${track.id}/graph`, marker + " topic"],
        [`/api/topics/${topic.id}`, marker + " objective"],
        [`/api/lessons/${lesson.id}`, marker + " question"],
        [`/api/reviews/${anchor.id}/practice`, marker + " question"],
      ] as const) {
        const response = await fetch(origin() + path, {
          headers: {
            cookie: learner.cookie,
            "x-startodel-track": track.id,
            "x-startodel-locale": "en",
          },
        });
        expect(response.status, path).toBe(200);
        const body = await response.text();
        if (pub) expect(body, path).toContain(expected);
        else expect(body, path).not.toContain(marker);
      }
      const path = "/api/reviews/" + anchor.id + "/practice";
      const headers = {
        cookie: learner.cookie,
        origin: origin(),
        "content-type": "application/json",
        "x-startodel-track": track.id,
        "x-startodel-locale": "en",
      };
      const practice = await (await fetch(origin() + path, { headers })).json();
      const answerInput = {
        revision: practice.revision,
        lessonId: lesson.id,
        blockId: "quiz",
        questionIndex: 0,
        response: { choice: 1, confidence: "sure" },
      };
      const check = (input: typeof answerInput) =>
        fetch(origin() + path + "/check", {
          method: "POST",
          headers,
          body: JSON.stringify(input),
        });
      const checked = await check(answerInput);
      expect(checked.status).toBe(200);
      const prefix = pub ? marker : "Исходный";
      expect(await checked.json()).toMatchObject({
        correct: false,
        explanation: prefix + " explanation",
        optionFeedback: prefix + " feedback",
      });
      expect((await check({ ...answerInput, blockId: "absent" })).status).toBe(404);
      expect((await check({ ...answerInput, questionIndex: 10 })).status).toBe(400);
      expect((await check({ ...answerInput, revision: "0".repeat(64) })).status).toBe(409);
      // The practice query also serves check/submit; test explicit language independently
      // of the UI language resolver, which already picks the Track's primary language.
      const content = await learner.data.getPractice(anchor.id, "en", track.id);
      expect(content?.questions[0]?.prompt).toBe((pub ? marker : "Исходный") + " question?");
      const question = content!.questions[0]!;
      const answer = await learner.data.checkPracticeAnswer(
        anchor.id,
        {
          revision: content!.revision,
          lessonId: lesson.id,
          blockId: question.blockId,
          questionIndex: question.index,
          response: { choice: 0, confidence: "sure" },
        },
        "en",
        track.id,
      );
      expect(JSON.stringify(answer)).toContain((pub ? marker : "Исходный") + " explanation");
    }
    await explicit(false);
    await workspace(false);
    expect((await owner.data.getPractice(topic.id, "en", track.id))!.questions[0]?.prompt).toBe(
      marker + " question?",
    );
    await owner.data.updateTrack(track.id, { availableLanguages: ["ru", "en"] });
    await explicit(true);
    await workspace(true);
    await owner.data.updateTrack(track.id, { availableLanguages: ["ru"] });
    await explicit(false);
    await workspace(false);
    expect(await state()).toEqual(before);

    // Enrollment in the other Track grants an unscoped Topic/Lesson read, not
    // publication within the first Track. Leaving it revokes that grant immediately.
    await learner.data.enrollTrack(owner.handle, other.slug);
    expect((await learner.call("get_lesson", { id: lesson.id, language: "en" })).title).toBe(
      marker + " lesson",
    );
    const graph = async (trackId: string) =>
      learner.call("get_track_graph", { trackId, language: "en" });
    expect(JSON.stringify(await graph(track.id))).not.toContain(marker);
    expect((await graph(other.id)).topics[0].title).toBe(marker + " topic");
    await workspace(false);
    const lessonPage = await fetch(origin() + "/api/lessons/" + lesson.id, {
      headers: {
        cookie: learner.cookie,
        "x-startodel-track": other.id,
        "x-startodel-locale": "en",
      },
    });
    expect(lessonPage.status).toBe(200);
    const page = await lessonPage.json();
    expect(page.lesson.title).toBe(marker + " lesson");
    const sidebar = (id: string) => page.graphs.find((g: { trackId: string }) => g.trackId === id);
    expect(sidebar(other.id).topics[0].title).toBe(marker + " topic");
    expect(JSON.stringify(sidebar(track.id))).not.toContain(marker);
    await learner.data.leaveTrack(other.id);
    await explicit(false);
    expect(await state()).toEqual(before);

    // Both the Track and the reader are part of the preference. In particular,
    // never use the author's choice as the default for a new learner.
    const choose = async (language: string) =>
      (
        await request("/api/tracks/" + track.id + "/reading-language", learner.cookie, "PATCH", {
          language,
        })
      ).status;
    expect(await choose("en")).toBe(400);
    await owner.data.updateTrack(track.id, { availableLanguages: ["ru", "en"] });
    await owner.data.setReadingLanguage(track.id, "en");
    expect((await learner.data.getTrack(track.id))!.readingLanguage).toBeNull();
    async function read(locale: string, english: boolean) {
      for (const [path, text] of [
        ["/api/tracks/" + track.id + "/graph", english ? marker + " exercise" : "Задача"],
        ["/api/lessons/" + lesson.id, english ? marker + " lesson" : "Урок"],
        ["/api/exercises/" + exercise.id, english ? marker + " exercise" : "Задача"],
      ] as const) {
        const response = await fetch(origin() + path, {
          headers: {
            cookie: learner.cookie,
            "x-startodel-track": track.id,
            "x-startodel-locale": locale,
          },
        });
        expect(response.status, path).toBe(200);
        // The separate public share destination follows the UI locale. Only
        // the workspace and the exercise back link use the reader's choice.
        const value = await response.json();
        if (path.startsWith("/api/tracks/")) {
          expect(value.readingLanguage).toBe(english ? "en" : "ru");
          expect(value.track.title).toBe(english ? marker + " track" : "Трек");
          expect(value.exercises[0].title).toBe(text);
          expect(value.programme[0].title).toBe(english ? marker + " lesson" : "Урок");
        } else if (path.startsWith("/api/lessons/")) {
          expect(value.lesson.title).toBe(text);
        } else {
          expect(value.body.title).toBe(text);
          expect(value.track.title).toBe(english ? marker + " track" : "Трек");
          expect(value.relatedLessons[0].title).toBe(english ? marker + " lesson" : "Урок");
        }
      }
    }
    await read("ru", false);
    await read("en", true);
    expect(await choose("ru")).toBe(200);
    await read("en", false);
    expect((await owner.data.getTrack(track.id))!.readingLanguage).toBe("en");
    expect(await choose("en")).toBe(200);
    await read("ru", true);
    await owner.data.updateTrack(track.id, { availableLanguages: ["ru"] });
    await read("en", false);
    expect((await learner.data.getTrack(track.id))!.readingLanguage).toBeNull();
    await learner.data.leaveTrack(track.id);
    expect(await choose("ru")).toBe(404);
  }, 30000);
}
