import { readFile, readdir } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { expect, test } from "vite-plus/test";
import { canonicalHash } from "@startodel/core";
import { createDatabase, forUser } from "@startodel/db";

test.skipIf(!process.env.DATABASE_URL_TEST)(
  "pedagogy migration preserves green Subject Audits and falls back for existing Translations",
  async () => {
    const db = createDatabase(process.env.DATABASE_URL_TEST!);
    const dir = new URL("../migrations/", import.meta.url);
    try {
      await db.transaction(async (tx) => {
        await tx.execute("create schema pedagogy_upgrade");
        await tx.execute("set local search_path to pedagogy_upgrade");
        const migrations = (await readdir(dir)).filter((file) => file.endsWith(".sql")).sort();
        const apply = async (file: string) => {
          const migration = await readFile(new URL(file, dir), "utf8");
          await tx.execute(sql.raw(migration.replaceAll('"public".', '"pedagogy_upgrade".')));
        };
        for (const file of migrations.filter((file) => file < "0039")) await apply(file);
        await tx.execute(`
          insert into users(handle, login) values ('author', 'author');
          insert into tracks(user_id, slug, title, language, available_languages)
            select id, 'plans', 'Plans', 'en', '{en,ru}' from users;
          insert into topics(user_id, slug, title, summary, language)
            select id, 'cost', 'Cost', 'Read cost.', 'en' from users;
          insert into track_topics(user_id, track_id, topic_id, position)
            select t.user_id, t.id, p.id, 0 from tracks t join topics p using(user_id);
          insert into track_translations(user_id, track_id, language, title, source_revision)
            select user_id, id, 'ru', 'Планы', revision from tracks;
          insert into topic_translations(user_id, topic_id, language, title, source_revision)
            select user_id, id, 'ru', 'Стоимость', revision from topics;
          insert into audit_runs(owner_id, track_id) select user_id, id from tracks`);
        await tx.execute(sql`insert into subject_audits(run_id, owner_id, kind, track_id, content_hash, level)
          select id, owner_id, 'track_text', track_id, ${canonicalHash({ title: "Plans", description: null })}, 'green' from audit_runs`);
        await tx.execute(sql`insert into subject_audits(run_id, owner_id, kind, topic_id, content_hash, level)
          select r.id, r.owner_id, 'topic_summary', p.id, ${canonicalHash({ title: "Cost", summary: "Read cost." })}, 'green'
          from audit_runs r join topics p on p.user_id=r.owner_id`);

        for (const file of migrations.filter((file) => file >= "0039" && file < "0052"))
          await apply(file);
        await tx.execute(`insert into lessons(user_id,topic_id,title,language,position) select user_id,id,'Source','en',0 from topics;
          insert into block_audits(run_id,owner_id,lesson_id,block_id,block_hash,level)
            select r.id,r.owner_id,l.id,'source',repeat('a',64),'green' from audit_runs r join lessons l on l.user_id=r.owner_id`);
        const savedAudits = async () => ({
          blocks: (await tx.execute("select * from block_audits order by id")).rows,
          subjects: (await tx.execute("select * from subject_audits order by id")).rows,
        });
        const before = await savedAudits();
        expect(before.blocks).toHaveLength(1);
        expect(before.subjects).toHaveLength(2);
        for (const file of migrations.filter((file) => file >= "0052")) await apply(file);
        expect(await savedAudits()).toEqual(before);
        const {
          rows: [user],
        } = await tx.execute<{ id: string }>("select id from users");
        const data = forUser(tx, user!.id);
        const track = (await data.getTrackBySlug("plans"))!;
        const topic = (await data.getTopicBySlug("cost"))!;
        expect(track.audience).toBeNull();
        expect(topic.objectives).toEqual([]);
        // A run created before the rubric column remains readable after the additive migration.
        expect(await data.listAuditRuns(track.id)).toMatchObject([{ rubric: null }]);
        expect((await data.getTrackAudit(track.id))!.latestRubric).toBeNull();
        const subjects = async () => (await data.getTrackAudit(track.id))!.subjects;
        expect(await subjects()).toMatchObject({
          track: { checked: true, level: "green" },
          topics: [{ checked: true, level: "green" }],
        });
        const revisedTrack = (await data.updateTrack(track.id, { audience: "For analysts." }))!;
        const revisedTopic = (await data.updateTopic(topic.id, { objectives: ["Compare costs"] }))!;
        expect(await data.presentTrack(revisedTrack, "ru")).toMatchObject({
          title: "Планы",
          audience: "For analysts.",
          translation: "stale",
        });
        expect(await data.presentTopic(revisedTopic, "ru")).toMatchObject({
          title: "Стоимость",
          objectives: ["Compare costs"],
          translation: "stale",
        });
        expect(await subjects()).toMatchObject({
          track: { checked: false },
          topics: [{ checked: false }],
        });
        await tx.execute("drop schema pedagogy_upgrade cascade");
      });
    } finally {
      await db.$client.end();
    }
  },
);
