// Sorting and grouping of the flights list in the Agent Solutions dialog.

import { DELAY_BUCKETS, delayBucketIndex } from "@/lib/agentPlanStats";
import type { SaBestSolution } from "@/lib/agentSaTypes";
import type { Trajectory } from "@/lib/models";

export interface AgentFlightRow {
  flightId: string;
  callsign: string;
  origin: string;
  destination: string;
  delayMinutes: number;
  targeted: boolean;
}

export type FlightSortMode = "delay" | "callsign" | "origin" | "destination";
export type FlightGroupMode = "none" | "regulation" | "origin" | "destination" | "delay_class";

export interface AgentFlightGroup<Row extends AgentFlightRow = AgentFlightRow> {
  key: string;
  label: string;
  rows: Row[];
  totalDelayMinutes: number;
  maxDelayMinutes: number;
}

export interface FlightRegulationRef {
  key: string;
  label: string;
}

export function sortFlightRows<Row extends AgentFlightRow>(rows: Row[], mode: FlightSortMode): Row[] {
  const byDelay = (a: Row, b: Row) =>
    Math.abs(b.delayMinutes - a.delayMinutes) > 0.001
      ? b.delayMinutes - a.delayMinutes
      : a.callsign.localeCompare(b.callsign);
  const sorted = [...rows];
  sorted.sort((a, b) => {
    if (mode === "delay") {
      // Flights picked by the regulation stay on top, as before.
      if (a.targeted !== b.targeted) return a.targeted ? -1 : 1;
      return byDelay(a, b);
    }
    const left = mode === "callsign" ? a.callsign : mode === "origin" ? a.origin : a.destination;
    const right = mode === "callsign" ? b.callsign : mode === "origin" ? b.origin : b.destination;
    return left.localeCompare(right) || byDelay(a, b);
  });
  return sorted;
}

/**
 * Groups flights for display. With "regulation", a flight held by several
 * regulations is listed under each of them; flights of no regulation go to "Other flights".
 */
export function groupFlightRows<Row extends AgentFlightRow>(
  rows: Row[],
  groupMode: FlightGroupMode,
  sortMode: FlightSortMode,
  regulationsByFlight?: Map<string, FlightRegulationRef[]> | null,
): AgentFlightGroup<Row>[] {
  const buckets = new Map<string, { label: string; rows: Row[]; order: number }>();
  const add = (key: string, label: string, row: Row, order = 0) => {
    const bucket = buckets.get(key);
    if (bucket) bucket.rows.push(row);
    else buckets.set(key, { label, rows: [row], order });
  };

  for (const row of rows) {
    switch (groupMode) {
      case "origin":
        add(row.origin || "—", `From ${row.origin || "—"}`, row);
        break;
      case "destination":
        add(row.destination || "—", `To ${row.destination || "—"}`, row);
        break;
      case "delay_class": {
        const index = row.delayMinutes > 0 ? delayBucketIndex(row.delayMinutes) : -1;
        const label = index < 0 ? "No delay" : `${DELAY_BUCKETS[index].label} min`;
        add(`class-${index}`, label, row, index);
        break;
      }
      case "regulation": {
        const refs = regulationsByFlight?.get(row.flightId) ?? [];
        if (refs.length === 0) add("other", "Other flights", row);
        for (const ref of refs) add(ref.key, ref.label, row);
        break;
      }
      default:
        add("all", "", row);
        break;
    }
  }

  const groups = Array.from(buckets.entries()).map(([key, bucket]) => {
    let total = 0;
    let max = 0;
    for (const row of bucket.rows) {
      total += row.delayMinutes;
      if (row.delayMinutes > max) max = row.delayMinutes;
    }
    return {
      key,
      label: bucket.label,
      rows: sortFlightRows(bucket.rows, sortMode),
      totalDelayMinutes: total,
      maxDelayMinutes: max,
      order: bucket.order,
    };
  });

  groups.sort((a, b) => {
    if (groupMode === "delay_class") return b.order - a.order;
    if (a.key === "other") return 1;
    if (b.key === "other") return -1;
    return b.totalDelayMinutes - a.totalDelayMinutes || a.label.localeCompare(b.label);
  });

  return groups.map(({ order: _order, ...group }) => group);
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return null;
}

/**
 * Rows of a plan that assigns delays to flights directly (SA, GA, MILP). Names and airports come
 * from the report first, so that flights outside the loaded traffic sample have them too.
 */
export function buildPlanFlightRows(
  solution: SaBestSolution | null | undefined,
  flightsById: Map<string, Trajectory>,
): AgentFlightRow[] {
  const metadata = solution?.flight_metadata_by_flight;
  const rows: AgentFlightRow[] = [];
  for (const [rawId, rawDelay] of Object.entries(solution?.delays_by_flight ?? {})) {
    const flightId = rawId.trim();
    const delayMinutes = Number(rawDelay);
    if (!flightId || !Number.isFinite(delayMinutes)) continue;
    const sim = flightsById.get(flightId);
    const known = metadata?.[flightId];
    rows.push({
      flightId,
      callsign: pickString(known?.callsign, sim?.callSign, flightId) ?? flightId,
      origin: pickString(known?.origin, sim?.origin) ?? "—",
      destination: pickString(known?.destination, sim?.destination) ?? "—",
      delayMinutes,
      targeted: false,
    });
  }
  return sortFlightRows(rows, "delay");
}
