import { createDatabase, publicReader } from "@startodel/db";
import * as schema from "@startodel/db/schema";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { expect, test } from "vite-plus/test";
import { fixtureIdentity } from "./fixture-identity.ts";

const url = process.env.DATABASE_URL_TEST;

test.skipIf(!url)(
  "a member Lesson link keeps the public destination without reading other Lessons",
  async () => {
    const db = createDatabase(url!);
    const handle = fixtureIdentity("public-lesson-link");
    const queries: { text: string; values: unknown[] }[] = [];
    const observed = drizzle({
      client: db.$client,
      schema,
      logger: { logQuery: (text, values) => queries.push({ text, values }) },
    });
    const reader = publicReader(observed);
    const locales = ["ru", "en", undefined] as const;
    try {
      const [user] = await db.insert(schema.users).values({ handle, login: handle }).returning();
      const userId = user!.id;
      const tracks = await db
        .insert(schema.tracks)
        .values([
          {
            userId,
            slug: handle,
            title: "Трек",
            language: "ru",
            availableLanguages: ["ru", "en"],
            visibility: "public",
          },
          {
            userId,
            slug: handle + "-second",
            title: "Другой трек",
            language: "ru",
            availableLanguages: ["ru"],
            visibility: "public",
          },
        ])
        .returning();
      const [track, mono] = [tracks[0]!, tracks[1]!];
      const topics = await db
        .insert(schema.topics)
        .values([
          { userId, slug: "first", title: "Первая тема", language: "ru" },
          { userId, slug: "second", title: "Second topic", language: "en" },
        ])
        .returning();
      const [topic, other] = [topics[0]!, topics[1]!];
      await db.insert(schema.trackTopics).values([
        { userId, trackId: track.id, topicId: topic.id, position: 0 },
        { userId, trackId: track.id, topicId: other.id, position: 1 },
        { userId, trackId: mono.id, topicId: topic.id, position: 0 },
      ]);
      await db.insert(schema.trackTranslations).values({
        userId,
        trackId: track.id,
        language: "en",
        title: "Track",
        description: "About the Track",
        sourceRevision: 1,
      });
      await db.insert(schema.topicTranslations).values({
        userId,
        topicId: topic.id,
        language: "en",
        title: "First topic",
        sourceRevision: 1,
      });
      const [lesson] = await db
        .insert(schema.lessons)
        .values({
          userId,
          topicId: topic.id,
          position: 0,
          title: "Урок",
          language: "ru",
        })
        .returning();
      const lessonId = lesson!.id;
      await db.insert(schema.lessonTranslations).values({
        userId,
        lessonId,
        language: "en",
        title: "Lesson",
        sourceRevision: 1,
      });

      async function share(locale: (typeof locales)[number], memberId = track.id) {
        return reader.linkTargets({ lessonId, memberId }, locale);
      }
      async function parity(member = track) {
        for (const locale of locales) {
          const all = await reader.linkTargets({ lessonId, preferredTrack: member.id }, locale);
          const exact = await share(locale, member.id);
          expect(exact).toEqual(all.filter(({ slug }) => slug === member.slug));
        }
      }
      async function snapshot() {
        queries.length = 0;
        const link = await share("en");
        expect(link).toEqual([
          {
            slug: track.slug,
            visibleLanguages: ["ru", "en"],
            title: "Урок",
            translatedTitle: "Lesson",
            lesson: { id: lessonId, originalLanguage: "ru", translationLanguages: ["en"] },
          },
        ]);
        const selects = queries.filter(({ text }) => text.startsWith("select"));
        expect(selects).toHaveLength(1);
        const { text, values } = selects[0]!;
        const { rows } = await db.$client.query(text, values);
        expect(rows).toHaveLength(1);
        return rows;
      }
      const before = await snapshot();
      const siblings = await db
        .insert(schema.lessons)
        .values(
          Array.from({ length: 59 }, (_, i) => ({
            userId,
            topicId: other.id,
            position: i,
            title: "Another Lesson " + i,
            language: "ru",
            summary: "Extra text for an unrelated Lesson. ".repeat(30),
          })),
        )
        .returning({ id: schema.lessons.id });
      await db.insert(schema.lessonTranslations).values(
        siblings.map(({ id }) => ({
          userId,
          lessonId: id,
          title: "Another Lesson",
          language: "en" as const,
          sourceRevision: 1,
          summary: "Extra text for an unrelated Translation. ".repeat(30),
        })),
      );
      expect(await snapshot()).toEqual(before);
      await parity(); // Both languages are available; the other Topic is original in English.
      await parity(mono); // The shared Topic's draft translation must not reach a monolingual Track.

      await db.update(schema.lessons).set({ revision: 2 }).where(eq(schema.lessons.id, lessonId));
      await parity(); // A stale translation still provides the link.
      await db
        .update(schema.lessonTranslations)
        .set({ title: null })
        .where(eq(schema.lessonTranslations.lessonId, lessonId));
      await parity(); // A published language with no translated Lesson title keeps the original title.
      await db
        .delete(schema.lessonTranslations)
        .where(eq(schema.lessonTranslations.lessonId, lessonId));
      await parity();
      await db
        .update(schema.topicTranslations)
        .set({ title: null })
        .where(eq(schema.topicTranslations.topicId, topic.id));
      await parity(); // Incomplete Track-level language coverage.
      for (const locale of locales) expect(await share(locale, randomUUID())).toEqual([]);

      for (const visibility of ["invite", "private"] as const) {
        await db.update(schema.tracks).set({ visibility }).where(eq(schema.tracks.id, track.id));
        for (const locale of locales) expect(await share(locale)).toEqual([]);
        await parity();
      }
    } finally {
      try {
        await db.delete(schema.users).where(eq(schema.users.handle, handle));
      } finally {
        await db.$client.end();
      }
    }
  },
);
