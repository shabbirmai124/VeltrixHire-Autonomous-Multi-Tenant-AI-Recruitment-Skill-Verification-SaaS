import { WorkspaceInvitations } from "@/components/WorkspaceInvitations";
import type { ReactNode } from "react";
import { DashboardSidebarShell } from "@/components/DashboardSidebarShell";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <DashboardSidebarShell><WorkspaceInvitations />{children}</DashboardSidebarShell>;
}
