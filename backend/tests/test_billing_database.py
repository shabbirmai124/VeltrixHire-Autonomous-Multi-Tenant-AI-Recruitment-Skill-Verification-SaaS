"""Exercise the billing migration on a disposable, socket-only PostgreSQL cluster."""

import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

DATABASE = Path(__file__).resolve().parents[2] / "supabase"


class BillingMigrationTests(unittest.TestCase):
    def test_review_is_atomic_and_restricted_to_service_role(self):
        if os.name != "posix" or os.geteuid() == 0 or not shutil.which("pg_config"):
            self.skipTest("Requires a non-root PostgreSQL development installation")
        binaries = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())
        if not all((binaries / name).exists() for name in ("initdb", "pg_ctl", "psql")):
            self.skipTest("PostgreSQL server binaries are unavailable")

        # Use the real tables and quota trigger without requiring vector or Supabase Auth.
        schema = (DATABASE / "schema.sql").read_text()
        def section(start, end):
            return schema[schema.index(start):schema.index(end, schema.index(start))]

        setup = """
            create role anon;
            create role authenticated;
            create role service_role;
            create schema auth;
            create table auth.users (id uuid primary key);
        """
        setup += section("create table if not exists public.employers", "-- 3.")
        setup += section("create table if not exists public.billing_requests", "-- 10.")
        setup += section("create or replace function public.guard_employer_billing_columns", "-- 14.")
        setup += """
            grant all on all tables in schema public to service_role;
            grant insert, update, delete on public.billing_requests to authenticated;
        """
        migration = (DATABASE / "migrations/20261230_billing_review.sql").read_text()
        checks = (DATABASE / "tests/billing_review.sql").read_text()
        with tempfile.TemporaryDirectory() as temp:
            data = Path(temp) / "data"
            subprocess.run([binaries / "initdb", "-D", data, "-A", "trust", "-U", "postgres"],
                           check=True, stdout=subprocess.DEVNULL, timeout=30)
            control = [binaries / "pg_ctl", "-D", data, "-w"]
            subprocess.run([*control, "-l", Path(temp) / "postgres.log",
                            "-o", f"-c listen_addresses='' -k {temp}", "start"],
                           check=True, timeout=30)
            try:
                subprocess.run([binaries / "psql", "-X", "-v", "ON_ERROR_STOP=1",
                                "-h", temp, "-U", "postgres", "-d", "postgres"],
                               input=setup + migration + migration + checks,
                               text=True, check=True, timeout=20)
            finally:
                subprocess.run([*control, "stop", "-m", "fast"], check=True, timeout=30)
