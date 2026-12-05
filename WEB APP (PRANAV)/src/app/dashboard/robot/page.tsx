import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/shell";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import { RobotControl } from "@/components/dashboard/robot-control";

export const metadata: Metadata = { title: "Robot control" };

export default function RobotPage() {
  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <PageHeader title="Robot control" />
      <LenisPanel contentClassName="pb-6">
        <RobotControl />
      </LenisPanel>
    </div>
  );
}
