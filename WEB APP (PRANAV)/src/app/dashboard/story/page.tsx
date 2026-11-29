import type { Metadata } from "next";
import { PyroStory } from "@/components/dashboard/story/pyro-story";

export const metadata: Metadata = { title: "Story" };

export default function StoryPage() {
  return <PyroStory />;
}
