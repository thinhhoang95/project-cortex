'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import AgentMilpConvergenceCard from '@/components/AgentMilpConvergenceCard';
import AgentPlanFlightsPane from '@/components/AgentPlanFlightsPane';
import AgentPlanKpiStrip, { type PlanKpiTile } from '@/components/AgentPlanKpiStrip';
import AgentPlanOccupancyCard from '@/components/AgentPlanOccupancyCard';
import AgentPlanSpatialMap, { type PlanMapVolumeRole } from '@/components/AgentPlanSpatialMap';
import OdDelayAttributionPanel from '@/components/OdDelayAttributionPanel';
import PerAccDelayAttributionPanel from '@/components/PerAccDelayAttributionPanel';
import { useSimStore } from '@/components/useSimStore';
import { buildPlanFlightRows } from '@/lib/agentFlightRows';
import {
  describeOptimality,
  solverStatusText,
  volumesOfHotspotChanges,
} from '@/lib/agentMilpReport';
import type { MilpPosthocAnalysisResponse, MilpPosthocOccupancyResponse } from '@/lib/agentMilpTypes';
import { summarizeDelays, summarizeHotspotChanges } from '@/lib/agentPlanStats';
import { trafficLabel, type AgentRunRef } from '@/lib/agentRuns';
import { toSaPerAccAttrib } from '@/lib/agentSaTypes';
import { authFetch } from '@/lib/auth';
import type { Trajectory } from '@/lib/models';

const MAP_ROLES: readonly PlanMapVolumeRole[] = ['relieved', 'worsened'];

function formatCount(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? '—'
    : Math.round(value).toLocaleString('en-US');
}

function formatSigned(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value > 0 ? `+${formatCount(value)}` : formatCount(value).replace('-', '−');
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  return seconds < 60 ? `${Math.round(seconds)} s` : `${(seconds / 60).toFixed(1)} min`;
}

interface Report<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

