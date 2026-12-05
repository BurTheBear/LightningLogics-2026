import type { Metadata } from "next";
import Link from "next/link";
import { Cpu, Gamepad2 } from "lucide-react";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import { PageHeader } from "@/components/dashboard/shell";
import { IncidentTable } from "./incident-table";

export const metadata: Metadata = { title: "Incidents" };

export default function IncidentsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Incidents">
        <Link
          href="/dashboard/robot"
          aria-label="Open Robot control"
          className="lg-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hover:text-ink"
        >
          <Gamepad2 className="size-3.5 text-brand" strokeWidth={2} aria-hidden="true" />
          <span className="hidden sm:inline">Robot control</span>
        </Link>
        <Link
          href="/dashboard/uno-q"
          aria-label="Open UNO Q Studio"
          className="lg-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-medium text-ink-2 hover:text-ink"
        >
          <Cpu className="size-3.5 text-ember" strokeWidth={2} aria-hidden="true" />
          <span className="hidden sm:inline">UNO Q Studio</span>
        </Link>
      </PageHeader>
      <LenisPanel contentClassName="p-5 pb-10 sm:p-6 sm:pb-12">
        <IncidentTable />
      </LenisPanel>
    </div>
  );
}

