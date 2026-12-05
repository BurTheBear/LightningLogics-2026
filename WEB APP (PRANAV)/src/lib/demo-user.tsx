"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import { demoUsers, type DemoUser } from "@/lib/demo-data";

// Which demo person you are in the dashboard. No real sign-in:
// the choice is saved in localStorage and read with useSyncExternalStore.

const STORAGE_KEY = "pyro-demo-user";
const fallback = demoUsers.find((u) => u.id === "guest") ?? demoUsers[0]; // Default to Guest mode

type DemoUserValue = {
  user: DemoUser;
  users: DemoUser[];
  setUser: (id: string) => void;
  isSupervisor: boolean;
};

const DemoUserContext = createContext<DemoUserValue | null>(null);

const CHANGE_EVENT = "pyro-demo-user-change";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange); // other tabs
  window.addEventListener(CHANGE_EVENT, onChange); // this tab
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}
let memoryUserId: string | null = null;

function readSaved() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) ?? memoryUserId ?? fallback.id;
  } catch {
    return memoryUserId ?? fallback.id;
  }
}
const readServer = () => fallback.id; // static HTML is always built as Guest

export function DemoUserProvider({ children }: { children: React.ReactNode }) {
  const userId = useSyncExternalStore(subscribe, readSaved, readServer);

  const setUser = useCallback((id: string) => {
    if (!demoUsers.some((u) => u.id === id)) return;
    memoryUserId = id;
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      // private mode / blocked storage: still switch in-memory
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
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
