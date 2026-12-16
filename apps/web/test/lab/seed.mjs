import assert from "node:assert/strict";
import { createDatabase, forUser, signInWithGitHub } from "@startodel/db";
import { tracks } from "./tracks.mjs";

export const accounts = {
  owner: { id: -101, login: "lab-atlas", name: "Contour Studio", avatar_url: null },
  learner: { id: -102, login: "lab-reader", name: "Map Reader", avatar_url: null },
};

function labDatabaseUrl() {
  const value = process.env.DATABASE_URL;
  const url = value && URL.canParse(value) && new URL(value);
  assert(
    url &&
      ["postgres:", "postgresql:"].includes(url.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      /^\/(?:startodel|[a-z0-9_]+_lab)$/.test(url.pathname) &&
      !url.search,
    "Set DATABASE_URL to a local scratch database named startodel or ending in _lab (without URL parameters).",
  );
  const test = process.env.DATABASE_URL_TEST;
  assert(
    !test || (URL.canParse(test) && decodeURIComponent(new URL(test).pathname) !== url.pathname),
    "Use distinct lab and test database names.",
  );
  return value;
}

export async function publishTrack(db, owner, { topics, ...input }) {
  const existing = await owner.getTrackBySlug(input.slug);
  if (existing) {
    if (!existing.audience) await owner.updateTrack(existing.id, { audience: input.audience });
    for (const { slug, objectives, summary } of topics.filter((topic) => topic.objectives)) {
      const row = await owner.getTopicBySlug(slug);
      if (row && !row.objectives.length)
        await owner.updateTopic(row.id, { objectives, summary: row.summary ?? summary });
    }
    return;
  }
  const track = await owner.createTrack(input);
  const slugs = topics.map((topic) => topic.slug);
  const tasks = [];
  for (const { slug, title, summary, objectives, lesson, blocks, task } of topics) {
    const topic = await owner.upsertTopic({
      slug,
      title,
      summary,
      objectives,
      language: input.language,
    });
    const saved = await owner.createLesson({ topicId: topic.id, title: lesson, blocks });
    if (task)
      tasks.push({
        unlockedBy: [saved.id],
        body: {
          type: "exercise",
          kind: "explain",
          difficulty: "easy",
          capstone: false,
          introduction: lesson,
          statement: {
            goal: task.prompt,
            requirements: [],
            constraints: [],
            examples: [],
            estimatedMinutes: 5,
          },
          files: [],
          checks: [],
          hints: [],
          rubric: [task.solution],
          explanation: task.solution,
        },
      });
  }
  await owner.attachTopics(track.id, slugs);
  for (const input of tasks) await owner.createTrackExercise(track.id, input);
  await owner.addEdges(slugs.slice(1).map((to, i) => ({ from: slugs[i], to })));
  await owner.setTrackVisibility(track.id, "public", true);
}

export async function seedLab() {
  const db = createDatabase(labDatabaseUrl());
  try {
    return await db.transaction(async (tx) => {
      // A retry or a second terminal must observe either the complete lab or no lab.
      await tx.execute("select pg_advisory_xact_lock(hashtext('startodel:lab-seed'))");
      async function account({ id, login, name }) {
        const binding = await tx.query.providerIdentities.findFirst({
          columns: { userId: true },
          where: (identity, { and, eq }) =>
            and(eq(identity.provider, "github"), eq(identity.subject, String(id))),
        });
        const userId =
          binding?.userId ??
          (
            await signInWithGitHub(tx, {
              githubId: BigInt(id),
              login,
              name,
              avatarUrl: null,
            })
          ).id;
        const data = forUser(tx, userId);
        if (!(await data.getProfile()).onboardedAt)
          await data.updateProfile({ onboardedAt: new Date() });
        return data;
      }
      const owner = await account(accounts.owner);
      const learner = await account(accounts.learner);
      const profile = await owner.getPublicProfileSettings();
      if (!profile.publicProfileEnabled) {
        await owner.updatePublicProfile({
          publicProfileEnabled: true,
          headline: "Field notes for map readers",
          bio: "Contour Studio draws compact map exercises for learning to read the shape of the land.",
        });
      }
      for (const track of tracks) await publishTrack(tx, owner, track);
      const source = tracks[0];
      const enrollment = await learner.enrollTrack(profile.handle, source.slug);
      assert(enrollment, "The lab learner needs a published source Track.");
      if (enrollment.created) {
        const first = await owner.getTopicBySlug(source.topics[0].slug);
        const [lesson] = await learner.listLessonSummaries(first.id);
        await learner.markLessonRead(lesson.id);
        await learner.recordQuizAttempt(lesson.id, "interval", [1], "ui");
      }
      return [
        ...tracks.map((track) => (track.language === "ru" ? "/ru" : "") + "/t/" + track.slug),
        "/u/" + profile.handle,
        "/ru/tracks/" + enrollment.slug,
      ];
    });
  } finally {
    await db.$client.end();
  }
}

if (import.meta.main) {
  console.log((await seedLab()).join("\n"));
}
