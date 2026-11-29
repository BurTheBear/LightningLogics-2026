"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { demoUsers, type DemoUser } from "@/lib/demo-data";

// Which demo person you are in the dashboard. No real sign-in:
// the choice lives in React state and is remembered in localStorage.

const STORAGE_KEY = "pyro-demo-user";
const fallback = demoUsers[0]; // Dana, the supervisor

type DemoUserValue = {
  user: DemoUser;
  users: DemoUser[];
  setUser: (id: string) => void;
  isSupervisor: boolean;
};

const DemoUserContext = createContext<DemoUserValue | null>(null);

export function DemoUserProvider({ children }: { children: React.ReactNode }) {
  // Always start as Dana so the static HTML matches the first render, then load the saved choice.
  const [userId, setUserId] = useState(fallback.id);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && demoUsers.some((u) => u.id === saved)) setUserId(saved);
  }, []);

  const setUser = useCallback((id: string) => {
    if (!demoUsers.some((u) => u.id === id)) return;
    setUserId(id);
    window.localStorage.setItem(STORAGE_KEY, id);
  }, []);

  const user = demoUsers.find((u) => u.id === userId) ?? fallback;

  return (
    <DemoUserContext.Provider value={{ user, users: demoUsers, setUser, isSupervisor: user.role === "Supervisor" }}>
      {children}
    </DemoUserContext.Provider>
  );
}

export function useDemoUser() {
  const value = useContext(DemoUserContext);
  if (!value) throw new Error("useDemoUser must be used inside <DemoUserProvider> (see src/app/dashboard/layout.tsx)");
  return value;
}
