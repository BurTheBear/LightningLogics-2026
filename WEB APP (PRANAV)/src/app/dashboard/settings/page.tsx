import type { Metadata } from "next";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import { LiquidGlassPill } from "@/components/dashboard/liquid-glass";
import { PageHeader } from "@/components/dashboard/shell";
import { SettingsPanel } from "@/components/dashboard/settings-panel";

export const metadata: Metadata = { title: "Robot settings" };

export default function SettingsPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Robot settings">
        <LiquidGlassPill tone="ok" size="xs" dot className="hidden sm:inline-flex">
          AEGIS-DRAG armed
        </LiquidGlassPill>
      </PageHeader>
      <LenisPanel>
        <SettingsPanel />
      </LenisPanel>
    </div>
  );
}
