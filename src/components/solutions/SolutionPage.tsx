"use client";

import { useEffect, useMemo, useState } from "react";

import { DemandEffect } from "@/components/plan-day/TvDemandEffect";
import { MUTED, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import ContinueFrom from "@/components/solutions/ContinueFrom";
import SolutionResultView from "@/components/solutions/SolutionResultView";
import type { Trajectory } from "@/lib/models";
import type { TvEffect } from "@/lib/planDay";
import { partsText, solutionsApi, trafficText, type SolutionResult } from "@/lib/solutions";

/** One stored solution, loaded and shown in the shared view. */
export default function SolutionPage({ solution }: { solution: string }) {
  const [found, setFound] = useState<{ result: SolutionResult; demand: TvEffect; tracks: { before: Trajectory[]; after: Trajectory[] } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setFound(null);
    setError(null);
    Promise.all([solutionsApi.result(solution, abort.signal), solutionsApi.demand(solution, abort.signal), solutionsApi.tracks(solution, abort.signal)])
      .then(([result, demand, tracks]) => setFound({ result, demand, tracks }))
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [attempt, solution]);
  const callsigns = useMemo(() => new Map((found?.result.flights ?? []).filter((f) => f.callsign).map((f) => [f.flight_id, f.callsign])), [found]);
  if (error) return <Problem onRetry={() => setAttempt((n) => n + 1)}>{error}</Problem>;
  if (!found) return <p className="text-sm"><Waiting>Loading the solution…</Waiting></p>;
  const { result, demand, tracks } = found;
  return (
    <div className="space-y-4">
      <header>
        <h3 className="break-words text-lg font-semibold">{result.record.label}</h3>
        <p className={`text-xs ${MUTED}`}>
          {partsText(result.record.parts)} on the {trafficText(result.record.traffic)} of {result.meta.traffic_day}. Before is that traffic without any of them.
        </p>
      </header>
      <ContinueFrom result={result} />
      <SolutionResultView
        key={solution}
        result={{ ...result, meta: { ...result.meta, plan: result.meta.plan ?? solution } }}
        summary={result.summary}
        complexityMissing={result.has_complexity ? null : (result.complexity_missing ?? "The sectors were not counted.")}
        routes={tracks}
        regulationDelays={result.regulation_delays}
        callsigns={callsigns}
        demand={<DemandEffect effect={demand} what="the measures" note="Demand is the entries per hour, before and after all parts of the solution." />}
      />
    </div>
  );
}
