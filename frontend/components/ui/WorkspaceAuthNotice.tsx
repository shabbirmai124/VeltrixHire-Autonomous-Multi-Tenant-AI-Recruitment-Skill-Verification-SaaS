import Link from "next/link";
import { ArrowRight, Lock } from "lucide-react";

export function WorkspaceAuthNotice({
  message = "Sign in to access your VeltrixHire employer workspace.",
}: {
  message?: string;
}) {
  return (
    <div className="rounded-lg border border-hairline bg-surface p-8 text-center">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-md border border-hairline bg-surface-subtle">
        <Lock className="h-4 w-4 text-brand" />
      </div>
      <h2 className="mt-4 font-display text-lg font-semibold text-ink">
        Employer sign-in required
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-ink-secondary">
        {message}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-xs font-medium text-on-brand transition-colors hover:bg-brand-hover"
        >
          Sign in to workspace
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
        <Link
          href="/demo"
          className="inline-flex items-center rounded-md border border-hairline-strong bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
        >
          Inspect live demo
        </Link>
      </div>
    </div>
  );
}
