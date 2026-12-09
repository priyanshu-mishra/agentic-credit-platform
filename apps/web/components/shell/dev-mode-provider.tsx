"use client";

import * as React from "react";

export type DevModeContextValue = {
  devMode: boolean;
  toggleDevMode: () => void;
  onboardingOpen: boolean;
  setOnboardingOpen: (v: boolean) => void;
  modelHint: string;
  setModelHint: (m: string) => void;
  ragChunkSize: number;
  setRagChunkSize: (n: number) => void;
  ragTopK: number;
  setRagTopK: (n: number) => void;
};

const STORAGE_KEY = "aegis.devMode";
const STORAGE_EVENT = "aegis:devMode-change";
const DEFAULT_MODEL_HINT = "gemini-3.5-flash-lite";
const DEFAULT_RAG_CHUNK_SIZE = 600;
const DEFAULT_RAG_TOP_K = 5;

const noop = () => {};

const DevModeContext = React.createContext<DevModeContextValue>({
  devMode: false,
  toggleDevMode: noop,
  onboardingOpen: false,
  setOnboardingOpen: noop,
  modelHint: DEFAULT_MODEL_HINT,
  setModelHint: noop,
  ragChunkSize: DEFAULT_RAG_CHUNK_SIZE,
  setRagChunkSize: noop,
  ragTopK: DEFAULT_RAG_TOP_K,
  setRagTopK: noop,
});

function readStoredDevMode(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeDevMode(onStoreChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === STORAGE_KEY) onStoreChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(STORAGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(STORAGE_EVENT, onStoreChange);
  };
}

export function DevModeProvider({ children }: { children: React.ReactNode }) {
  const devMode = React.useSyncExternalStore(subscribeDevMode, readStoredDevMode, () => false);
  const [onboardingOpen, setOnboardingOpen] = React.useState(false);
  const [modelHint, setModelHint] = React.useState(DEFAULT_MODEL_HINT);
  const [ragChunkSize, setRagChunkSize] = React.useState(DEFAULT_RAG_CHUNK_SIZE);
  const [ragTopK, setRagTopK] = React.useState(DEFAULT_RAG_TOP_K);

  const toggleDevMode = React.useCallback(() => {
    const next = !readStoredDevMode();
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage write errors in restricted browsing contexts.
    }
    window.dispatchEvent(new Event(STORAGE_EVENT));
  }, []);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        toggleDevMode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleDevMode]);

  const value = React.useMemo<DevModeContextValue>(
    () => ({
      devMode,
      toggleDevMode,
      onboardingOpen,
      setOnboardingOpen,
      modelHint,
      setModelHint,
      ragChunkSize,
      setRagChunkSize,
      ragTopK,
      setRagTopK,
    }),
    [devMode, toggleDevMode, onboardingOpen, modelHint, ragChunkSize, ragTopK],
  );

  return <DevModeContext.Provider value={value}>{children}</DevModeContext.Provider>;
}

export function useDevMode(): DevModeContextValue {
  return React.useContext(DevModeContext);
}
