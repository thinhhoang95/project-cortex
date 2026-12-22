"use client";

import { useMemo } from "react";

import StoreSolution from "@/components/solutions/StoreSolution";
import { useSimStore } from "@/components/useSimStore";
import { delayedFlights } from "@/lib/regulationEffect";
import { committedRegulations } from "@/lib/regulationStateCommit";
import { solutionsApi } from "@/lib/solutions";

/** Stores a simulated regulation plan as a network solution, with the traffic it was simulated on. */
export default function SaveRegulationSolution({ delays }: { delays: Record<string, number> | null | undefined }) {
  const delayed = useMemo(() => delayedFlights(delays), [delays]);
  const regulations = useSimStore((state) => state.regulations);
  if (!Object.keys(delayed).length) return null;
  return (
    <StoreSolution
      build={() => solutionsApi.build(null, { methodology: "simulated", delays_min: delayed, regulations: committedRegulations(regulations) }, "")}
    >
      Store this plan as a network solution: together with the regulations applied so far and, when the server works on a draft, its rule changes and reroutes.
    </StoreSolution>
  );
}
