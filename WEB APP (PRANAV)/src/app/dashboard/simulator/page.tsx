import type { Metadata } from "next";
import { LiquidGlassPill } from "@/components/dashboard/liquid-glass";
import { PageHeader } from "@/components/dashboard/shell";
import { SimulatorEmbed } from "@/components/dashboard/simulator-embed";

export const metadata: Metadata = {
  title: "Physics Simulator",
  description:
    "Interactive PyroBot 3D CAD, XPBD yellow AEGIS-DRAG passive fire-sweep physics simulator, and FNK0041 + Arduino UNO Q hardware verification.",
};

export default function SimulatorPage() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader title="Physics Simulator">
        <LiquidGlassPill tone="ember" size="xs" dot className="hidden sm:inline-flex">
          AEGIS-DRAG · XPBD + Rigid Body
        </LiquidGlassPill>
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 sm:px-4 sm:py-3.5">
        <SimulatorEmbed />
      </div>
    </div>
  );
}
