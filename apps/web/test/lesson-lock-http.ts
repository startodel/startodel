import { forUser, type Database } from "@startodel/db";
import { expect, test } from "vite-plus/test";
import en from "../i18n/locales/en.json";
import ru from "../i18n/locales/ru.json";

type Request = (
  path: string,
  cookie?: string,
  method?: string,
  body?: unknown,
) => Promise<Response>;

export function lessonLockHttpTests(
  env: () => { db: Database; origin: string },
  request: Request,
  signIn: (name: string, language?: string) => Promise<string>,
) {
  test("a blocked Lesson shows the soft lock, opening it is remembered, and a ready Lesson does not", async () => {
    const cookie = await signIn("soft-lock");
    const { user } = await (await request("/api/me", cookie)).json();
    const data = forUser(env().db, user.id);
    const otherCookie = await signIn("soft-lock-other");
    await data.updateProfile({ onboardedAt: new Date() });
    const track = await data.createTrack({ title: "Locks", slug: "locks-" + user.id });
    const clocks = await data.upsertTopic({ slug: "clocks", title: "Clocks" });
    const timers = await data.upsertTopic({ slug: "timers", title: "Timers" });
    const draftTopic = await data.upsertTopic({ slug: "draft-notes", title: "Draft notes" });
    await data.attachTopics(track.id, ["clocks", "timers"]);
    await data.addEdge(clocks.id, timers.id);
    const clockLesson = (await data.createLesson({
      topicId: clocks.id,
      title: "Tick",
      blocks: [{ type: "theory", markdown: "Clock sources stay steady." }],
    }))!;
    const lesson = (await data.createLesson({
      topicId: timers.id,
      title: "Delay",
      terms: [{ id: "deadline", term: "deadline", definition: "The latest time to finish." }],
      blocks: [{ type: "theory", markdown: "Timer delay is not a promise. A deadline can pass." }],
    }))!;
    const next = (await data.createLesson({
      topicId: timers.id,
      title: "Drift",
      blocks: [{ type: "theory", markdown: "Clock drift is measured later." }],
    }))!;
    const draft = (await data.createLesson({
      topicId: draftTopic.id,
      title: "Notes",
      blocks: [{ type: "theory", markdown: "Draft notes stay visible." }],
    }))!;

    async function visible(path: string, session = cookie) {
      const response = await request(path, session);
      expect(response.status, path).toBe(200);
      return (await response.text()).split('<script type="application/json"')[0]!;
    }

    const blockedPath = "/lessons/" + lesson.id + "?track=" + track.slug;
    const blocked = await visible(blockedPath);
    expect(blocked).toContain(en.lesson.lockTitle);
    expect(blocked).toContain("The latest time to finish.");
    expect(blocked).toContain(en.lesson.lockOpen);
    expect(blocked).toContain(en.lesson.lockContinue.replace("{title}", clocks.title));
    expect(blocked).toContain('href="/tracks/' + track.slug + "?topic=" + clocks.id + '"');
    expect(blocked).toContain('href="/lessons/' + clockLesson.id + "?track=" + track.slug + '"');
    expect(blocked).not.toContain("Timer delay is not a promise.");
    expect(await visible("/ru" + blockedPath)).toContain(ru.lesson.lockOpen);

    const ready = await visible("/lessons/" + clockLesson.id + "?track=" + track.slug);
    expect(ready).toContain("Clock sources stay steady.");
    expect(ready).not.toContain(en.lesson.lockOpen);
    const preview = await visible("/lessons/" + draft.id);
    expect(preview).toContain("Draft notes stay visible.");
    expect(preview).not.toContain(en.lesson.lockOpen);

    expect((await request("/api/lessons/" + lesson.id + "/read", cookie, "POST")).status).toBe(200);
    expect(await visible(blockedPath)).toContain(en.lesson.lockOpen);

    expect((await request("/api/topics/" + timers.id + "/open", otherCookie, "POST")).status).toBe(
      404,
    );
    expect((await request("/api/topics/" + timers.id + "/open", cookie, "POST")).status).toBe(200);
    const opened = await visible(blockedPath);
    expect(opened).toContain("Timer delay is not a promise.");
    expect(opened).not.toContain(en.lesson.lockOpen);
    expect(await visible("/lessons/" + next.id + "?track=" + track.slug)).not.toContain(
      en.lesson.lockOpen,
    );

    const external = await data.upsertTopic({ slug: "external", title: "External prerequisite" });
    const externalLesson = (await data.createLesson({
      topicId: external.id,
      title: "Read first",
    }))!;
    await data.addEdge(external.id, clocks.id);
    const externalLock = await visible("/lessons/" + clockLesson.id + "?track=" + track.slug);
    expect(externalLock).toContain(en.lesson.lockContinue.replace("{title}", external.title));
    expect(externalLock).toContain('href="/topics/' + external.id + '"');
    await data.markLessonRead(externalLesson.id);
    expect(await visible("/lessons/" + clockLesson.id + "?track=" + track.slug)).not.toContain(
      en.lesson.lockOpen,
    );
    await data.setTrackVisibility(track.id, "public", true);
    const shared = await visible("/t/" + track.slug + "/lessons/" + lesson.id, "");
    expect(shared).toContain("Timer delay is not a promise.");
    expect(shared).not.toContain(en.lesson.lockOpen);
  });
}
