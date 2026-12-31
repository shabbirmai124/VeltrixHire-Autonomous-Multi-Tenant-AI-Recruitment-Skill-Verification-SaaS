import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDemoWorkspace } from "@/lib/server/demo-data";
import { parseBookmarks, searchJobs } from "@/lib/job-search";

test("role search combines skills, location, level and saved role IDs", () => {
  const { jobs } = buildDemoWorkspace();
  const backend = jobs[0];
  assert.deepEqual(searchJobs(jobs, "PYTHON acme", "dhaka", "Senior"), [backend]);
  assert.deepEqual(searchJobs(jobs, "", "", "", [backend.id]), [backend]);
  assert.deepEqual(searchJobs(jobs, "", "", "", []), []);
  assert.deepEqual(searchJobs([{ ...backend, is_active: false }], "", "", ""), []);
});

test("bookmark storage tolerates invalid and duplicate values", () => {
  assert.deepEqual(parseBookmarks('["a","a",1,null,"b"]'), ["a", "b"]);
  assert.deepEqual(parseBookmarks("invalid"), []);
  assert.deepEqual(parseBookmarks(null), []);
});
