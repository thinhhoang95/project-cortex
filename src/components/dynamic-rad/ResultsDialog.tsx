"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

import ModalDialog from "@/components/ModalDialog";
import type { ShowMeasure } from "@/components/dynamic-rad/ResultRoutes";
import { Problem, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import SolutionResultView, { type SolutionTab } from "@/components/solutions/SolutionResultView";
import StoreSolution from "@/components/solutions/StoreSolution";
import { EDIT_LABELS, type ResultPayload } from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";
import { solutionsApi, type SolutionSummary } from "@/lib/solutions";

type Props = {
  open: boolean;
  onClose: () => void;
  result: ResultPayload | null;
  error: string | null;
  onRetry: () => void;
  /** The routes that the edits replaced, and the ones they gave. */
  routes: { before: Trajectory[]; after: Trajectory[] };
  callsigns: Map<string, string>;
  onShowFlight: (flightId: string) => void;
  onShowMeasure: ShowMeasure;
  /** What was computed, when it is not rule edits: `title` e.g. "Effect of the scenarios", `what` names them one by one. */
  title?: string;
  what?: string;
  /** The demand of the traffic volumes, before and after (`TvDemandEffect`). */
  volumes?: ReactNode;
};

/** What an edit did, in the view that all solutions share (`SolutionResultView`). */
export default function ResultsDialog({ open, onClose, result, error, onRetry, routes, callsigns, onShowFlight, onShowMeasure, title = "Effect of the edits", what, volumes }: Props) {
  const meta = result?.meta;
  const plan = open && result ? result.meta.plan : null;
  const [found, setFound] = useState<{ plan: string; demand_ready: boolean; summary: SolutionSummary } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!plan) return;
    const abort = new AbortController();
    setFailed(null);
    solutionsApi
      .draft(plan, abort.signal)
      .then(setFound)
      .catch((reason) => {
        if (!abort.signal.aborted) setFailed(errorText(reason));
      });
    return () => abort.abort();
  }, [attempt, plan]);
  const summary = found?.plan === plan ? found : null;
  // the demand may have been compared under its own tab since the figures were added up
  const waits = summary !== null && !summary.demand_ready;
  const onTab = useCallback(
    (tab: SolutionTab) => {
      if (waits && (tab === "overview" || tab === "breakdown")) setAttempt((n) => n + 1);
    },
    [waits],
  );
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={meta?.label ? `${title}: ${meta.label}` : title}
      description={
        meta &&
        `${what ?? meta.edits.map((edit) => `${edit.rule_id} (${EDIT_LABELS[edit.op].toLowerCase()})`).join(", ")}. Compared with the base plan for the traffic of ${meta.traffic_day}.`
      }
      width="w-[min(1560px,97vw)]"
      height="h-[94vh]"
    >
      <div className="space-y-4 p-6">
        {error && <Problem onRetry={onRetry}>{error}</Problem>}
        {!result && !error && (
          <p className="text-sm">
            <Waiting>Loading the comparison…</Waiting>
          </p>
        )}
        {meta && (
          <StoreSolution key={`store ${meta.plan}`} build={() => solutionsApi.build(meta.plan, null, meta.label)}>
            Store this draft as a network solution, or go on with it on the Reroute or Regulation page and store the whole there.
          </StoreSolution>
        )}
        {result && (
          <SolutionResultView
            key={result.meta.plan}
            result={result}
            summary={summary?.summary ?? null}
            summaryError={failed}
            onSummaryRetry={() => setAttempt((n) => n + 1)}
            demandReady={summary?.demand_ready ?? true}
            routes={routes}
            callsigns={callsigns}
            onShowFlight={onShowFlight}
            onShowMeasure={onShowMeasure}
            demand={volumes}
            onTab={onTab}
          />
        )}
      </div>
    </ModalDialog>
  );
}
