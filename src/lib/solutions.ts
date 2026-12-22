import { trafficLabel, type AgentRunMethodology } from "@/lib/agentRuns";
import { backendApi, type RadJob, type ResultFlight, type ResultPayload } from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";
import type { TvEffect } from "@/lib/planDay";
import type { Regulation } from "@/components/useSimStore";
import { minutesOf } from "@/lib/rerouteScenarios";

// A network solution: RAD rule changes, reroutes and regulations in one package, evaluated together. Any of the three can be
// missing. The backend is `server_tailwind.solutions`; the figures are those of `nm_solution.summary`.

export interface SolutionParts {
  rad: boolean;
  reroutes: boolean;
  regulations: boolean;
}

export const PART_LABELS: Record<keyof SolutionParts, string> = { rad: "RAD rule changes", reroutes: "Reroutes", regulations: "Regulations" };

export interface SolutionStage {
  key: "base" | "routes" | "regulations";
  label: string;
  excess: number | null;
  peak_excess: number | null;
  bins_over: number | null;
  hotspots: number | null;
  /** What this stage alone took away from the excess; negative when it added some. */
  excess_removed: number | null;
  extra_nm: number | null;
  delay_min: number | null;
  /** Change of each complexity count, summed over the day. */
  complexity: Record<string, number> | null;
}

export interface SolutionMeasure {
  id: string;
  kind: "rad" | "scenario" | "directive" | "regulation";
  label: string;
  what: string | null;
  where: string | null;
  traffic: string | null;
  window: string | null;
  flights: number | null;
  new_routes: number | null;
  extra_nm: number | null;
  delay_min: number | null;
  max_delay_min: number | null;
  rate_before?: number | null;
  rate_allowed?: number | null;
}

export interface BreakdownRow {
  name: string | null;
  flights: number;
  flights_in_day: number | null;
  new_routes: number;
  extra_nm: number;
  delayed: number;
  delay_min: number;
  max_delay_min: number;
  delay_per_flight_of_day: number | null;
}

export interface AccRow {
  name: string;
  delay_min: number | null;
  excess_before: number | null;
  excess_after: number | null;
}

export interface SolutionSummary {
  schema: number;
  parts: SolutionParts;
  /** A group is null when the solution has no such part, or when it was not computed. */
  kpis: {
    demand: {
      excess_before: number;
      excess_after: number;
      excess_change: number;
      excess_change_pct: number | null;
      peak_excess_before: number;
      peak_excess_after: number;
      bins_over_before: number;
      bins_over_after: number;
      hotspots_before: number;
      hotspots_after: number;
      volumes_relieved: number;
      volumes_newly_hot: number;
    } | null;
    routes: {
      flights_planned_again: number;
      flights_new_route: number;
      flights_without_route: number;
      flights_gained_route: number;
      extra_nm: number;
      extra_cost_nm: number;
      mean_extra_nm: number | null;
      max_extra_nm: number | null;
      flights_longer: number;
      flights_shorter: number;
      extra_min: number | null;
    } | null;
    delay: {
      flights: number;
      total_min: number;
      mean_min: number | null;
      median_min: number | null;
      p95_min: number | null;
      max_min: number | null;
      flights_over_15: number;
      min_per_flight_of_day: number | null;
      classes: { from: number; to: number | null; flights: number }[];
    } | null;
    flights: { in_day: number | null; touched: number; touched_pct: number | null; rerouted_and_delayed: number | null };
    efficiency: { excess_removed_per_100_delay_min: number | null; excess_removed_per_100_extra_nm: number | null };
    complexity: Record<string, { before: number; after: number; change: number }> | null;
  };
  stages: SolutionStage[];
  measures: SolutionMeasure[];
  breakdowns: {
    operator: { total: number; rows: BreakdownRow[] } | null;
    od: { total: number; rows: BreakdownRow[] };
    departure: { total: number; rows: BreakdownRow[] };
    hour: { total: number; rows: BreakdownRow[] };
    acc: { total: number; rows: AccRow[] };
  };
}

export interface SolutionFlight extends ResultFlight {
  /** False for a flight that is only delayed. */
  planned_again: boolean;
  delay_min: number;
  callsign: string;
  regulations: string[];
}

export type RegulationDelays = Record<string, Record<string, number>>;

export interface SolutionListItem {
  run_id: string;
  label: string;
  traffic: string;
  status: string;
  created_at_utc: string | null;
  parts: SolutionParts;
  headline: {
    excess_before: number | null;
    excess_after: number | null;
    hotspots_before: number | null;
    hotspots_after: number | null;
    flights_touched: number;
    new_routes: number | null;
    extra_nm: number | null;
    delayed: number | null;
    delay_min: number | null;
  };
}

/** A draft or a base plan that a solution can be made from. */
export interface SolutionDraft {
  plan: string;
  label: string;
  base: string | null;
  /** False: the base plan has no count of traffic-volume entries yet, so the demand cannot be compared. */
  counted: boolean;
  parts: SolutionParts;
  changes: string[];
}

export interface SolutionRun {
  methodology: AgentRunMethodology;
  run_id: string;
  traffic: string | null;
}

export interface SolutionList {
  date: string;
  solutions: SolutionListItem[];
  drafts: SolutionDraft[];
  runs: SolutionRun[];
  /** The regulations that are applied on the Regulation page. */
  applied: { flights: number; delay_min: number; plan: string | null; label: string | null } | null;
  jobs: RadJob<{ solution: string }>[];
}

