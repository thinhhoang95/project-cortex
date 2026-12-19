'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import OccupancyPrePostPanel, {
  type OccupancyPrePostSortMode,
} from '@/components/OccupancyPrePostPanel';
import Select from '@/components/Select';
import TimeScaleControl from '@/components/TimeScaleControl';
import type { SaPosthocOccupancyPrePost, SaPosthocOccupancyResponse } from '@/lib/agentSaTypes';

function toFiniteNumber(value: unknown): number | null {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function formatMetric(value: unknown, fractionDigits = 1): string {
  const numeric = toFiniteNumber(value);
  if (numeric === null) return '—';
  const abs = Math.abs(numeric);
  const digits =
    abs >= 100 ? 0 : Math.abs(numeric - Math.round(numeric)) < 1e-6 ? 0 : fractionDigits;
  return numeric.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function minutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.floor(totalMinutes)));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function parseRangeLabel(
  labels: string[] | undefined,
): { from: string; to: string } | null {
  if (!Array.isArray(labels) || labels.length === 0) return null;
  const first = labels[0]?.split('-')?.[0]?.trim();
  const lastParts = labels[labels.length - 1]?.split('-').map((part) => part.trim());
  const last = lastParts?.[lastParts.length - 1];
  if (!first || !last) return null;
  return {
    from: first.slice(0, 5),
    to: last.slice(0, 5) === '24:00' ? '23:59' : last.slice(0, 5),
  };
}

function deriveOccupancyViewRange(
  prePost: SaPosthocOccupancyPrePost | null | undefined,
): { from: string; to: string } {
  const labels = prePost?.timebins?.labels;
  const fromLabels = parseRangeLabel(labels);
  if (fromLabels) return fromLabels;

  const binMinutes = Number(prePost?.time_bin_minutes) || 15;
  const numBins = Number(prePost?.num_bins);
  if (Number.isFinite(numBins) && numBins > 0) {
    return {
      from: '00:00',
      to: minutesToHHmm(numBins * binMinutes - 1),
    };
  }

  return {
    from: '00:00',
    to: '23:59',
  };
}

interface AgentPlanOccupancyCardProps {
  data: SaPosthocOccupancyResponse | null;
  loading: boolean;
  error: string | null;
  /** The plan in the subtitle, e.g. "selected SA solution". */
  planLabel: string;
}

