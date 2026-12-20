import { backendApi, type RadJob } from "@/lib/dynamicRad";
import type { OccupancySeriesByTv, WithHotspotDiffs } from "@/lib/models";

// The day of a stored plan: the traffic the airspace panels read when a page shows planner routes (`lib/trafficSource`).
// The backend makes it from the planner routes with the counting stages of the case; see docs/server/plan_day.md there.

export interface PlanDayStatus {
  plan: string;
  base_plan: string;
  is_base: boolean;
  case: string;
  /** The panels can be asked. */
  ready: boolean;
  /** The base plan has its count of traffic-volume entries: the long step, about 20 minutes for a day. */
  base_counted: boolean;
  /** The base plan also has its sector entries and flight levels: about 3 minutes. */
  base_ready: boolean;
  job: RadJob<{ plan: string }> | null;
}

// -- before and after: demand, excess and hotspots of the traffic volumes ----------------------------------------------------
/** Excess (hourly demand over capacity, summed over the time bins) of a set of traffic volumes, before and after. */
export interface TvTotals {
  volumes: number;
  excess_before: number;
  excess_after: number;
  excess_change: number;
  peak_excess_before: number;
  peak_excess_after: number;
  bins_over_before: number;
  bins_over_after: number;
}

export interface TvRow {
  traffic_volume_id: string;
  excess_before: number;
  excess_after: number;
  peak_excess_before: number;
  peak_excess_after: number;
}

export interface TvGroup extends TvTotals {
  volumes_with_declared_capacity: number;
  per_volume: TvRow[];
}

export interface TvOccupancy extends WithHotspotDiffs {
  time_bin_minutes: number;
  /** The volumes whose hourly demand changed, most changed first. */
  tv_ids_order: string[];
  rolling_hour: { pre_counts: OccupancySeriesByTv; post_counts: OccupancySeriesByTv };
  capacity: OccupancySeriesByTv;
}

/**
 * What the edits of a plan did to the traffic volumes (`reroute2.effect.tv_effect` of the backend). The edits are reroute
 * scenarios that were switched on, or any other RAD rule edits; `activations` and `groups` are empty for the latter.
 */
export interface TvEffect {
  ready: true;
  plan: string;
  traffic_day: string;
  case: string;
  base_made_by_other_planner_code: boolean;
  /** How the rerouted flights were counted: in the memory of the RAD engine, or by the stages of the case build as processes. Same numbers. */
  counted_by?: "memory" | "stages";
  activations: Record<
    string,
    {
      window: [string, string];
      onload_areas: string[];
      rerouted_that_were_in_offload_in_window: number;
      of_them_now_in_an_onload_area: number;
      of_them_still_in_offload_in_window: number;
    }
  >;
  flights: { planned_again: number; rerouted: number; no_compliant_route: number; unchanged: number; extra_nm_total: number };
  network: TvTotals;
  hotspot_segments_before: number;
  hotspot_segments_after: number;
  volumes_no_longer_hot: string[];
  volumes_newly_hot: string[];
  most_relieved: TvRow[];
  most_loaded: TvRow[];
  /** `<scenario>.offload` and `<scenario>.onload`: the volumes that stand for the areas of a scenario. */
  groups: Record<string, TvGroup>;
  occupancy: TvOccupancy;
}

export interface TvPending {
  ready: false;
  plan: string;
  /** False: the base plan has no count of traffic-volume entries yet. */
  base_counted: boolean;
  job: RadJob<{ plan: string }> | null;
}

const { get, post } = backendApi("plan_day");

export const planDayApi = {
  status: (plan: string, signal?: AbortSignal) => get<PlanDayStatus>("status", { plan }, signal),
  prepare: (plan: string) => post<RadJob<{ plan: string }>>("prepare", { plan }),
  tv: (plan: string, signal?: AbortSignal) => get<TvEffect | TvPending>("tv", { plan }, signal),
  tvStart: (plan: string) => post<RadJob<{ plan: string }>>("tv", { plan }),
  countBase: (plan: string) => post<RadJob<{ plan: string }>>("count_base", { plan }),
};

/** What `prepare` still has to make, in the words of the button, and whether it is short enough to start unasked. */
export function planDayWork(status: PlanDayStatus): { label: string; short: boolean } {
  if (!status.base_counted) return { label: "Count the base plan, about 20 minutes", short: false };
  if (!status.base_ready) return { label: "Prepare the base plan, about 3 minutes", short: false };
  return { label: "Prepare this plan, about 2 minutes", short: true };
}
