import { readFile } from "node:fs/promises";
import { createDatabase } from "@startodel/db";
import { test, expect } from "vite-plus/test";

const url = process.env.DATABASE_URL_TEST;
test.skipIf(!url)(
  "the emergency SQL catches legacy-marked children, even after quarantining their client",
  async () => {
    const section = (await readFile(new URL("../../../docs/deploy.md", import.meta.url), "utf8"))
      .split("### Optional scoped MCP Connections")[1]!
      .split("### Platform Owner reports")[0]!;
    const scripts = Array.from(section.matchAll(/```sql\n([\s\S]*?)\n```/g), (m) => m[1]!);
    expect(scripts).toHaveLength(2);
    const db = createDatabase(url!);
    const client = await db.$client.connect();
    try {
      // Isolate the exact runbook SQL, including BEGIN/COMMIT. LIKE copies the
      // legacy default but no triggers, modelling children written before guards.
      await client.query("set search_path to pg_temp");
      for (const name of [
        "oauth_clients",
        "oauth_requests",
        "oauth_connections",
        "oauth_refresh_tokens",
      ])
        await client.query(
          "create temp table " +
            name +
            " (like public." +
            name +
            " including defaults including constraints)",
        );
      await client.query(`
    insert into oauth_clients(name,redirect_uris,auth_method,scope) values
      ('legacy',array['https://legacy.test/'],'none','mcp'),
      ('boards',array['https://boards.test/'],'none','mcp:boards');

    -- Omit scope like an old writer. Both clients now have legacy-marked children.
    insert into oauth_requests(hash,client_id,redirect_uri,resource,challenge)
      select name,id,redirect_uris[1],'resource','challenge' from oauth_clients;
    insert into oauth_connections(user_id,client_id,redirect_uri,resource,challenge,code_hash,exchanged_at)
      select uuidv7(),id,redirect_uris[1],'resource','challenge',name || kind,exchanged from oauth_clients
      cross join (values ('-active',now()),('-code',null::timestamptz)) codes(kind,exchanged);

    -- The child's own scope is independently sufficient for containment.
    insert into oauth_requests(hash,client_id,redirect_uri,resource,challenge,scope)
      select 'narrow',id,redirect_uris[1],'resource','challenge','mcp:author' from oauth_clients where name='legacy';
    insert into oauth_connections(user_id,client_id,redirect_uri,resource,challenge,code_hash,exchanged_at,scope)
      select uuidv7(),id,redirect_uris[1],'resource','challenge','narrow',now(),'mcp:author' from oauth_clients where name='legacy';
    insert into oauth_refresh_tokens(hash,user_id,connection_id,rotated_at)
      select code_hash || kind,user_id,id,rotated from oauth_connections
      cross join (values ('-current',null::timestamptz),('-old',now())) family(kind,rotated)
      where exchanged_at is not null;
  `);
      const proof = async () => (await client.query(scripts[1]!)).rows[0];
      const before = {
        usable_clients: "1",
        pending: "2",
        grants_or_codes: "3",
        refresh_tokens: "4",
      };
      expect(await proof()).toEqual(before);
      await client.query("update oauth_clients set redirect_uris='{}' where name='boards'");
      expect(await proof()).toEqual({ ...before, usable_clients: "0" });
      const legacy = async () =>
        (
          await client.query(`
    select to_jsonb(c) as client,to_jsonb(r) as request,to_jsonb(g) as grant,to_jsonb(t) as token
    from oauth_clients c join oauth_requests r on c.id=r.client_id and r.hash='legacy'
    join oauth_connections g on c.id=g.client_id and g.code_hash like 'legacy-%'
    left join oauth_refresh_tokens t on t.connection_id=g.id
    order by g.id,t.hash
  `)
        ).rows;
      const unaffected = await legacy();
      expect(unaffected).toHaveLength(3);
      await client.query(scripts[0]!);
      expect(await proof()).toEqual({
        usable_clients: "0",
        pending: "0",
        grants_or_codes: "0",
        refresh_tokens: "0",
      });
      expect(await legacy()).toEqual(unaffected);
      const history = await client.query(
        "select code_hash,scope from oauth_connections where revoked_at is not null and code_expires_at<=now() order by code_hash",
      );
      expect(history.rows).toEqual([
        { code_hash: "boards-active", scope: "mcp" },
        { code_hash: "boards-code", scope: "mcp" },
        { code_hash: "narrow", scope: "mcp:author" },
      ]);
    } finally {
      client.release(true);
      await db.$client.end();
    }
  },
);
