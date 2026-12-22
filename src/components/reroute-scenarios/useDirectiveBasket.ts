"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { DirectiveBasketItem } from "@/lib/directives";
import type { RuleEdit } from "@/lib/dynamicRad";

// The free reroute directives in the reroute basket. They come from a solution or a draft. Kept for the browser tab.

interface DirectiveBasketState {
  items: DirectiveBasketItem[];
  change: (id: string, edit: RuleEdit) => void;
  toggle: (id: string) => void;
  setAllEnabled: (enabled: boolean) => void;
  remove: (id: string) => void;
  replaceAll: (items: DirectiveBasketItem[]) => void;
  clear: () => void;
}

export const useDirectiveBasket = create<DirectiveBasketState>()(
  persist(
    (set) => ({
      items: [],
      change: (id, edit) => set((state) => ({ items: state.items.map((item) => (item.id === id ? { ...item, edit } : item)) })),
      toggle: (id) => set((state) => ({ items: state.items.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item)) })),
      setAllEnabled: (enabled) => set((state) => ({ items: state.items.map((item) => ({ ...item, enabled })) })),
      remove: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
      replaceAll: (items) => set({ items }),
      clear: () => set({ items: [] }),
    }),
    { name: "directive-basket", storage: createJSONStorage(() => sessionStorage), version: 1 },
  ),
);
