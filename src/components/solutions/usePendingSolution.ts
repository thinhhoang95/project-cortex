"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

// A solution whose regulations wait to be taken up on the Regulation page. That page forgets everything when it opens and
// when its traffic is switched, so the wish is kept beside it, for the browser tab.

interface PendingSolutionState {
  date: string | null;
  solution: string | null;
  open: (date: string, solution: string) => void;
  clear: () => void;
}

export const usePendingSolution = create<PendingSolutionState>()(
  persist(
    (set) => ({
      date: null,
      solution: null,
      open: (date, solution) => set({ date, solution }),
      clear: () => set({ date: null, solution: null }),
    }),
    { name: "pending-solution", storage: createJSONStorage(() => sessionStorage), version: 1 },
  ),
);
