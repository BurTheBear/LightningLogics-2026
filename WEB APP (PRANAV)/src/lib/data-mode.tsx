"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export type DataMode = "live" | "sample";

const STORAGE_KEY = "pyro.dashboard.data_mode";

type DataModeApi = {
  dataMode: DataMode;
  setDataMode: (mode: DataMode) => void;
};

const Ctx = createContext<DataModeApi>({
  dataMode: "live",
  setDataMode: () => {},
});

export function DataModeProvider({ children }: { children: React.ReactNode }) {
  const [dataMode, setDataModeState] = useState<DataMode>("live");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "live" || saved === "sample") {
        queueMicrotask(() => setDataModeState(saved));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setDataMode = useCallback((mode: DataMode) => {
    setDataModeState(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }, []);

  return <Ctx.Provider value={{ dataMode, setDataMode }}>{children}</Ctx.Provider>;
}

export function useDataMode() {
  return useContext(Ctx);
}
