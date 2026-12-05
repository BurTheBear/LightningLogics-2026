import type { Metadata } from "next";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import { PageHeader } from "@/components/dashboard/shell";
import { SettingsPanel } from "@/components/dashboard/settings-panel";

export const metadata: Metadata = { title: "Robot settings" };

export default function SettingsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Robot settings" />
      <LenisPanel>
        <SettingsPanel />
      </LenisPanel>
    </div>
  );
}
