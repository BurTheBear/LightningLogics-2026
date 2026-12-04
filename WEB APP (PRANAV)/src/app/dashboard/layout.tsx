import type { Metadata } from "next";
import { DashboardShell } from "@/components/dashboard/shell";
import { DemoUserProvider } from "@/lib/demo-user";
import { RobotProvider } from "@/lib/robot";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · PyroBot" } };

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <DemoUserProvider>
      <RobotProvider>
        <DashboardShell>{children}</DashboardShell>
      </RobotProvider>
    </DemoUserProvider>
  );
}
