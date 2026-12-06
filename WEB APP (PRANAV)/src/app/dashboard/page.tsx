import type { Metadata } from "next";
import { AssistantChat } from "@/components/dashboard/assistant-chat";

export const metadata: Metadata = {
  title: "Assistant",
  description: "PyroBot AI kitchen safety assistant with live Arduino UNO Q telemetry, voice control, and local Qwen3 chat.",
};

export default function AssistantPage() {
  return <AssistantChat />;
}
