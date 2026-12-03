import { Suspense, type ReactNode } from "react";
import { DashboardSidebarShell } from "@/components/DashboardSidebarShell";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-muted">
          Loading workspace console...
        </div>
      }
    >
      <DashboardSidebarShell>{children}</DashboardSidebarShell>
    </Suspense>
  );
}
