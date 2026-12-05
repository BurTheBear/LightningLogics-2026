import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/shell";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import { RobotControl } from "@/components/dashboard/robot-control";

export const metadata: Metadata = { title: "Robot control" };

export default function RobotPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Robot control" />
      <LenisPanel>
        <RobotControl />
      </LenisPanel>
    </div>
  );
}
