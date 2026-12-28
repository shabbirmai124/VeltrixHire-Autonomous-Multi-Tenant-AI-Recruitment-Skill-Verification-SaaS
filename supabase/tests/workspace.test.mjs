import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { vector } from "@electric-sql/pglite-pgvector";

// In-memory PostgreSQL. Model only the Supabase objects the schema references.
test("verified invitation, workspace roles, isolation and leaving", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto, vector } });
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create table auth.users (
      id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb
    );
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('fixture.actor_id', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated;
    create table storage.buckets (id text primary key, name text, public boolean);
  `);
  const sql = await readFile(new URL("../schema.sql", import.meta.url), "utf8");
  await db.exec(sql);
  await db.exec(sql);

  const owner = "11111111-1111-4111-8111-111111111111";
  const coworker = "22222222-2222-4222-8222-222222222222";
  const outsider = "33333333-3333-4333-8333-333333333333";
  const invitation = "44444444-4444-4444-8444-444444444444";
  const actor = async (id) => {
    await db.exec(`reset role; set role authenticated; set fixture.actor_id = '${id}'`);
  };
  const query = async (sql) => (await db.query(sql)).rows;
  const accept = async () => (await query(
    `select public.accept_workspace_invitation('${invitation}') as accepted`
  ))[0].accepted;
  const visible = () => query("select id from public.workspace_invitations()");
  const edit = () => query(`update public.jobs set title='Updated' where employer_id='${owner}' returning title`);
  await db.exec(`
    grant select,insert,update,delete on all tables in schema public to authenticated;
    insert into auth.users (id,email,email_confirmed_at) values
      ('${owner}', 'owner@example.test', now()),
      ('${coworker}', 'member@example.test', null),
      ('${outsider}', 'other@example.test', now());
    insert into public.jobs (employer_id,title,description,is_active)
      values ('${owner}', 'Draft', 'Test', false);
  `);

  await db.exec("set role anon");
  await assert.rejects(visible, { code: "42501" });
  await actor(owner);
  await db.exec(`
    insert into public.employer_members (id,employer_id,email,role)
      values ('${invitation}','${owner}','Member@example.test','reviewer')
  `);
  await assert.rejects(db.exec(`
    update public.employer_members set status='active', user_id='${coworker}'
    where id='${invitation}'
  `), { code: "42501" });
  await actor(outsider);
  assert.deepEqual(await visible(), []);
  assert.equal(await accept(), false);
  await actor(coworker);
  assert.deepEqual(await visible(), []);
  assert.equal(await accept(), false);
  await db.exec(`reset role; update auth.users set email_confirmed_at=now() where id='${coworker}'`);
  await actor(coworker);
  assert.deepEqual(await visible(), [{ id: invitation }]);
  assert.deepEqual(await query("select title from public.jobs"), []);
  assert.equal(await accept(), true);
  assert.equal(await accept(), false);
  assert.deepEqual(await query("select title from public.jobs"), [{ title: "Draft" }]);
  assert.deepEqual(await edit(), []);
  await db.exec(`reset role; update public.employer_members set role='recruiter' where id='${invitation}'`);
  await actor(coworker);
  assert.deepEqual(await edit(), [{ title: "Updated" }]);
  assert.deepEqual(await query(`select public.leave_workspace('${owner}') as left_team`), [{ left_team: true }]);
  assert.deepEqual(await query("select title from public.jobs"), []);
  assert.deepEqual(await query("select id from public.employers"), [{ id: coworker }]);
});
