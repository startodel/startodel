import { readFile, readdir } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { expect, test } from "vite-plus/test";
import { createDatabase, forUser, publicReader } from "@startodel/db";

test.skipIf(!process.env.DATABASE_URL_TEST)(
  "Track Visibility preserves both old audiences",
  async () => {
    const db = createDatabase(process.env.DATABASE_URL_TEST!);
    const dir = new URL("../migrations/", import.meta.url);
    try {
      await db.transaction(async (tx) => {
        const apply = async (file: string) => {
          const migration = await readFile(new URL(file, dir), "utf8");
          await tx.execute(sql.raw(migration.replaceAll('"public".', '"visibility_upgrade".')));
        };
        await tx.execute(sql`create schema visibility_upgrade`);
        await tx.execute(sql`set local search_path to visibility_upgrade`);
        const migrations = (await readdir(dir)).filter((file) => file.endsWith(".sql")).sort();
        for (const file of migrations.filter((file) => file < "0034")) await apply(file);
        const {
          rows: [owner],
        } = await tx.execute<{ id: string }>(
          sql`insert into users(handle,login) values ('author','author') returning id`,
        );
        await tx.execute(sql`insert into profiles(user_id) values (${owner!.id})`);
        await tx.execute(sql`insert into tracks(user_id,slug,title,language,available_languages,public)
        select ${owner!.id},slug,slug,'en','{en}',visible from (values ('listed',true),('draft',false)) old(slug,visible)`);
        for (const file of migrations.filter((file) => file >= "0034")) await apply(file);
        const tracks = await forUser(tx, owner!.id).listTracks();
        expect(tracks.map(({ slug, visibility }) => ({ slug, visibility }))).toEqual([
          { slug: "listed", visibility: "public" },
          { slug: "draft", visibility: "private" },
        ]);
        const reader = publicReader(tx);
        expect((await reader.profile("author"))?.tracks.map((t) => t.slug)).toEqual(["listed"]);
        expect(await reader.track("author", "draft")).toBeUndefined();
        expect((await reader.track("author", "listed"))?.title).toBe("listed");
        expect(
          (
            await tx.execute(sql`select column_name from information_schema.columns where
        table_schema=current_schema() and table_name='tracks' and column_name='public'`)
          ).rows,
        ).toEqual([]);
        await tx.execute(sql`drop schema visibility_upgrade cascade`);
      });
    } finally {
      await db.$client.end();
    }
  },
);
