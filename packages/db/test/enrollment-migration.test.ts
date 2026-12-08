import { readFile, readdir } from "node:fs/promises";
import { expect, test } from "vite-plus/test";
import { createDatabase } from "@startodel/db";

test.skipIf(!process.env.DATABASE_URL_TEST)(
  "converting a Fork preserves the learner's history on the original Track",
  async () => {
    const db = createDatabase(process.env.DATABASE_URL_TEST!);
    const client = await db.$client.connect();
    const dir = new URL("../migrations/", import.meta.url);
    const apply = async (file: string) => {
      const sql = await readFile(new URL(file, dir), "utf8");
      await client.query(sql.replaceAll('"public".', '"enrollment_upgrade".'));
    };
    try {
      await client.query("begin");
      await client.query("create schema enrollment_upgrade");
      await client.query("set local search_path to enrollment_upgrade");
      for (const file of (await readdir(dir))
        .filter((f) => f.endsWith(".sql") && f < "0033")
        .sort())
        await apply(file);
      await client.query(`
      insert into users(handle,login) values ('author','author'),('learner','learner');
      insert into tracks(user_id,slug,title,language,available_languages)
        select id,handle,handle,'en','{en}' from users;
      update tracks set forked_from_track_id=(select id from tracks where slug='author'),forked_from_login='author',forked_from_slug='author' where slug='learner';
      insert into topics(user_id,title,slug,language) select id,'Indexes','indexes','en' from users;
      insert into track_topics(user_id,track_id,topic_id,position) select t.user_id,t.id,p.id,0 from tracks t join topics p using(user_id);
      insert into lessons(user_id,topic_id,title,position,language,blocks)
        select t.user_id,t.id,u.handle,0,'en','[{"id":"quiz","type":"quiz","questions":[{"prompt":"Which?","options":["A","B"],"correctIndex":1}]},{"id":"ex","type":"exercise","prompt":"Explain","solution":"Scan"}]' from topics t join users u on u.id=t.user_id;
      insert into fork_lesson_sources select l.user_id,t.id,l.id,s.id,'{quiz,ex}' from lessons l join tracks t using(user_id) cross join lessons s where l.title='learner' and s.title='author';
      insert into lesson_progress(user_id,lesson_id,read_at) select user_id,lesson_id,'2026-01-03' from fork_lesson_sources;
      insert into quiz_attempts(user_id,lesson_id,block_id,answers,total,correct,source,question_results)
        select user_id,id,'quiz','[0]',1,0,'ui',quiz_question_results(blocks->0->'questions','[0]') from lessons where title='learner';
      insert into quiz_reasks(user_id,attempt_id,question_index,position,choice,correct) select user_id,id,0,0,1,true from quiz_attempts;
      insert into exercise_attempts(user_id,lesson_id,track_id,block_id,answer,assessment) select user_id,lesson_id,track_id,'ex','Index scan','got-it' from fork_lesson_sources;
      insert into topic_mastery(user_id,topic_id,level,evidence) select user_id,topic_id,2,'Applied' from lessons where title='learner';
      insert into topic_opens(user_id,topic_id) select user_id,topic_id from topic_mastery;
      update review_items set box=2,due_at='2026-02-01';
      insert into review_results(user_id,topic_id,verdict) select user_id,topic_id,'strong' from topic_mastery;
      insert into grill_sessions(user_id,track_id,title,status,finished_at) select user_id,track_id,'Indexes','finished',now() from fork_lesson_sources;
      insert into grill_questions(user_id,session_id,topic_id,position,prompt,answer,verdict) select s.user_id,s.id,t.id,0,'Why?','Fewer reads','strong' from grill_sessions s join topics t using(user_id);
      insert into lesson_flags(user_id,track_owner_id,track_id,lesson_id,block_id,kind,from_fork,source_track_id,source_lesson_id)
        select m.user_id,m.user_id,m.track_id,m.lesson_id,'quiz','unclear',true,t.forked_from_track_id,m.source_lesson_id from fork_lesson_sources m join tracks t on t.id=m.track_id;
      insert into lessons(user_id,topic_id,title,position,language) select user_id,topic_id,'Personal notes',1,'en' from topic_mastery;
      insert into lesson_translations(user_id,lesson_id,language,title,source_revision)
        select user_id,id,'ru',title,revision from lessons;
      insert into track_translations(user_id,track_id,language,title,source_revision)
        select user_id,id,'ru',title,revision from tracks;
      insert into tracks(user_id,slug,title,language,available_languages,forked_from_track_id,forked_from_login,forked_from_slug)
        select user_id,'second','Another copy','en','{en}',forked_from_track_id,'author','author' from tracks where slug='learner';
      insert into lessons(user_id,topic_id,title,position,language) select user_id,topic_id,'Second copy',2,'en' from topic_mastery;
      insert into fork_lesson_sources select l.user_id,t.id,l.id,s.id,'{quiz}' from lessons l join tracks t using(user_id) cross join lessons s
        where l.title='Second copy' and t.slug='second' and s.title='author';
      insert into lesson_progress(user_id,lesson_id,read_at) select user_id,id,'2026-01-01' from lessons where title='Second copy';
      update lesson_flags set comment='Newest report',created_at='2026-01-03';
      insert into lesson_flags(user_id,track_owner_id,track_id,lesson_id,block_id,kind,from_fork,created_at)
        select m.user_id,s.user_id,t.id,s.id,'quiz','unclear',false,'2026-01-01' from fork_lesson_sources m
        join lessons s on s.id=m.source_lesson_id cross join tracks t where t.slug='author' limit 1;
      insert into lesson_flags(user_id,track_owner_id,track_id,lesson_id,block_id,kind,from_fork,source_track_id,source_lesson_id)
        select m.user_id,m.user_id,m.track_id,m.lesson_id,b,'error',true,t.forked_from_track_id,m.source_lesson_id
        from fork_lesson_sources m join tracks t on t.id=m.track_id cross join (values('removed'),('never-copied')) blocks(b)
        where t.slug='learner';
      update fork_lesson_sources set block_ids=array_append(block_ids,'removed');
      insert into lesson_flags(user_id,track_owner_id,track_id,lesson_id,kind,from_fork)
        select l.user_id,l.user_id,t.id,l.id,'unclear',true from lessons l join tracks t using(user_id)
        where l.title='Personal notes' and t.slug='learner';
      insert into users(handle,login) values ('third','third');
      insert into tracks(user_id,slug,title,language,available_languages,forked_from_track_id,forked_from_login,forked_from_slug)
        select u.id,variant,variant,'en','{en}',case when variant='nested' then t.id end,'learner','learner'
        from users u cross join tracks t cross join (values('nested'),('orphan')) v(variant) where u.handle='third' and t.slug='learner';
      insert into topics(user_id,title,slug,language) select id,'Independent','independent','en' from users where handle='third';
      insert into track_topics(user_id,track_id,topic_id,position) select t.user_id,t.id,p.id,0 from tracks t join topics p using(user_id) where t.slug in ('nested','orphan');
      insert into lessons(user_id,topic_id,title,position,language) select user_id,id,'Independent',0,'en' from topics where slug='independent';
      insert into topics(user_id,title,slug,language) select id,'Plans','plans','en' from users where handle='learner';
      insert into topic_edges(user_id,from_topic_id,to_topic_id) select a.user_id,a.id,b.id from topics a join topics b using(user_id) where a.slug='indexes' and b.slug='plans';
    `);
      const figures = async () =>
        (
          await client.query(`select
      (select jsonb_agg(read_at order by read_at) from lesson_progress where user_id=u.id) as reads,
      (select jsonb_agg(jsonb_build_array(id,block_id,answers,question_results)) from quiz_attempts where user_id=u.id) as quizzes,
      (select jsonb_agg(to_jsonb(r)) from quiz_reasks r where user_id=u.id) as reasks,
      (select jsonb_agg(jsonb_build_array(id,block_id,answer,assessment)) from exercise_attempts where user_id=u.id) as exercises,
      (select jsonb_agg(jsonb_build_array(t.slug,m.level,m.evidence)) from topic_mastery m join topics t on t.id=m.topic_id where m.user_id=u.id) as mastery,
      (select jsonb_agg(to_jsonb(r)) from review_items r where user_id=u.id) as reviews,
      (select jsonb_agg(to_jsonb(r)) from review_results r where user_id=u.id) as results,
      (select jsonb_agg(to_jsonb(o)) from topic_opens o where user_id=u.id) as opens,
      (select jsonb_agg(to_jsonb(q)) from grill_questions q where user_id=u.id) as grill,
      (select count(*) from lesson_flags where user_id=u.id and resolved_at is null) as flags
      from users u where handle='learner'`)
        ).rows;
      const before = await figures();
      await apply("0033_enrollment.sql");
      expect(before[0]).toMatchObject({
        flags: "5",
        reads: [expect.any(String), expect.any(String)],
        mastery: [["indexes", 2, "Applied"]],
        reviews: [{ box: 2 }],
        grill: [{ verdict: "strong" }],
      });
      expect(await figures()).toEqual([{ ...before[0], reads: [before[0].reads[0]], flags: "1" }]);
      expect((await client.query("select comment from lesson_flags")).rows).toEqual([
        { comment: "Newest report" },
      ]);
      expect(
        (
          await client.query(
            "select t.slug,l.title from tracks t join track_topics m on m.track_id=t.id join lessons l on l.topic_id=m.topic_id where t.slug in ('nested','orphan') order by t.slug",
          )
        ).rows,
      ).toEqual([
        { slug: "nested", title: "Independent" },
        { slug: "orphan", title: "Independent" },
      ]);
      expect(
        (await client.query('select title from lesson_translations order by title collate "C"'))
          .rows,
      ).toEqual([{ title: "Personal notes" }, { title: "author" }]);
      expect((await client.query("select title from track_translations")).rows).toEqual([
        { title: "author" },
      ]);
      expect(
        (
          await client.query(
            "select a.slug as prerequisite,b.slug as dependent from topic_edges e join topics a on a.id=e.from_topic_id join topics b on b.id=e.to_topic_id",
          )
        ).rows,
      ).toEqual([{ prerequisite: "indexes", dependent: "plans" }]);
      const { rows } = await client.query(
        `select u.handle,t.slug from enrollments e join users u on u.id=e.user_id join tracks t on t.id=e.track_id where left_at is null`,
      );
      expect(rows).toEqual([{ handle: "learner", slug: "author" }]);
      for (const table of [
        "lesson_progress",
        "quiz_attempts",
        "exercise_attempts",
        "lesson_flags",
      ]) {
        expect(
          (await client.query(`select l.title from ${table} r join lessons l on l.id=r.lesson_id`))
            .rows,
        ).toEqual([{ title: "author" }]);
      }
      for (const table of ["exercise_attempts", "grill_sessions", "lesson_flags"]) {
        expect(
          (
            await client.query(
              `select t.slug from ${table} r join tracks t on t.id=r.track_id and t.user_id=r.track_owner_id`,
            )
          ).rows,
        ).toEqual([{ slug: "author" }]);
      }
      expect(
        (await client.query('select title from lessons order by title collate "C"')).rows,
      ).toEqual([{ title: "Independent" }, { title: "Personal notes" }, { title: "author" }]);
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
);
