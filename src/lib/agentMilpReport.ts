// Figures of the MILP report: convergence, optimality and the volumes a plan changes.

import type { PlanMapVolume } from "@/components/AgentPlanSpatialMap";
import type { MilpObjectiveHistory, MilpSolver } from "@/lib/agentMilpTypes";
import type { HotspotChangeSummary } from "@/lib/models";

export interface MilpConvergencePoint {
  minutes: number;
  improvement: number;
  /** Most that any plan can improve, as proven at that time; null before a bound exists. */
  upperBound: number | null;
}

export interface MilpConvergence {
  points: MilpConvergencePoint[];
  /** Top of the axis. Early bounds lie far above the plan and would flatten the curve. */
  axisMax: number;
  ticks: number[];
  boundCutOff: boolean;
}

export function buildMilpConvergence(
  history: MilpObjectiveHistory | null | undefined,
): MilpConvergence | null {
  const points = (history?.elapsed_s ?? []).map((seconds, index) => ({
    minutes: seconds / 60,
    improvement: history?.total_improvement[index] ?? 0,
    upperBound: history?.improvement_upper_bound[index] ?? null,
  }));
  if (points.length < 2) return null;
  const bounds = points.flatMap((point) => (point.upperBound === null ? [] : [point.upperBound]));
  const best = Math.max(...points.map((point) => point.improvement));
  const needed = Math.max(best, bounds[bounds.length - 1] ?? 0);
  const highest = Math.max(best, ...bounds);
  const ticks = axisTicks(Math.min(highest, needed * 1.5));
  const axisMax = ticks[ticks.length - 1];
  return { points, axisMax, ticks, boundCutOff: highest > axisMax };
}

// Round axis ends (times a power of ten) and the number of equal steps below each.
const AXIS_ENDS: ReadonlyArray<[end: number, steps: number]> = [
  [1, 5], [1.5, 3], [2, 4], [2.5, 5], [3, 3], [4, 4], [5, 5], [6, 3], [8, 4], [10, 5],
];

/** Evenly spaced round ticks from 0 to the first round number that covers `value`. */
export function axisTicks(value: number): number[] {
  const top = value > 0 ? value : 1;
  const power = 10 ** Math.floor(Math.log10(top));
  const [end, steps] = AXIS_ENDS.find(([e]) => e * power >= top * (1 - 1e-9)) ?? [10, 5];
  return Array.from({ length: steps + 1 }, (_, index) => (end * power * index) / steps);
}

/** What the solver proved about the plan, in one line. */
export function describeOptimality(solver: MilpSolver | null | undefined): {
  value: string;
  detail: string;
} {
  const gap = solver?.absolute_gap;
  if (gap === null || gap === undefined) return { value: "No bound", detail: "quality not proven" };
  if (gap < 1e-6) return { value: "Optimal", detail: "no plan can do better" };
  const relative = solver?.relative_gap ?? null;
  const percent = relative === null ? null : relative * 100;
  return {
    value: percent === null ? `≤ ${formatCount(gap)}` : `${percent.toFixed(percent < 0.1 ? 2 : 1)}%`,
    detail: `a better plan gains at most ${formatCount(gap)} more`,
  };
}

function formatCount(value: number): string {
  return Math.ceil(value).toLocaleString("en-US");
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** Volumes whose number of overloaded time bins goes down or up. */
export function volumesOfHotspotChanges(
  summary: HotspotChangeSummary[] | null | undefined,
): PlanMapVolume[] {
  return (summary ?? []).flatMap((entry): PlanMapVolume[] => {
    const removed = entry.extinguished_hotspot_bin_count || 0;
    const added = entry.new_hotspot_bin_count || 0;
    if (removed === added) return [];
    return [
      {
        trafficVolumeId: entry.traffic_volume_id,
        role: removed > added ? "relieved" : "worsened",
        details: [`${plural(removed, "overloaded bin")} removed, ${added} new`],
      },
    ];
  });
}

const STATUS_TEXT: Record<string, string> = {
  optimal: "Optimal",
  gap_limit: "Stopped at the gap limit",
  time_limit: "Stopped at the time limit",
  node_limit: "Stopped at the node limit",
};

export function solverStatusText(status: string | null | undefined): string {
  if (!status) return "—";
  return STATUS_TEXT[status] ?? status.replace(/_/g, " ");
}
