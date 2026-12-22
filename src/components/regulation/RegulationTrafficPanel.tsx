"use client";

import { FolderCog, Route } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import Select from "@/components/Select";
import DraftsDialog from "@/components/drafts/DraftsDialog";
import { useDraftChoice } from "@/components/drafts/useDraftChoice";
import { BUTTON, IconText, JobProgress, MUTED, PANEL, PRIMARY, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { errorText, isActive, useRadJob } from "@/components/dynamic-rad/useRadJob";
import SolutionRegulations from "@/components/regulation/SolutionRegulations";
import { switchServerTraffic } from "@/components/regulation/switchServerTraffic";
import AppliedRegulations from "@/components/regulation/AppliedRegulations";
import { useSimStore } from "@/components/useSimStore";
import { draftsApi, type Draft } from "@/lib/drafts";
import { planDayApi, planDayWork, type PlanDayStatus } from "@/lib/planDay";
import { useServerTraffic } from "@/lib/serverTraffic";

const FILED = "";

function draftName(draft: Draft): string {
  return draft.label || draft.plan;
}

/**
 * Which traffic the regulations are made for: the filed traffic of the day, or the planner routes of a draft of the
 * Dynamic RAD and Reroute Scenarios pages. The choice is one for the whole server, so every other page shows that
 * traffic too until it is switched back.
 */
export default function RegulationTrafficPanel() {
  const resourceDate = useSimStore((state) => state.resourceDate);
  const applied = useSimStore((state) => Math.max(0, state.resourceStateStates.length - 1));
  const traffic = useServerTraffic();
  const studied = useDraftChoice();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [wanted, setWanted] = useState<string | null | undefined>(undefined); // undefined: nothing asked
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState<PlanDayStatus | null>(null);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    draftsApi
      .list(abort.signal)
      .then((list) => {
        setDrafts(list.drafts);
        setListError(null);
      })
      .catch((reason) => {
        if (!abort.signal.aborted) setListError(errorText(reason));
      });
    return () => abort.abort();
  }, [reload, resourceDate]);

  const go = useCallback(async (plan: string | null) => {
    setSwitching(true);
    setError(null);
    try {
      await switchServerTraffic(plan);
      if (plan && resourceDate) useDraftChoice.getState().choose(resourceDate, plan);
      setWanted(undefined);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSwitching(false);
    }
  }, [resourceDate]);

  const prepare = useRadJob<{ plan: string }>((ended) => {
    if (ended.status === "done" && typeof wanted === "string") void go(wanted);
  });
  const { adopt, start: startJob, reset } = prepare;

  // A draft needs its day (the counted traffic of its routes) before the server can work on it
  useEffect(() => {
    if (wanted === undefined || !confirmed) return;
    if (wanted === null) {
      void go(null);
      return;
    }
    const abort = new AbortController();
    setStatus(null);
    planDayApi
      .status(wanted, abort.signal)
      .then((next) => {
        setStatus(next);
        if (next.ready) void go(wanted);
        else if (next.job) adopt(next.job);
        else if (planDayWork(next).short) void startJob(() => planDayApi.prepare(wanted));
      })
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [adopt, confirmed, go, startJob, wanted]);

  const ask = (plan: string | null) => {
    if (plan === traffic.plan) return;
    reset();
    setError(null);
    setStatus(null);
    setWanted(plan);
    setConfirmed(applied === 0);
  };
  const cancel = () => {
    reset();
    setWanted(undefined);
    setError(null);
  };

  const groups = useMemo(() => {
    const all = drafts ?? [];
    return all.filter((item) => !item.base).map((base) => ({ base, over: all.filter((item) => item.base === base.plan) }));
  }, [drafts]);
  const byPlan = useMemo(() => new Map((drafts ?? []).map((item) => [item.plan, item])), [drafts]);
  const studiedDraft = studied.date === resourceDate && studied.plan ? byPlan.get(studied.plan) : undefined;
  const busy = switching || isActive(prepare.job) || (wanted !== undefined && confirmed && !error);
  const wantedName = wanted ? (byPlan.get(wanted) ? draftName(byPlan.get(wanted) as Draft) : wanted) : "the filed traffic";
  const longWork = status && !status.ready && !status.job && !planDayWork(status).short && !isActive(prepare.job) ? planDayWork(status) : null;

  return (
    <div className={`${PANEL} space-y-2 p-4 text-sm`}>
      <label htmlFor="regulation-traffic" className={`block text-xs ${MUTED}`}>
        <IconText icon={Route}>Regulate the traffic of</IconText>
      </label>
      <div className="flex items-center gap-1.5">
        <Select
          id="regulation-traffic"
          value={(wanted !== undefined ? wanted : traffic.plan) ?? FILED}
          disabled={busy}
          onChange={(event) => ask(event.target.value || null)}
          className="min-w-0 flex-1"
        >
          <option value={FILED}>Filed traffic</option>
          {traffic.plan && !byPlan.has(traffic.plan) && <option value={traffic.plan}>{traffic.label ?? traffic.plan}</option>}
          {groups.map(({ base, over }) => (
            <optgroup key={base.plan} label={`Planner routes: ${draftName(base)}`}>
              <option value={base.plan}>{draftName(base)} (base plan)</option>
              {over.map((item) => (
                <option key={item.plan} value={item.plan}>
                  {draftName(item)}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
        <button type="button" className={`${BUTTON} shrink-0 self-stretch`} onClick={() => setManaging(true)} title="All drafts: what is computed for each, rename, remove">
          <IconText icon={FolderCog}>Drafts</IconText>
        </button>
      </div>

      {traffic.plan ? (
        <p className={`text-xs ${MUTED}`}>
          The server works on the planner routes of this draft. Every page shows this traffic until you choose the filed traffic again.
        </p>
      ) : (
        studiedDraft &&
        wanted === undefined && (
          <button type="button" className={`${BUTTON} w-full`} onClick={() => ask(studiedDraft.plan)}>
            Use the draft you are studying: {draftName(studiedDraft)}
          </button>
        )
      )}

      <AppliedRegulations plan={traffic.plan} disabled={busy || wanted !== undefined} />

      {wanted !== undefined && !confirmed && (
        <div className="space-y-2 rounded-lg border border-amber-300/40 bg-amber-500/10 p-3">
          <p>
            {applied} applied regulation step{applied === 1 ? "" : "s"} of the current traffic will be forgotten when you switch to {wantedName}.
          </p>
          <div className="flex gap-2">
            <button type="button" className={PRIMARY} onClick={() => setConfirmed(true)}>
              Switch
            </button>
            <button type="button" className={BUTTON} onClick={cancel}>
              Keep the current traffic
            </button>
          </div>
        </div>
      )}
      {isActive(prepare.job) && prepare.job && (
        <div className="space-y-1">
          <p className={`text-xs ${MUTED}`}>The traffic of this draft is counted first.</p>
          <JobProgress job={prepare.job} />
        </div>
      )}
      {longWork && wanted && (
        <div className="space-y-2">
          <p>The traffic of this draft has not been counted yet.</p>
          <div className="flex gap-2">
            <button type="button" className={PRIMARY} onClick={() => void startJob(() => planDayApi.prepare(wanted))}>
              {longWork.label}
            </button>
            <button type="button" className={BUTTON} onClick={cancel}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {switching && <Waiting>{`Loading ${wantedName}, about a minute…`}</Waiting>}
      {(error || prepare.error || prepare.job?.status === "failed") && (
        <Problem onRetry={cancel}>{error || prepare.error || prepare.job?.error || "The traffic of the draft could not be counted."}</Problem>
      )}
      <SolutionRegulations onTraffic={ask} busy={busy || wanted !== undefined} />
      {listError && !drafts && <p className={`text-xs ${MUTED}`}>The drafts cannot be listed: {listError}</p>}

      <DraftsDialog
        open={managing}
        onClose={() => {
          setManaging(false);
          setReload((n) => n + 1);
        }}
        current={traffic.plan}
        onOpenDraft={(plan) => {
          setManaging(false);
          ask(plan);
        }}
        onChanged={() => setReload((n) => n + 1)}
      />
    </div>
  );
}
