"use client";

import { Clock, Layers, Plane, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import ResultSectors from "@/components/dynamic-rad/ResultSectors";
import { IconText, JobProgress, MUTED, Notes, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { errorText, isActive, useRadJob } from "@/components/dynamic-rad/useRadJob";
import { useSimStore } from "@/components/useSimStore";
import { formatCount, type ResultPayload } from "@/lib/dynamicRad";
import { delayedFlights, delaysKey, regulationEffectApi, type ComplexityEffect } from "@/lib/regulationEffect";
import { useServerTraffic } from "@/lib/serverTraffic";

const TRIES = 3;

/**
 * What the delays of a simulated regulation do to the complexity of the sectors: the nine counts of every collapsed
 * sector, before and after, with the table and charts of the Dynamic RAD and Reroute Scenarios results. The counts are
 * made from planner routes, so they are there when the server works on the traffic of a draft.
 */
export default function RegulationComplexity({ delays }: { delays: Record<string, number> | null | undefined }) {
  const traffic = useServerTraffic();
  const stateId = useSimStore((state) => state.resourceStateSelectedId);
  const delayed = useMemo(() => delayedFlights(delays), [delays]);
  const key = useMemo(() => delaysKey(delayed), [delayed]);
  const [result, setResult] = useState<ComplexityEffect | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const job = useRadJob((ended) => {
    if (ended.status === "done") setAttempt((n) => n + 1);
  });
  const { adopt, reset } = job;

  useEffect(() => {
    setResult(null);
    setReason(null);
    setError(null);
    setAttempt(0);
    reset();
  }, [key, reset, stateId, traffic.plan]);

  useEffect(() => {
    if (!traffic.plan || !key) return;
    if (attempt >= TRIES) {
      setError("The counts were made but cannot be read. Try again.");
      return;
    }
    let stale = false;
    regulationEffectApi
      .complexity(delayed)
      .then((answer) => {
        if (stale) return;
        if ("reason" in answer) setReason(answer.reason);
        else if ("job" in answer) {
          if (answer.job) adopt(answer.job);
        } else setResult(answer);
      })
      .catch((cause) => {
        if (!stale) setError(errorText(cause));
      });
    return () => {
      stale = true;
    };
    // `delayed` changes with `key`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adopt, attempt, key, stateId, traffic.plan]);

  const failed = error || job.error || (job.job?.status === "failed" ? job.job.error || "The counts could not be made." : null);
  const delay = result?.meta.delay;
  return (
    <div>
      <div className="mb-2 text-sm uppercase tracking-wider text-gray-300">Airspace Complexity (Post vs Pre)</div>
      {!traffic.plan || reason ? (
        <p className={`rounded-xl border border-white/10 bg-white/5 p-4 text-sm ${MUTED}`}>
          {reason ??
            "The complexity counts of the sectors are made from planner routes. On the Regulation page, choose a draft under \u201cRegulate the traffic of\u201d to see what a regulation does to them."}
        </p>
      ) : !key ? (
        <p className={`rounded-xl border border-white/10 bg-white/5 p-4 text-sm ${MUTED}`}>No flight is delayed, so the counts stay as they are.</p>
      ) : failed ? (
        <Problem
          onRetry={() => {
            setError(null);
            reset();
            setAttempt((n) => (n >= TRIES ? 0 : n + 1));
          }}
        >
          {failed}
        </Problem>
      ) : result && delay ? (
        <div className="space-y-4">
          <p className={`text-xs ${MUTED}`}>
            The routes are those of the draft {traffic.label}: the delayed flights fly them later, nothing else moves. Before is the traffic
            {delay.flights_delayed_before
              ? ` with the regulations applied so far (${formatCount(delay.flights_delayed_before)} flights delayed)`
              : " of the draft without any regulation"}
            ; after adds this regulation plan.
          </p>
          <dl className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Tile icon={Plane} label="Flights delayed" value={formatCount(delay.flights)} note={result.meta.flights ? `of ${formatCount(result.meta.flights)} in the counts of the day` : ""} />
            <Tile icon={Clock} label="Delay in all" value={`${formatCount(Math.round(delay.total_min))} min`} note={`the longest is ${formatCount(Math.round(delay.max_min))} min`} />
            <Tile icon={Layers} label="Sectors with a change" value={formatCount(result.meta.sectors_with_a_change)} note={`of ${formatCount(result.meta.sectors_with_traffic)} with traffic`} />
          </dl>
          <Notes items={result.meta.warnings} />
          <ResultSectors key={`${result.meta.plan}|${key}`} result={result as unknown as ResultPayload} />
        </div>
      ) : (
        <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
          {isActive(job.job) && job.job ? <JobProgress job={job.job} /> : <Waiting>Counting the complexity before and after…</Waiting>}
        </div>
      )}
    </div>
  );
}

function Tile({ icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 px-4 py-3">
      <dt className={`text-xs ${MUTED}`}>
        <IconText icon={icon}>{label}</IconText>
      </dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      <dd className={`text-xs ${MUTED}`}>{note}</dd>
    </div>
  );
}
