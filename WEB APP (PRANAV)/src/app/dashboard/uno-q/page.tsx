import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/shell";
import { UnoQStudio } from "@/components/dashboard/uno-q-studio";

export const metadata: Metadata = { title: "Arduino UNO Q AI Studio" };

export default function UnoQPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Arduino UNO Q AI Studio" />
      <div className="min-h-0 flex-1 overflow-hidden">
        <UnoQStudio />
      </div>
    </div>
  );
}
