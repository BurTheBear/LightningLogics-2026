import type { Metadata } from "next";
import { LenisPanel } from "@/components/dashboard/lenis-panel";
import { PageHeader } from "@/components/dashboard/shell";
import { UnoQStudio } from "@/components/dashboard/uno-q-studio";

export const metadata: Metadata = { title: "Arduino UNO Q AI Studio" };

export default function UnoQPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Arduino UNO Q AI Studio" />
      <LenisPanel>
        <UnoQStudio />
      </LenisPanel>
    </div>
  );
}
