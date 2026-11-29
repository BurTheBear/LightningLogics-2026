"use client";

import { Lock } from "lucide-react";
import { useDemoUser } from "@/lib/demo-user";

/** Shows its children only to supervisors. Chefs see a short note instead. */
export function SupervisorOnly({ children, message }: { children: React.ReactNode; message: string }) {
  const { isSupervisor, user } = useDemoUser();
  if (isSupervisor) return <>{children}</>;
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-10 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-[#f1eee9] text-ink-2">
        <Lock className="size-4" />
      </span>
      <p className="max-w-[40ch] text-[15px] text-ink">{message}</p>
      <p className="text-[13.5px] text-ink-2">
        You&apos;re viewing as {user.firstName} ({user.role}). Switch to Dana from your avatar to see this page.
      </p>
    </div>
  );
}
