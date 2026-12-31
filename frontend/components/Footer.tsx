import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="site-width flex flex-col gap-5 py-8 text-sm text-slate-600 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link className="flex text-lg" href="/"><Wordmark /></Link>
          <p className="text-xs">© 2026 Md Shabbir Mia. All rights reserved.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-5">
          <Link className="hover:text-brand" href="/demo">Live demo</Link>
          <Link className="hover:text-brand" href="/jobs">Open roles</Link>
          <Link className="hover:text-brand" href="/privacy">Privacy</Link>
          <Link className="hover:text-brand" href="/terms">Terms</Link>
        </nav>
      </div>
    </footer>
  );
}