function useRunReport<T>(endpoint: string, runId: string): Report<T> {
  const [report, setReport] = useState<Report<T>>({ data: null, loading: true, error: null });
  useEffect(() => {
    const controller = new AbortController();
    setReport({ data: null, loading: true, error: null });
    (async () => {
      try {
        const response = await authFetch(`${endpoint}?${new URLSearchParams({ run_id: runId })}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { details?: string; error?: string } | null;
          throw new Error(body?.details || body?.error || `The report failed to load (${response.status})`);
        }
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) setReport({ data, loading: false, error: null });
      } catch (err) {
        if (controller.signal.aborted) return;
        setReport({
          data: null,
          loading: false,
          error: err instanceof Error ? err.message : 'The report failed to load',
        });
      }
    })();
    return () => controller.abort();
  }, [endpoint, runId]);
  return report;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-t border-white/[0.07] py-1.5 text-sm first:border-t-0">
      <dt className="shrink-0 text-xs text-white/50">{label}</dt>
      <dd className="min-w-0 break-words text-right text-white/85">{children}</dd>
    </div>
  );
}

const CARD = 'rounded-2xl border border-white/10 bg-white/[0.04] p-5';

interface AgentMilpResultSummaryPanelProps {
  run: AgentRunRef;
  flightsPaneOpen?: boolean;
  onFlightsPaneOpenChange?: (open: boolean) => void;
}

/** Report of a whole-network ground-delay MILP. It delays flights directly, so it has no regulations. */
export default function AgentMilpResultSummaryPanel({
  run,
  flightsPaneOpen = true,
  onFlightsPaneOpenChange,
}: AgentMilpResultSummaryPanelProps) {
  const analysis = useRunReport<MilpPosthocAnalysisResponse>('/api/milp_posthoc_analysis', run.runId);
  const occupancy = useRunReport<MilpPosthocOccupancyResponse>('/api/milp_posthoc_occupancy', run.runId);
  const flights = useSimStore((state) => state.flights);

  const report = analysis.data;
  const metrics = report?.summary_metrics;
  const objectives = report?.best_solution?.objectives;
  const solver = report?.solver;
  const limits = report?.limits;
  const traffic = trafficLabel(report?.traffic);
  const hotspotSummary = occupancy.data?.pre_post?.hotspot_change_summary;

  const flightsById = useMemo(
    () => new Map<string, Trajectory>(flights.map((flight) => [String(flight.flightId), flight])),
    [flights],
  );
  const rows = useMemo(
    () => buildPlanFlightRows(report?.best_solution, flightsById).filter((row) => row.delayMinutes > 0),
    [report?.best_solution, flightsById],
  );
  const delays = useMemo(() => summarizeDelays(rows.map((row) => row.delayMinutes)), [rows]);
  const mapFlights = useMemo(
    () => rows.map(({ flightId, delayMinutes }) => ({ flightId, delayMinutes })),
    [rows],
  );
  const mapVolumes = useMemo(() => volumesOfHotspotChanges(hotspotSummary), [hotspotSummary]);
  const accAttrib = useMemo(
    () => toSaPerAccAttrib(report?.acc_attributed_delay_full_day),
    [report?.acc_attributed_delay_full_day],
  );

  const tiles = useMemo<PlanKpiTile[]>(() => {
    const improvement = metrics?.final_total_objective_improvement;
    const baseline = metrics?.initial_total_objective;
    const relief = metrics?.final_capacity_excess_delta;
    const optimality = report ? describeOptimality(solver) : null;
    const hotspots = summarizeHotspotChanges(hotspotSummary);
    return [
      {
        key: 'improvement',
        label: 'Improvement',
        value: formatSigned(improvement),
        detail: improvement && baseline ? `${((improvement / baseline) * 100).toFixed(1)}% of the baseline cost` : undefined,
        title: 'Capacity cost removed minus the minutes of delay added',
        tone: improvement && improvement > 0 ? 'good' : 'default',
      },
      {
        key: 'gap',
        label: 'Gap to the optimum',
        value: optimality?.value ?? '—',
        detail: optimality?.detail,
        title: 'Proven by the solver for the same flights, limits and cost',
      },
      {
        key: 'capacity',
        label: 'Capacity cost',
        value: formatSigned(relief === null || relief === undefined ? null : -relief),
        detail: report ? `${formatCount(baseline)} → ${formatCount(objectives?.J_cap)}` : undefined,
        title: '10 × demand above the hourly capacity, summed over all volumes and times',
      },
      {
        key: 'delay',
        label: 'Delay',
        value: report ? `${formatCount(metrics?.total_delay_min)} min` : '—',
        detail: report
          ? `${formatCount(metrics?.num_delayed_flights)} flights, ${metrics?.average_delay_min?.toFixed(1) ?? '—'} min each`
          : undefined,
      },
      {
        key: 'hotspots',
        label: 'Overloaded bins',
        value: hotspots ? formatSigned(hotspots.netBins) : '—',
        detail: hotspots ? `${formatCount(hotspots.resolvedBins)} removed, ${formatCount(hotspots.newBins)} new` : undefined,
        title: 'Time bins of a traffic volume with more traffic than capacity',
        tone: hotspots && hotspots.netBins > 0 ? 'warn' : 'default',
      },
    ];
  }, [hotspotSummary, metrics, objectives?.J_cap, report, solver]);

  const statistics = solver?.statistics ?? {};
  const inputs = report?.metadata?.inputs as Record<string, { path?: string }> | undefined;
  const solvedAt = report?.metadata?.generated_at ? new Date(String(report.metadata.generated_at)) : null;

  return (
    <>
      <section className="agent-result-summary__details-pane flex min-w-0 flex-col overflow-y-auto no-scrollbar">
        <div className="space-y-6 px-6 py-6">
          <div className={CARD}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-lime-400/35 bg-lime-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-lime-100">
                MILP
              </span>
              {traffic && (
                <span className="rounded-full border border-white/20 bg-white/5 px-3 py-1 text-[11px] font-semibold text-white/80">
                  {traffic}
                </span>
              )}
            </div>
            <h2 className="mt-3 text-xl font-semibold text-white/90">Ground-Delay MILP</h2>
            <p className="mt-1 text-sm text-white/60">
              Run {run.runId}
              {solvedAt && !Number.isNaN(solvedAt.getTime()) ? ` · Solved ${solvedAt.toLocaleString()}` : ''}
            </p>
            {traffic && (
              <p className="mt-2 text-sm text-white/60">
                This run was solved on other flights than the ones loaded in the app. Its figures compare
                with other {traffic} runs only.
              </p>
            )}
            {analysis.error && (
              <div className="mt-4 rounded-xl border border-rose-300/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
                {analysis.error}
              </div>
            )}
            <AgentPlanKpiStrip className="mt-4" tiles={tiles} delayBuckets={report ? delays.buckets : null} />
          </div>

          <div className={CARD}>
            <h3 className="text-base font-semibold text-white/90">Spatial Overview</h3>
            <p className="text-xs text-white/60">
              Traffic volumes with fewer or more overloaded time bins after the plan.
              {report && !traffic ? ' Click “delayed flights” in the legend to draw the flight paths.' : ''}
            </p>
            <AgentPlanSpatialMap
              className="mt-3 h-[460px]"
              flights={mapFlights}
              volumes={mapVolumes}
              roles={MAP_ROLES}
              flightsInitiallyVisible={false}
              missingPathsNote={traffic ? `Flight paths are not shown: ${traffic} is not loaded in the app.` : undefined}
              loading={analysis.loading || occupancy.loading}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
            <AgentMilpConvergenceCard history={report?.objective_history} loading={analysis.loading} />
            <div className="rounded-2xl border border-white/10 bg-black/25 p-5">
              <h3 className="text-base font-semibold text-white/90">Solver and Limits</h3>
              <dl className="mt-3">
                <Fact label="Result">
                  <span title={solver?.termination_reason ?? undefined}>{solverStatusText(solver?.status)}</span>
                </Fact>
                <Fact label="Method">{solver?.method?.replace(/_/g, ' ') ?? '—'}</Fact>
                <Fact label="Solver">{solver?.name ?? '—'}</Fact>
                <Fact label="Run time">
                  {formatDuration(statistics.wall_clock_seconds)}
                  {solver?.time_limit_s ? ` of ${formatDuration(solver.time_limit_s)}` : ''}
                </Fact>
                <Fact label="Flights that may be delayed">
                  {formatCount(report?.eligibility?.eligible_flight_count ?? statistics.eligible_flights)}
                </Fact>
                <Fact label="Delayed flights">
                  {formatCount(metrics?.num_delayed_flights)} of {formatCount(limits?.delayed_flights)} allowed
                </Fact>
                <Fact label="Total delay">
                  {formatCount(metrics?.total_delay_min)} of {formatCount(limits?.total_delay_min)} min allowed
                </Fact>
                <Fact label="Longest delay">
                  {formatCount(delays.maxMinutes)} of {formatCount(limits?.delay_per_flight_min)} min allowed
                </Fact>
                <Fact label="Traffic file">
                  <span className="text-xs" title={inputs?.occupancy?.path}>
                    {inputs?.occupancy?.path?.split('/').pop() ?? '—'}
                  </span>
                </Fact>
              </dl>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <div className={CARD}>
              <PerAccDelayAttributionPanel
                perAccAttrib={accAttrib}
                mode="dwelling_spread"
                loading={analysis.loading}
                error={analysis.error}
                onModeChange={() => undefined}
                allowModeChange={false}
                metricsGridClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
                variant="page"
                unavailableMessage="ACC attribution is unavailable for this run."
              />
            </div>
            <div className={CARD}>
              <OdDelayAttributionPanel
                odAttributedDelay={report?.od_attributed_delay_full_day}
                loading={analysis.loading}
                error={analysis.error}
              />
            </div>
          </div>

          <AgentPlanOccupancyCard
            data={occupancy.data}
            loading={occupancy.loading}
            error={occupancy.error}
            planLabel="MILP plan"
          />
        </div>
      </section>
      <AgentPlanFlightsPane
        rows={rows}
        flightsById={flightsById}
        open={flightsPaneOpen}
        onOpenChange={onFlightsPaneOpenChange}
        loading={analysis.loading}
        error={analysis.error}
        description="Every flight that the MILP plan delays"
      />
    </>
  );
}
