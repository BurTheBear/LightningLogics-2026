"use client";

import { createContext, useContext } from "react";
import { demoUsers, type DemoUser } from "@/lib/demo-data";

// One account for everything (see demoUsers in demo-data.ts). No sign-in, no switching.
const account = demoUsers[0];

type DemoUserValue = {
  user: DemoUser;
  users: DemoUser[];
  setUser: (id: string) => void;
  isSupervisor: boolean;
};

const value: DemoUserValue = { user: account, users: [account], setUser: () => {}, isSupervisor: true };
const DemoUserContext = createContext<DemoUserValue>(value);

export function DemoUserProvider({ children }: { children: React.ReactNode }) {
  return <DemoUserContext.Provider value={value}>{children}</DemoUserContext.Provider>;
}

export function useDemoUser() {
  return useContext(DemoUserContext);
}
