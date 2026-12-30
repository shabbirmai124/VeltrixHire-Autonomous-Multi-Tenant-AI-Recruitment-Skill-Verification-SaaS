"use client";

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Briefcase,
  ChevronRight,
  CreditCard,
  ExternalLink,
  FileClock,
  Menu,
  Plus,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { SignOutButton } from "@/components/SignOutButton";
import { APP_NAME } from "@/lib/config";

interface NavItem {
  label: string;
  href: string;
  icon: typeof Briefcase;
  matchExact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Pipelines",
    href: "/dashboard",
    icon: Briefcase,
    matchExact: true,
  },
  {
    label: "Talent Pool",
    href: "/dashboard/candidates",
    icon: UsersRound,
  },
  {
    label: "New Role",
    href: "/dashboard/jobs/new",
    icon: Plus,
  },
  {
    label: "Analytics",
    href: "/dashboard/analytics",
    icon: BarChart3,
  },
  {
    label: "Audit Log",
    href: "/dashboard/audit",
    icon: FileClock,
  },
  {
    label: "Team access",
    href: "/dashboard/team",
    icon: Users,
  },
  {
    label: "Billing",
    href: "/dashboard/billing",
    icon: CreditCard,
  },
];

function getBreadcrumbs(pathname: string): Array<{ label: string; href: string }> {
  const crumbs: Array<{ label: string; href: string }> = [
    { label: "Workspace", href: "/dashboard" },
  ];

  if (pathname === "/dashboard") return [...crumbs, { label: "Pipelines", href: "/dashboard" }];
  if (pathname.startsWith("/dashboard/candidates")) {
    crumbs.push({ label: "Talent Pool", href: "/dashboard/candidates" });
    return crumbs;
  }
  if (pathname.startsWith("/dashboard/jobs/new")) {
    crumbs.push({ label: "Create Role", href: "/dashboard/jobs/new" });
    return crumbs;
  }
  if (pathname.startsWith("/dashboard/jobs/")) {
    crumbs.push({ label: "Role Leaderboard", href: pathname });
    return crumbs;
  }
  if (pathname.startsWith("/dashboard/analytics")) {
    crumbs.push({ label: "Analytics & Traces", href: "/dashboard/analytics" });
    return crumbs;
  }
  if (pathname.startsWith("/dashboard/audit")) {
    crumbs.push({ label: "Audit Log", href: "/dashboard/audit" });
    return crumbs;
  }
  if (pathname.startsWith("/dashboard/team")) {
    crumbs.push({ label: "Team access", href: "/dashboard/team" });
    return crumbs;
  }
  if (pathname.startsWith("/dashboard/billing")) {
    crumbs.push({ label: "Plans & Billing", href: "/dashboard/billing" });
    return crumbs;
  }
  return crumbs;
}

function DashboardSidebarShellInner({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const crumbs = getBreadcrumbs(pathname);

  function isActive(item: NavItem): boolean {
    if (item.matchExact) {
      return (
        pathname === "/dashboard" ||
        (pathname.startsWith("/dashboard/jobs/") &&
          !pathname.startsWith("/dashboard/jobs/new"))
      );
    }
    return pathname.startsWith(item.href);
  }

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-rail">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-hairline px-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-display text-lg font-bold tracking-tight text-ink"
          >
            <BrandMark />{APP_NAME}
          </Link>
        </div>

        <nav className="space-y-1 px-3 pb-4" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item, index) => {
            const Icon = item.icon;
            const active = isActive(item);
            return (
              <div key={item.href}>
                {[0, 3, 5].includes(index) && (
                  <p className="px-3 pb-2 pt-6 text-[10px] font-bold uppercase tracking-[0.15em] text-ink-muted">
                    {index === 0 ? "Hiring" : index === 3 ? "Insights" : "Organization"}
                  </p>
                )}
              <Link
                aria-current={active ? "page" : undefined}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-brand-tint text-brand font-semibold ring-1 ring-inset ring-brand/15"
                    : "text-ink-secondary hover:bg-surface-subtle hover:text-ink"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? "text-brand" : "text-ink-muted"
                  }`}
                />
                {item.label}
              </Link>
              </div>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2 border-t border-hairline p-3">
        <Link
          href="/jobs"
          target="_blank"
          className="flex items-center justify-between rounded-md px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          <span>Public Job Board</span>
          <ExternalLink className="h-3.5 w-3.5 text-ink-muted" />
        </Link>
        <Link
          href="/demo"
          className="flex items-center justify-between rounded-md px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-subtle hover:text-ink"
        >
          <span>Interactive Demo</span>
          <ChevronRight className="h-3.5 w-3.5 text-ink-muted" />
        </Link>
        <div className="pt-1">
          <SignOutButton />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-canvas">
      {/* Desktop Left Rail */}
      <aside className="hidden w-60 shrink-0 border-r border-hairline bg-rail lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-scrim/75 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r border-hairline bg-surface shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3.5 rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-ink"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-hairline bg-rail/95 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex items-center justify-center rounded-md border border-hairline bg-surface p-1.5 text-ink-secondary hover:bg-surface-subtle hover:text-ink lg:hidden"
              aria-label="Open workspace menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs">
              {crumbs.map((c, idx) => (
                <div key={c.label} className={idx === 0 ? "hidden items-center gap-1.5 sm:flex" : "flex items-center gap-1.5"}>
                  {idx > 0 && (
                    <ChevronRight className="hidden h-3.5 w-3.5 text-ink-muted sm:block" />
                  )}
                  <Link
                    href={c.href}
                    className={
                      idx === crumbs.length - 1
                        ? "font-semibold text-ink"
                        : "text-ink-muted hover:text-ink"
                    }
                  >
                    {c.label}
                  </Link>
                </div>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/dashboard/jobs/new"
              className="inline-flex items-center gap-1.5 rounded-md bg-brand px-3 py-1.5 text-xs font-medium text-on-brand transition-colors hover:bg-brand-hover whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              New Role
            </Link>
          </div>
        </header>

        <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-8">
          {children}
        </div>
      </div>
    </div>
  );
}

export function DashboardSidebarShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen w-full bg-canvas">
          <div className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
            {children}
          </div>
        </div>
      }
    >
      <DashboardSidebarShellInner>{children}</DashboardSidebarShellInner>
    </Suspense>
  );
}
