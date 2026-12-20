"use client";

import { useCallback, useEffect, useState } from "react";

import { errorText, isActive, useRadJob } from "@/components/dynamic-rad/useRadJob";
import { useSimStore } from "@/components/useSimStore";
import type { RadJob } from "@/lib/dynamicRad";
import { planDayApi, planDayWork, type PlanDayStatus } from "@/lib/planDay";
import { useTrafficSourceStore } from "@/lib/trafficSource";
import { clearTvApiCache } from "@/lib/tvApiCache";

export interface PlanDay {
  plan: string | null;
  status: PlanDayStatus | null;
  /** The panels read the routes of `plan`. */
  ready: boolean;
  job: RadJob<{ plan: string }> | null;
  running: boolean;
  error: string | null;
  start: () => void;
  retry: () => void;
}

/** What the panels keep of one traffic must not be shown for another. */
function forgetTraffic() {
  useSimStore.setState({ hotspots: [], rawHotspots: [], hotspotsMetadata: null, hotspotsLoading: false });
  clearTvApiCache();
}

function forgetSelection() {
  const sim = useSimStore.getState();
  sim.clearSelectedTrafficVolumes();
  sim.setSelectedCollapsedSector(null);
}

/**
 * Makes the airspace panels of the page read the planner routes of `plan` (`lib/trafficSource`) as soon as the backend
 * has its day, and gives what is needed to have the day made. A short job (the rerouted flights of a plan with edits)
 * starts by itself; a long one (the base plan) waits for `start`. Leaving the page gives the panels back to the filed
 * traffic.
 */
export function usePlanDay(plan: string | null): PlanDay {
  const [status, setStatus] = useState<PlanDayStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const job = useRadJob<{ plan: string }>((ended) => {
    if (ended.status === "done") setAttempt((n) => n + 1);
  });
  const { adopt, start: startJob, reset } = job;

  useEffect(() => {
    setStatus(null);
    setError(null);
    reset();
  }, [plan, reset]);

  useEffect(() => {
    if (!plan) return;
    const abort = new AbortController();
    planDayApi
      .status(plan, abort.signal)
      .then((next) => {
        setStatus(next);
        setError(null);
        if (next.ready) return;
        if (next.job) adopt(next.job);
        else if (planDayWork(next).short) void startJob(() => planDayApi.prepare(plan));
      })
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [adopt, attempt, plan, startJob]);

  const ready = !!plan && status?.plan === plan && status.ready;

  // the traffic of the panels: this plan when its day is there, else nothing of these panels is asked
  const source = ready ? plan : null;
  useEffect(() => {
    forgetTraffic();
    useTrafficSourceStore.getState().setPlan(source);
    return () => {
      useTrafficSourceStore.getState().setPlan(null);
      forgetTraffic();
    };
  }, [source]);
  // the selected volume stays when the plan changes (before and after can be compared), and goes with the page
  useEffect(() => {
    forgetSelection();
    useSimStore.getState().setAirspaceDisplayMode("tv"); // traffic volumes first; the view options switch to sectors
    return forgetSelection;
  }, []);

  const start = useCallback(() => {
    if (plan) void startJob(() => planDayApi.prepare(plan));
  }, [plan, startJob]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return {
    plan,
    status,
    ready,
    job: job.job,
    running: isActive(job.job),
    error: error ?? job.error ?? (job.job?.status === "failed" ? (job.job.error ?? "Preparing the traffic volumes failed.") : null),
    start,
    retry,
  };
}
