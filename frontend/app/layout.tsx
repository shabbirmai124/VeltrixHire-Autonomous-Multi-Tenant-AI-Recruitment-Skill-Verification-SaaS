import type { Metadata } from "next";
import { Suspense } from "react";
import { DM_Sans, IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { PageShell } from "@/components/PageShell";
import { Navbar } from "@/components/Navbar";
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
    "Autonomous multi-tenant technical recruiting and live skill-verification platform with structured PDF/DOCX resume parsing, semantic matching, and timed proctored assessments.",
  openGraph: {
    title: `${APP_NAME} — Technical Screening & Candidate Verification`,
    description:
      "Autonomous multi-tenant technical recruiting and live skill-verification platform with structured PDF/DOCX resume parsing, semantic matching, and timed proctored assessments.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} — Technical Screening & Candidate Verification`,
    description:
      "Autonomous multi-tenant technical recruiting and live skill-verification platform with structured PDF/DOCX resume parsing, semantic matching, and timed proctored assessments.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${dmSans.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-canvas text-ink font-sans antialiased selection:bg-brand-tint selection:text-brand">
        <ToastProvider>
          <Suspense
            fallback={
              <header className="h-[65px] border-b border-hairline bg-surface" />
            }
          >
            <Navbar />
          </Suspense>
          <Suspense fallback={<main className="flex-1">{children}</main>}>
            <PageShell>{children}</PageShell>
          </Suspense>
        </ToastProvider>
      </body>
    </html>
  );
}