export interface SolutionResult extends Omit<ResultPayload, "flights"> {
  solution: string;
  record: { run_id: string; label: string; traffic: string; parts: SolutionParts; created_at_utc: string | null; sources: { plan: string | null } };
  summary: SolutionSummary;
  has_complexity: boolean;
  complexity_missing: string | null;
  flights: SolutionFlight[];
  /** Minutes per flight that each regulation gave, by the id of its measure. One without an entry is known only together with
   *  others. Missing from a server before this was added. */
  regulation_delays?: RegulationDelays;
}

export type RegulationChoice =
  | { methodology: AgentRunMethodology; run_id: string; point_id?: string | null }
  | { methodology: "applied" }
  | { methodology: "simulated"; delays_min: Record<string, number>; regulations: HandRegulation[] };

/** One regulation as the moves history keeps it. */
export interface HandRegulation {
  traffic_volume: string | null;
  time_window: string | null;
  rate: number | null;
  num_target_flights: number | null;
  flight_ids: string[];
}

/** The regulations of a solution, for the Regulation page. */
export interface SolutionRegulations {
  solution: string;
  label: string;
  /** The draft whose traffic they belong to; null for the filed traffic. */
  plan: string | null;
  /** Why the server cannot work on that traffic. */
  why_not: string | null;
  /** `flights_known` false: only the flights that it delayed are known, or none. `not_there`: those of its flights that do
   * not enter the volume in that window as the traffic is now. */
  regulations: (HandRegulation & { flights_known: boolean; not_there: string[] })[];
  delays_min: Record<string, number>;
}

/** The regulations of a solution as the plan of the Regulation page holds them, and what is different there. */
export function planOfSolution(
  found: Pick<SolutionRegulations, "regulations">,
  context: { resourceDate: string | null; resourceStateId: string | null },
): { regulations: Regulation[]; notes: string[] } {
  const now = Date.now();
  let unknown = 0;
  const regulations = found.regulations.flatMap((row, i): Regulation[] => {
    const [from, to] = (row.time_window ?? "").split("-").map(minutesOf);
    if (!row.traffic_volume || row.rate === null || from == null || to == null) return [];
    const away = new Set(row.not_there);
    const flightIds = row.flight_ids.filter((id) => !away.has(id));
    if (!flightIds.length) return [];
    if (!row.flights_known) unknown += 1;
    return [
      {
        id: `S${i + 1}`, // the page shows it as the name
        trafficVolume: row.traffic_volume,
        activeTimeWindowFrom: from * 60,
        activeTimeWindowTo: (to > from ? to : 24 * 60) * 60, // the day ends the window
        flightIds,
        rate: row.rate,
        createdAt: now + i,
        ...context,
      },
    ];
  });
  const closed = regulations.filter((item) => item.rate <= 0).length;
  const left = found.regulations.length - regulations.length;
  const away = found.regulations.reduce((sum, row) => sum + row.not_there.length, 0);
  const notes = [];
  if (closed) notes.push(`${closed} of them have rate 0. The simulation of this page gives no delay at rate 0: set a rate of 1 or more to use them.`);
  if (away) notes.push(`${away} flights are left out: they enter the volume outside the window of their regulation, where this page does not regulate.`);
  if (unknown) notes.push(`For ${unknown} of them only the delayed flights are known, not every flight they hold.`);
  if (left) notes.push(`${left} more cannot be put in the plan: the volume, window or rate is not known, or none of the flights enters the volume in that window.`);
  return { regulations, notes };
}

interface Track {
  flight_id: string;
  callsign: string;
  origin: string;
  destination: string;
  coords: [number, number, number][];
  times: number[];
}

/** The stored tracks in the form that the maps draw. */
export function toTrajectories(tracks: Track[]): Trajectory[] {
  return tracks.map((track) => ({
    flightId: track.flight_id,
    callSign: track.callsign || undefined,
    origin: track.origin,
    destination: track.destination,
    coords: track.coords,
    t0: track.times[0],
    t1: track.times[track.times.length - 1],
    times: track.times,
  }));
}

/** Only runs that were solved on flights the drafts know can be put on a draft. */
export function fitsDraft(run: Pick<SolutionRun, "traffic">): boolean {
  return run.traffic !== "rnest" && run.traffic !== "custom";
}

/** The traffic that a solution is applied to, in words. */
export function trafficText(traffic: string): string {
  if (traffic === "planner") return "planner routes";
  if (traffic === "standard") return "filed traffic";
  return trafficLabel(traffic) ?? traffic;
}

/** The parts of a package in words: "RAD rule changes + Regulations". */
export function partsText(parts: SolutionParts): string {
  return (Object.keys(PART_LABELS) as (keyof SolutionParts)[])
    .filter((part) => parts[part])
    .map((part) => PART_LABELS[part])
    .join(" + ");
}

const { get, post } = backendApi("solutions");

export const solutionsApi = {
  list: (signal?: AbortSignal) => get<SolutionList>("list", {}, signal),
  result: (solution: string, signal?: AbortSignal) => get<SolutionResult>("result", { solution }, signal),
  demand: (solution: string, signal?: AbortSignal) => get<TvEffect>("demand", { solution }, signal),
  tracks: async (solution: string, signal?: AbortSignal) => {
    const found = await get<{ before: Track[]; after: Track[] }>("tracks", { solution }, signal);
    return { before: toTrajectories(found.before), after: toTrajectories(found.after) };
  },
  regulations: (solution: string, signal?: AbortSignal) => get<SolutionRegulations>("regulations", { solution }, signal),
  /** The summary of a compared draft that is no package. */
  draft: (plan: string, signal?: AbortSignal) => get<{ plan: string; demand_ready: boolean; summary: SolutionSummary }>("draft", { plan }, signal),
  build: (plan: string | null, regulation: RegulationChoice | null, label: string) =>
    post<RadJob<{ solution: string }>>("build", { plan, regulation, label }),
  remove: (solution: string) => post<{ solution: string }>("delete", { solution }),
};
