import type { Metadata } from "next";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import { PageHeader } from "@/components/dashboard/shell";
import { IncidentTable } from "./incident-table";

export const metadata: Metadata = { title: "Incidents" };

export default function IncidentsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Incidents" />
      <LenisPanel contentClassName="p-6">
        <IncidentTable />
      </LenisPanel>
    </div>
  );
}
