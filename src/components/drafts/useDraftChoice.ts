"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// The draft that the user is studying. Every page that works on planner routes (Dynamic RAD, Reroute Scenarios) shows
// this one, so going from one page to the other stays on the same draft. Kept in the browser, also over a restart: a
// draft that no longer exists gives way to the default of the day.

interface DraftChoiceState {
  /** Traffic day of the choice. */
  date: string | null;
  plan: string | null;
  choose: (date: string, plan: string | null) => void;
  /** After the list of the day arrived: keeps the choice when it is a plan of this day, else takes `fallback`. */
  settle: (date: string, plans: string[], fallback: string | null) => void;
}

/** What a page does with the list of the day: the draft under study stays, or the default of the day takes its place. */
export function settleDraft(status: { date: string; default_plan: string | null; plans: { plan: string }[] }): void {
  useDraftChoice.getState().settle(status.date, status.plans.map((item) => item.plan), status.default_plan);
}

export const useDraftChoice = create<DraftChoiceState>()(
  persist(
    (set, get) => ({
      date: null,
      plan: null,
      choose: (date, plan) => set({ date, plan }),
      settle: (date, plans, fallback) => {
        const { date: chosenDate, plan } = get();
        if (chosenDate === date && plan && plans.includes(plan)) return;
        set({ date, plan: fallback });
      },
    }),
    { name: "draft-choice", storage: createJSONStorage(() => localStorage), version: 1 },
  ),
);