/** Occupancy of every traffic volume before and after a plan (SA, GA and MILP reports). */
export default function AgentPlanOccupancyCard({
  data,
  loading,
  error,
  planLabel,
}: AgentPlanOccupancyCardProps) {
  const commitTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [viewFrom, setViewFrom] = useState<string>('00:00');
  const [viewTo, setViewTo] = useState<string>('23:59');
  const [occSortMode, setOccSortMode] = useState<OccupancyPrePostSortMode>('abs_change');
  const deferredOccSortMode = useDeferredValue(occSortMode);
  const deferredViewFrom = useDeferredValue(viewFrom);
  const deferredViewTo = useDeferredValue(viewTo);
  const occupancyBinMinutes = Number(data?.pre_post?.time_bin_minutes) || 15;

  useEffect(() => {
    const range = deriveOccupancyViewRange(data?.pre_post);
    setViewFrom(range.from);
    setViewTo(range.to);
  }, [data?.pre_post]);

  const canRankOccAllChanges = useMemo(() => {
    const pre = data?.pre_post?.pre_counts || {};
    const post = data?.pre_post?.post_counts || {};
    const hasPre = Object.values(pre).some(
      (series) => Array.isArray(series) && (series as unknown[]).length > 0,
    );
    const hasPost = Object.values(post).some(
      (series) => Array.isArray(series) && (series as unknown[]).length > 0,
    );
    return hasPre && hasPost;
  }, [data?.pre_post?.pre_counts, data?.pre_post?.post_counts]);

  const hasOccCapacity = useMemo(() => {
    const capacity = data?.pre_post?.capacity || {};
    return Object.values(capacity).some(
      (series) => Array.isArray(series) && (series as unknown[]).length > 0,
    );
  }, [data?.pre_post?.capacity]);

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 shadow-[0_10px_32px_-20px_rgba(124,58,237,0.58)] backdrop-blur-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-white/90">Occupancy Pre/Post Histograms</h3>
          <p className="text-xs text-white/60">
            Compare the {planLabel} against the baseline occupancy counts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-white/55">
          <span>{formatMetric(data?.summary?.changed_tv_count, 0)} changed TVs</span>
          <span>{formatMetric(data?.summary?.total_delayed_flights, 0)} delayed flights</span>
          <span>{occupancyBinMinutes} min bins</span>
        </div>
      </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-4">
          <div className="mb-4 grid items-end gap-3 lg:grid-cols-[minmax(280px,1fr)_auto_auto]">
            <div>
              <div className="mb-2 text-[11px] uppercase tracking-wide text-white/45">Visible Time Range</div>
              <TimeScaleControl
                time_from={viewFrom}
                time_to={viewTo}
                stepMinutes={occupancyBinMinutes}
                onCommit={(from, to) => {
                  clearTimeout(commitTimeout.current);
                  commitTimeout.current = setTimeout(() => {
                    setViewFrom(from);
                    setViewTo(to);
                  }, 150);
                }}
              />
            </div>
            <div className="flex items-center justify-start gap-2 lg:justify-end">
              <Select
                size="sm"
                className="h-[40px]"
                value={occSortMode}
                aria-label="Occupancy histogram sort"
                onChange={(e) =>
                  setOccSortMode(e.currentTarget.value as OccupancyPrePostSortMode)
                }
              >
                <option value="total">Rank by Total</option>
                <option
                  value="abs_change"
                  disabled={!canRankOccAllChanges}
                  title={!canRankOccAllChanges ? 'Pre and post counts required to rank by changes.' : undefined}
                >
                  Rank by Absolute Changes
                </option>
                <option
                  value="relative_change"
                  disabled={!canRankOccAllChanges}
                  title={!canRankOccAllChanges ? 'Pre and post counts required to rank by changes.' : undefined}
                >
                  Rank by Relative Changes
                </option>
                <option
                  value="total_excess_reduced"
                  disabled={!canRankOccAllChanges || !hasOccCapacity}
                  title={
                    !canRankOccAllChanges
                      ? 'Pre and post counts required to rank by changes.'
                      : !hasOccCapacity
                        ? 'Capacity data required to rank by total excess reduced.'
                        : undefined
                  }
                >
                  Total Excess Reduced
                </option>
                <option
                  value="total_excess_induced"
                  disabled={!canRankOccAllChanges || !hasOccCapacity}
                  title={
                    !canRankOccAllChanges
                      ? 'Pre and post counts required to rank by changes.'
                      : !hasOccCapacity
                        ? 'Capacity data required to rank by total excess induced.'
                        : undefined
                  }
                >
                  Total Excess Induced
                </option>
                <option
                  value="exceedance"
                  disabled={!hasOccCapacity}
                  title={!hasOccCapacity ? 'Capacity data required to rank by exceedance.' : undefined}
                >
                  By Exceedances
                </option>
              </Select>
            </div>
            <div className="text-xs text-white/55">
              View {viewFrom} → {viewTo}
            </div>
          </div>
          {error && !data?.pre_post ? (
            <div className="rounded-xl border border-rose-300/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
              {error}
            </div>
          ) : (
            <OccupancyPrePostPanel
              postCounts={data?.pre_post?.post_counts ?? {}}
              preCounts={data?.pre_post?.pre_counts ?? {}}
              capacity={data?.pre_post?.capacity ?? undefined}
              hotspotDiffs={data?.pre_post ?? null}
              tvOrder={data?.pre_post?.tv_ids_order ?? undefined}
              binMinutes={occupancyBinMinutes}
              viewFrom={deferredViewFrom}
              viewTo={deferredViewTo}
              sortMode={deferredOccSortMode}
              onSortModeChange={setOccSortMode}
              loading={loading}
              error={error}
              showReliefMap={false}
              compact
              showLabels={false}
            />
          )}
        </div>
    </div>
  );
}
