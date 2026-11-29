import type { Metadata } from "next";
import { PageHeader } from "@/components/dashboard/shell";
import { AiCheck } from "./ai-check";

export const metadata: Metadata = { title: "AI safety check" };

// Not in the nav on purpose: a tool for the team to test Pyro's free AI
// before a demo. Open /dashboard/ai-check in Chrome or Edge on a laptop.
export default function AiCheckPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="AI safety check" />
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <AiCheck />
      </div>
    </div>
  );
}
