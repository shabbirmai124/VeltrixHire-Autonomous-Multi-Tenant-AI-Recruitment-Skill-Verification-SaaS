import type { Metadata } from "next";
import { Suspense } from "react";
import { DM_Sans, IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Navbar } from "@/components/Navbar";
import { PageShell } from "@/components/PageShell";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { APP_NAME } from "@/lib/config";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: `${APP_NAME} — Technical Screening & Candidate Verification`,
  description:
    "Multi-tenant engineering hiring platform with structured resume parsing, semantic matching, and timed technical assessments.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${dmSans.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body
        suppressHydrationWarning
        className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans selection:bg-blue-100 selection:text-blue-900"
      >
        <ToastProvider>
          <Suspense
            fallback={
              <header className="h-[65px] border-b border-slate-200 bg-white" />
            }
          >
            <Navbar />
          </Suspense>
          <Suspense
            fallback={
              <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
                {children}
              </main>
            }
          >
            <PageShell>{children}</PageShell>
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
