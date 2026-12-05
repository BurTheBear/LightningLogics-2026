import type { Metadata, Viewport } from "next";
import { DashboardShell } from "@/components/dashboard/shell";
import { DataModeProvider } from "@/lib/data-mode";
import { DemoUserProvider } from "@/lib/demo-user";
import { RobotProvider } from "@/lib/robot";

export const metadata: Metadata = { title: { default: "Dashboard", template: "%s · PyroBot" } };

export const viewport: Viewport = {
  themeColor: "#02070A",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <DemoUserProvider>
      <DataModeProvider>
        <RobotProvider>
          <DashboardShell>{children}</DashboardShell>
        </RobotProvider>
      </DataModeProvider>
    </DemoUserProvider>
  );
}
