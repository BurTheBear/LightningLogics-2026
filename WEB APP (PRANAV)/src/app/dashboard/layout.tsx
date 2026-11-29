import type { Metadata } from "next";
import { DashboardShell } from "@/components/dashboard/shell";
import { DemoUserProvider } from "@/lib/demo-user";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · PyroBot" } };

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <DemoUserProvider>
      <DashboardShell>{children}</DashboardShell>
    </DemoUserProvider>
  );
}
