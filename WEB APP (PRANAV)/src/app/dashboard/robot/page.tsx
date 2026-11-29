import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/shell";
import { RobotControl } from "@/components/dashboard/robot-control";
import { RobotModePill } from "@/components/dashboard/robot-estop";

export const metadata: Metadata = { title: "Robot control" };

export default function RobotPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Robot control">
        <RobotModePill />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <RobotControl />
      </div>
    </div>
  );
}
