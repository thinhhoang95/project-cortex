"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { nextWindow, type ScenarioBasketItem, type TimeWindow } from "@/lib/rerouteScenarios";

// The reroute scenarios that wait to be simulated together. Kept for the browser tab, so that a reload does not lose them.

interface ScenarioBasketState {
  items: ScenarioBasketItem[];
  /** Adds a scenario, or replaces the one the basket has with the same id. */
  put: (item: ScenarioBasketItem) => void;
  setWindow: (scenarioId: string, index: number, window: Partial<TimeWindow>) => void;
  addWindow: (scenarioId: string) => void;
  removeWindow: (scenarioId: string, index: number) => void;
  toggle: (scenarioId: string) => void;
  setAllEnabled: (enabled: boolean) => void;
  remove: (scenarioId: string) => void;
  replaceAll: (items: ScenarioBasketItem[]) => void;
  clear: () => void;
}

function withWindows(items: ScenarioBasketItem[], scenarioId: string, change: (windows: TimeWindow[]) => TimeWindow[]): ScenarioBasketItem[] {
  return items.map((item) => (item.scenario_id === scenarioId ? { ...item, windows: change(item.windows) } : item));
}

/** A basket kept by version 1, when a scenario had one window (`start`, `end` on the item itself). */
function fromOneWindow(stored: unknown): { items: ScenarioBasketItem[] } {
  const items = (stored as { items?: (Omit<ScenarioBasketItem, "windows"> & TimeWindow)[] }).items ?? [];
  return { items: items.map(({ start, end, ...item }) => ({ ...item, windows: [{ start, end }] })) };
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
      setWindow: (scenarioId, index, window) =>
        set((state) => ({
          items: withWindows(state.items, scenarioId, (windows) => windows.map((old, at) => (at === index ? { ...old, ...window } : old))),
        })),
      addWindow: (scenarioId) => set((state) => ({ items: withWindows(state.items, scenarioId, (windows) => [...windows, nextWindow(windows)]) })),
      removeWindow: (scenarioId, index) =>
        set((state) => ({ items: withWindows(state.items, scenarioId, (windows) => windows.filter((_, at) => at !== index)) })),
      toggle: (scenarioId) =>
        set((state) => ({ items: state.items.map((item) => (item.scenario_id === scenarioId ? { ...item, enabled: !item.enabled } : item)) })),
      setAllEnabled: (enabled) => set((state) => ({ items: state.items.map((item) => ({ ...item, enabled })) })),
      remove: (scenarioId) => set((state) => ({ items: state.items.filter((item) => item.scenario_id !== scenarioId) })),
      replaceAll: (items) => set({ items }),
      clear: () => set({ items: [] }),
    }),
    { name: "reroute-scenario-basket", storage: createJSONStorage(() => sessionStorage), version: 2, migrate: fromOneWindow },
  ),
);
