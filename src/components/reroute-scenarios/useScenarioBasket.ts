"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { ScenarioBasketItem } from "@/lib/rerouteScenarios";

// The reroute scenarios that wait to be simulated together. Kept for the browser tab, so that a reload does not lose them.

interface ScenarioBasketState {
  items: ScenarioBasketItem[];
  /** Adds a scenario, or replaces the one the basket has with the same id. */
  put: (item: ScenarioBasketItem) => void;
  setWindow: (scenarioId: string, window: { start?: string; end?: string }) => void;
  toggle: (scenarioId: string) => void;
  setAllEnabled: (enabled: boolean) => void;
  remove: (scenarioId: string) => void;
  replaceAll: (items: ScenarioBasketItem[]) => void;
  clear: () => void;
}

export const useScenarioBasket = create<ScenarioBasketState>()(
  persist(
    (set) => ({
      items: [],
      put: (item) =>
        set((state) => ({
          items: state.items.some((other) => other.scenario_id === item.scenario_id)
            ? state.items.map((other) => (other.scenario_id === item.scenario_id ? item : other))
            : [...state.items, item],
        })),
      setWindow: (scenarioId, window) =>
        set((state) => ({ items: state.items.map((item) => (item.scenario_id === scenarioId ? { ...item, ...window } : item)) })),
      toggle: (scenarioId) =>
        set((state) => ({ items: state.items.map((item) => (item.scenario_id === scenarioId ? { ...item, enabled: !item.enabled } : item)) })),
      setAllEnabled: (enabled) => set((state) => ({ items: state.items.map((item) => ({ ...item, enabled })) })),
      remove: (scenarioId) => set((state) => ({ items: state.items.filter((item) => item.scenario_id !== scenarioId) })),
      replaceAll: (items) => set({ items }),
      clear: () => set({ items: [] }),
    }),
    { name: "reroute-scenario-basket", storage: createJSONStorage(() => sessionStorage), version: 1 },
  ),
);
