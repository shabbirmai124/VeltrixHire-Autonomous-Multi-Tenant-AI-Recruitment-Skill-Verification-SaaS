import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

test("PostgreSQL enforces workspace quotas and Stripe reconciliation", async () => {
  const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
  const db = new PGlite({ extensions: { vector, pgcrypto } });
  const sql = (name: string) => readFileSync("../supabase/" + name + ".sql", "utf8");
  const employer = "00000000-0000-4000-8000-000000000001";
  const job = "00000000-0000-4000-8000-000000000002";
  const scalar = async (query: string, params: unknown[] = []) =>
    (await db.query<{ value: unknown }>(query, params)).rows[0].value;
  try {
    // Stand in for the managed Supabase schemas. All product DDL is unmodified.
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role bypassrls;
      create schema auth;
      create schema storage;
      create table auth.users(id uuid primary key, raw_user_meta_data jsonb, email text);
      create function auth.uid() returns uuid language sql as 'select null::uuid';
      create table storage.buckets(id text primary key, name text, public boolean);
    `);
    await db.exec(sql("schema"));
    await db.exec(sql("migrations/20261229_v2_hardening"));
    for (const migration of ["20261231_billing","20270101_screening"]) {
      await db.exec(sql("migrations/" + migration));
      await db.exec(sql("migrations/" + migration));
    }
    await db.exec(`
      grant all on all tables in schema public to service_role;
      insert into auth.users values ('${employer}', '{}', 'owner@example.org');
      set role authenticated;
    `);
    await assert.rejects(db.query("select * from stripe_accounts"), /permission denied/);
    await assert.rejects(db.query("select sync_stripe_subscription('cus',false,0,'evt','sub','active',false,true)"), /permission denied/);
    await db.exec(`
      set role service_role;
      insert into stripe_accounts(employer_id,customer_id,livemode) values ('${employer}','cus',false);
      insert into jobs(id, employer_id, title, description) values ('${job}','${employer}','Role','Test');
      update employers set max_screenings = 1;
    `);
    await assert.rejects(db.query(`insert into jobs(employer_id,title,description) values ('${employer}','Second','Test')`), /Active role limit/);
    const submit = (email: string, questions: number) => scalar("select save_screening($1,$2,720) as value", [
      JSON.stringify({ job_id: job, candidate_email: email, candidate_name: "Applicant", resume_text: "test",
        extracted_skills: [], extracted_profile: {}, resume_embedding: Array(768).fill(0.1),
        embedding_model: "example", semantic_similarity: 80, rubric_score: 80, match_score: 80,
        matched_strengths: [], missing_gaps: [], ai_latency_ms: 1, technical_score: 0, final_score: 32, stage: "Testing" }),
      JSON.stringify(Array(questions).fill({ question: "test" })),
    ]);
    await assert.rejects(submit("a@example.org", 2), /Invalid assessment/);
    assert.equal(await scalar("select screenings_used as value from employers"), 0);
    const attempt = await submit("a@example.org", 3);
    const grade = () => scalar("select complete_assessment($1,$2,86) as value", [attempt,
      JSON.stringify({ technical_score: 90, answers: [], question_evaluations: [], submitted_at: new Date(),
        time_taken_seconds: 60, tab_switches: 0, paste_burst_count: 0, overtime_flagged: false, ai_latency_ms: 1 })]);
    assert.equal(await grade(), false);
    await db.exec("update assessments set status='in_progress'");
    assert.equal(await grade(), true);
    assert.equal(await grade(), false);
    assert.equal(await scalar("select stage as value from applications"), "Completed");
    await assert.rejects(submit("b@example.org",3), /quota exhausted/);
    assert.equal(await scalar("select count(*)::int as value from assessments"), 1);
    const sync = (revision: number, event: string, paid: boolean) =>
      scalar("select sync_stripe_subscription('cus',false,$1,$2,'sub',$3,false,$4) as value",
        [revision,event,paid ? "active" : "past_due",paid]);
    assert.equal(await sync(0,"evt1",true),"applied");
    assert.equal(await sync(0,"evt1",true),"duplicate");
    assert.equal(await sync(0,"evt2",false),"retry");
    assert.equal(await scalar("select plan_tier as value from employers"),"pro_monthly");
    await submit("b@example.org",3);
    await assert.rejects(submit("b@example.org",3), /duplicate key/);
    assert.equal(await scalar("select screenings_used as value from employers"),2);
    assert.equal(await sync(1,"evt2",false),"applied");
    assert.equal(await scalar("select plan_tier as value from employers"),"free_pilot");
    assert.equal(await scalar("select count(*)::int as value from audit_logs"),2);
  } finally {
    await db.close();
  }
});
