"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Footer } from "@/components/Footer";

export function PageShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isDashboard = pathname.startsWith("/dashboard");

  if (isDashboard) {
    return <main className="flex-1 w-full min-w-0">{children}</main>;
  }

  return (
    <>
      <main className={pathname === "/" ? "min-w-0 flex-1" : "mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-6"}>
        {children}
      </main>
      <Footer />
    </>
  );
}
