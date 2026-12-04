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
      </div>
    </div>
  );
}
