import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/shell";
import { IncidentTable } from "./incident-table";

export const metadata: Metadata = { title: "Incidents" };

export default function IncidentsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Incidents" />
      <div className="min-h-0 flex-1 overflow-auto p-6">
        <IncidentTable />
        <p className="mx-auto mt-4 max-w-[1200px] text-[13px] text-ink-3">Sample data. Real incidents will come from the robot and AI vision once they&apos;re connected.</p>
      </div>
    </div>
  );
}
