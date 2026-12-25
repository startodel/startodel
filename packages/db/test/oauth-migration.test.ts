import { readFile, readdir } from "node:fs/promises";
import { mcpScopes } from "@startodel/core";
import { createDatabase } from "@startodel/db";
import { expect, test } from "vite-plus/test";

const url = process.env.DATABASE_URL_TEST;
test.skipIf(!url)(
  "0075 preserves 0074 clients, approvals, codes, refresh families and personal tokens",
  async () => {
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    const dir = new URL("../migrations/", import.meta.url);
    const migrate = async (file: string) => {
      const sql = await readFile(new URL(file, dir), "utf8");
      await client.query(sql.replaceAll('"public".', '"oauth_upgrade".'));
    };
    try {
      await client.query("begin");
      await client.query("create schema oauth_upgrade");
      await client.query("set local search_path to oauth_upgrade");
      for (const file of (await readdir(dir))
        .filter((f) => f.endsWith(".sql") && f < "0075")
        .sort())
        await migrate(file);
      await client.query(`
   insert into users(handle,login) values ('owner','owner');
   insert into mcp_tokens(user_id,name,token_prefix,token_hash) select id,'CLI','prefix','personal' from users;
   insert into oauth_clients(auth_method,redirect_uris) values ('none',array['https://client.test/return']);
   insert into oauth_requests(hash,client_id,redirect_uri,resource,challenge)
     select 'pending',id,redirect_uris[1],'https://startodel.example/mcp','challenge' from oauth_clients;
   insert into oauth_connections(user_id,client_id,redirect_uri,resource,challenge,code_hash,exchanged_at)
     select users.id,client_id,redirect_uri,resource,challenge,code,exchanged from oauth_requests cross join users
     cross join (values ('unused',null::timestamptz),('active',now())) codes(code,exchanged);
   insert into oauth_refresh_tokens(hash,user_id,connection_id)
     select 'current',user_id,id from oauth_connections where code_hash='active';
  `);
      const tables = [
        "oauth_clients",
        "oauth_requests",
        "oauth_connections",
        "oauth_refresh_tokens",
        "mcp_tokens",
      ];
      const read = async () => {
        const rows = [];
        for (const table of tables)
          rows.push((await client.query("select * from " + table + " order by 1")).rows);
        return rows;
      };
      const before = await read();
      await migrate("0075_mcp_scopes.sql");
      expect(await read()).toEqual(
        before.map((rows, i) => (i < 3 ? rows.map((row) => ({ ...row, scope: "mcp" })) : rows)),
      );

      // Old writers still omit scope. All three CHECKs match the exact manifest.
      const insert =
        "insert into oauth_clients(auth_method,redirect_uris) values ('none',array['https://next.test/']) returning scope";
      expect((await client.query(insert)).rows).toEqual([{ scope: "mcp" }]);
      for (const table of tables.slice(0, 3)) {
        const checks = await client.query(
          "select pg_get_constraintdef(oid) as def from pg_constraint where conrelid=$1::regclass and conname=$2",
          [table, table + "_scope"],
        );
        expect(Array.from(String(checks.rows[0].def).matchAll(/'([^']+)'/g), (m) => m[1])).toEqual(
          mcpScopes,
        );
        await client.query("savepoint immutable");
        await expect(
          client.query("update " + table + " set scope='mcp:author'"),
        ).rejects.toMatchObject({ code: "23514" });
        await client.query("rollback to savepoint immutable");
      }
      const scoped = await client.query(
        "insert into oauth_clients(auth_method,redirect_uris,scope) values ('none',array['https://scoped.test/'],'mcp:author mcp:boards') returning id",
      );
      const clientId = scoped.rows[0].id;
      const reject = async (sql: string) => {
        await client.query("savepoint denied");
        await expect(client.query(sql, [clientId])).rejects.toMatchObject({ code: "23514" });
        await client.query("rollback to savepoint denied");
      };
      // Old authorize and approve statements omit scope, defaulting to mcp.
      await reject(
        "insert into oauth_requests(hash,client_id,redirect_uri,resource,challenge) values ('old',$1,'redirect','resource','challenge')",
      );
      await reject(
        "insert into oauth_connections(user_id,client_id,redirect_uri,resource,challenge,code_hash) select id,$1,'redirect','resource','challenge','old' from users",
      );
      await reject(
        "insert into oauth_requests(hash,client_id,redirect_uri,resource,challenge,scope) values ('invalid',$1,'redirect','resource','challenge','mcp:learner')",
      );
      await reject("update oauth_connections set client_id=$1");
      await client.query(
        "insert into oauth_requests(hash,client_id,redirect_uri,resource,challenge,scope) values ('valid',$1,'redirect','resource','challenge','mcp:boards')",
        [clientId],
      );
      await expect(
        client.query(
          "insert into oauth_clients(auth_method,redirect_uris,scope) values ('none','{}','mcp mcp:boards')",
        ),
      ).rejects.toMatchObject({ code: "23514" });
    } finally {
      await client.query("rollback");
      client.release();
      await db.$client.end();
    }
  },
  30000,
);
