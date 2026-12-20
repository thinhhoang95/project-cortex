"use client";

import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

type ExperimentalFeaturesState = {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
};

/** Browser-local "Experimental Features" flag of the Settings dialog. Off unless the user switches it on. */
export const useExperimentalFeaturesStore = create(
  persist<ExperimentalFeaturesState, [], [], Pick<ExperimentalFeaturesState, "enabled">>(
    (set) => ({
      enabled: false,
      setEnabled: (enabled) => set({ enabled: enabled === true }),
    }),
    {
      name: "cortex-experimental-features",
      version: 1,
      partialize: (state) => ({ enabled: state.enabled }),
      merge: (persisted, current) => ({
        ...current,
        enabled: (persisted as Partial<ExperimentalFeaturesState> | undefined)?.enabled === true,
      }),
    },
  ),
);

/**
 * The flag as the UI should read it. `ready` turns true after mount: the server render and the first client render
 * both see "off", so the markup matches before the saved value shows (no hydration warning, no early redirect).
 */
export function useExperimentalFeatures(): { enabled: boolean; ready: boolean } {
  const stored = useExperimentalFeaturesStore((state) => state.enabled);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return { enabled: ready && stored, ready };
}

/**
 * Pages that only exist while Experimental Features is on. The defaults are Dynamic RAD (/dynamic-rad), Reroute 2
 * (/reroute-scenarios) and Regulation Design (/regulations); everything below is the older or unfinished set.
 */
const EXPERIMENTAL_ROUTES = [
  "/predictions",
  "/predicted_count",
  "/rad-preview",
  "/complexity",
  "/reroute",
  "/flows",
  "/flow-evaluation",
  "/solution-comparison",
];

export function isExperimentalRoute(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return EXPERIMENTAL_ROUTES.some((route) => path === route || path.startsWith(`${route}/`));
}
