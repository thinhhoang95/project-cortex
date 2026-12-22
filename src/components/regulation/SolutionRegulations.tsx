"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { BUTTON, MUTED, PRIMARY, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import { usePendingSolution } from "@/components/solutions/usePendingSolution";
import { useSimStore } from "@/components/useSimStore";
import { commitResourceStateHistory } from "@/lib/resourceContextClient";
import { refreshResourceStateFromServer } from "@/lib/resourceStateSync";
import { useServerTraffic } from "@/lib/serverTraffic";
import { planOfSolution, solutionsApi, type SolutionRegulations as Regulations } from "@/lib/solutions";

type Props = {
  /** Asks for another traffic of the server (null: the filed one), with the checks of the traffic panel. */
  onTraffic: (plan: string | null) => void;
  /** The traffic is being switched. */
  busy: boolean;
};

/** The regulations of a network solution that the user wants to go on from: into the plan, or applied as they are. */
export default function SolutionRegulations({ onTraffic, busy }: Props) {
  const { date, solution, clear } = usePendingSolution();
  const resourceDate = useSimStore((state) => state.resourceDate);
  const stateId = useSimStore((state) => state.resourceStateSelectedId);
  const applied = useSimStore((state) => Math.max(0, state.resourceStateStates.length - 1));
  const inPlan = useSimStore((state) => state.regulations.length);
  const traffic = useServerTraffic((state) => state.plan);
  const [found, setFound] = useState<Regulations | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const wanted = date === resourceDate ? solution : null;

  useEffect(() => {
    setFound(null);
    setError(null);
    if (!wanted) return;
    const abort = new AbortController();
    solutionsApi
      .regulations(wanted, abort.signal)
      .then(setFound)
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [wanted, traffic, stateId]); // which flights can be regulated depends on the traffic as it is now

  const plan = useMemo(() => (found ? planOfSolution(found, { resourceDate, resourceStateId: stateId }) : null), [found, resourceDate, stateId]);
  if (!wanted) return null;

  const delays = Object.values(found?.delays_min ?? {});
  const total = delays.reduce((sum, minutes) => sum + minutes, 0);
  const put = () => {
    if (!plan) return;
    useSimStore.setState({ regulations: plan.regulations, regulationSimulationResult: null });
    clear();
  };
  const apply = async () => {
    if (!found || !stateId) return;
    setApplying(true);
    setError(null);
    try {
      await commitResourceStateHistory({
        parent_state_id: stateId,
        label: found.label,
        metadata: { source: "network_solution", solution: found.solution, regulations: found.regulations.map(({ not_there: _left, ...row }, i) => ({ order: i + 1, ...row })) },
        delays_min: found.delays_min,
      });
      await refreshResourceStateFromServer({
        expectedResourceDate: resourceDate,
        onOutOfSync: () => undefined,
        syncResourceState: useSimStore.getState().syncResourceState,
      });
      clear();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setApplying(false);
    }
  };

  return (
    <section className="space-y-2 rounded-lg border border-cyan-300/40 bg-cyan-500/10 p-3" aria-label="Regulations of a network solution">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 break-words font-medium">{found ? `Regulations of ${found.label}` : "Regulations of a network solution"}</p>
        <button type="button" onClick={clear} className="text-white/70 hover:text-white" aria-label="Do not load this solution">
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      {!found && !error && <Waiting>Reading the solution…</Waiting>}
      {error && <Problem>{error}</Problem>}
      {found && plan && (
        <>
          <p className={`text-xs ${MUTED}`}>
            {found.regulations.length > 0 ? `${found.regulations.length} regulations, ` : ""}
            {delays.length.toLocaleString("en-US")} delayed flights, {total.toLocaleString("en-US")} min.
          </p>
          {found.why_not ? (
            <Problem>{`It cannot be loaded: ${found.why_not}.`}</Problem>
          ) : traffic !== found.plan ? (
            <>
              <p>It was made for {found.plan ? "the planner routes of its draft" : "the filed traffic"}. The server works on another traffic now.</p>
              <button type="button" className={PRIMARY} disabled={busy} onClick={() => onTraffic(found.plan)}>
                Switch the traffic
              </button>
            </>
          ) : (
            <>
              {applied > 0 && (
                <p>
                  {applied} regulation step{applied === 1 ? " is" : "s are"} applied already. This solution would come on top.
                </p>
              )}
              <button type="button" className={`${PRIMARY} w-full`} disabled={busy || applying || !stateId} onClick={() => void apply()}>
                {applying ? "Applying…" : "Apply its delays as they are"}
              </button>
              <p className={`text-xs ${MUTED}`}>Demand and hotspots then show the solution, and you can regulate further on top.</p>
              {plan.regulations.length > 0 ? (
                <>
                  <button type="button" className={`${BUTTON} w-full`} disabled={busy || applying || !stateId} onClick={put}>
                    Put {plan.regulations.length} regulations in the plan
                  </button>
                  <p className={`text-xs ${MUTED}`}>
                    To see each one, change it and simulate again. The page works out the delays anew, so the total will differ from the solution.
                    {inPlan > 0 && ` The ${inPlan} in the plan now will be replaced.`}
                  </p>
                  {plan.notes.map((note) => (
                    <p key={note} className="text-xs text-amber-200">
                      {note}
                    </p>
                  ))}
                </>
              ) : (
                <p className={`text-xs ${MUTED}`}>This solution delays flights one by one, without volumes and rates, so there is nothing to put in the plan.</p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
