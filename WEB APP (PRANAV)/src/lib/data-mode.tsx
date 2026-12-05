"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";

export type DataMode = "live" | "sample";

const STORAGE_KEY = "pyro.dashboard.data_mode";
const CHANGE_EVENT = "pyro-data-mode-change";

let memoryMode: DataMode | null = null;

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

function readSaved(): DataMode {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "live" || saved === "sample") return saved;
  } catch {
    // ignore storage errors
  }
  return memoryMode ?? "live";
}

const readServer = (): DataMode => "live";

type DataModeApi = {
  dataMode: DataMode;
  setDataMode: (mode: DataMode) => void;
};

const Ctx = createContext<DataModeApi>({
  dataMode: "live",
  setDataMode: () => {},
});

export function DataModeProvider({ children }: { children: React.ReactNode }) {
  const dataMode = useSyncExternalStore(subscribe, readSaved, readServer);

  const setDataMode = useCallback((mode: DataMode) => {
    memoryMode = mode;
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return <Ctx.Provider value={{ dataMode, setDataMode }}>{children}</Ctx.Provider>;
}

export function useDataMode() {
  return useContext(Ctx);
}
