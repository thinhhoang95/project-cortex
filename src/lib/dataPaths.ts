// Where the files that the maps draw come from: the backend's `/map_data`, which takes them from its resource manifest.
// Nothing is kept in `public/`.

import { serverTrafficPlan } from "@/lib/serverTraffic";

export type ResolvedResourcePaths = {
  /** Binary block, see `trajectoryBlock.ts`. */
  flights: string;
  /** Outlines of the traffic volumes. */
  airspaceGeojson: string;
  collapsedSectorsGeojson: string;
  /** Not every date has them. */
  tvCapacityRanges: string;
};

export const WAYPOINTS_PATH = "/api/map_data/waypoints";

/**
 * `plan`: the draft whose planner routes are the flights; null for the filed traffic. Left out, it is the traffic that
 * the backend works on (`lib/serverTraffic`), so that the map shows the flights that the figures are about.
 */
export function getResourcePathsForDate(date: string, plan: string | null = serverTrafficPlan()): ResolvedResourcePaths {
  const day = String(date ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new Error(`No map data for the date "${day}"`);
  }
  const base = `/api/map_data/${day}`;
  return {
    flights: `${base}/flights${plan ? `?plan=${encodeURIComponent(plan)}` : ""}`,
    airspaceGeojson: `${base}/traffic_volumes`,
    collapsedSectorsGeojson: `${base}/collapsed_sectors`,
    tvCapacityRanges: `${base}/tv_capacity_ranges`,
  };
}
