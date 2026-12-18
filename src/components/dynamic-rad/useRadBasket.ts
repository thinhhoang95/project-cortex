"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { BasketItem } from "@/lib/dynamicRad";

// The rule edits that wait to be computed. Kept for the browser tab, so that a reload does not lose them.

interface RadBasketState {
  items: BasketItem[];
  /** Adds an edit, or replaces the one the basket has for the same rule. */
  put: (item: BasketItem) => void;
  toggle: (key: string) => void;
  setAllEnabled: (enabled: boolean) => void;
  remove: (key: string) => void;
  replaceAll: (items: BasketItem[]) => void;
  clear: () => void;
}

export const useRadBasket = create<RadBasketState>()(
  persist(
    (set) => ({
      items: [],
      put: (item) =>
        set((state) => ({
          items: state.items.some((other) => other.key === item.key)
            ? state.items.map((other) => (other.key === item.key ? item : other))
            : [...state.items, item],
        })),
      toggle: (key) =>
        set((state) => ({
          items: state.items.map((item) => (item.key === key ? { ...item, enabled: !item.enabled } : item)),
        })),
      setAllEnabled: (enabled) => set((state) => ({ items: state.items.map((item) => ({ ...item, enabled })) })),
      remove: (key) => set((state) => ({ items: state.items.filter((item) => item.key !== key) })),
      replaceAll: (items) => set({ items }),
      clear: () => set({ items: [] }),
    }),
    { name: "dynamic-rad-basket", storage: createJSONStorage(() => sessionStorage), version: 1 },
  ),
);
