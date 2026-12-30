import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 py-6 text-xs text-slate-500 sm:flex-row sm:items-center">
        <p>
          © 2026 Md Shabbir Mia. All rights reserved. {APP_NAME}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link href="/#licensing" className="hover:underline">Licensing</Link>
          <Link
            href="/demo"
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap"
          >
            Live Demo
          </Link>
          <Link
            href="/jobs"
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap"
          >
            Open Roles
          </Link>
          <Link
            href="/privacy"
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap"
          >
            Privacy
          </Link>
          <Link
            href="/terms"
            className="hover:text-slate-900 hover:underline underline-offset-4 whitespace-nowrap"
          >
            Terms
          </Link>
        </div>
      </div>
    </footer>
  );
}
