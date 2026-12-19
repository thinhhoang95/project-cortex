import { flightDelta, type ResultFlight, type SectorCounts } from "@/lib/dynamicRad";

// What an edit did to the distance that flights fly: per flight, as a distribution, and per origin, destination and so
// on. Plain functions for the results of the Dynamic RAD page.

// -- distribution ---------------------------------------------------------------------------------------------------------
export interface Distribution {
  n: number;
  sum: number;
  mean: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
}

/** The value below which the part `p` (0 to 1) of the sorted values lies, between two values in a straight line. */
export function quantile(sorted: number[], p: number): number {
  if (!sorted.length) return Number.NaN;
  const at = (sorted.length - 1) * Math.min(1, Math.max(0, p));
  const low = Math.floor(at);
  const high = Math.min(sorted.length - 1, low + 1);
  return sorted[low] + (sorted[high] - sorted[low]) * (at - low);
}

export function distribution(values: number[]): Distribution | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((total, value) => total + value, 0);
  const at = (p: number) => quantile(sorted, p);
  return {
    n: sorted.length,
    sum,
    mean: sum / sorted.length,
    min: sorted[0],
    q1: at(0.25),
    median: at(0.5),
    q3: at(0.75),
    p90: at(0.9),
    p95: at(0.95),
    p99: at(0.99),
    max: sorted[sorted.length - 1],
  };
}

export interface Bin {
  from: number;
  to: number;
  count: number;
}

const STEPS = [1, 2, 5];

/** A width for some `wanted` bins over `span` that people can read: 1, 2 or 5 times a power of ten. */
export function binWidth(span: number, wanted: number): number {
  if (!(span > 0)) return 1;
  const raw = span / Math.max(1, wanted);
  const power = 10 ** Math.floor(Math.log10(raw));
  return (STEPS.find((step) => step * power >= raw) ?? 10) * power;
}

/**
 * Bins of equal width with an edge at zero, so that shorter and longer routes never share a bin. A value on an edge
 * goes to the bin above it; zero itself counts as "not longer" and goes below.
 */
export function histogram(values: number[], wanted = 24): Bin[] {
  if (!values.length) return [];
  const low = Math.min(0, ...values);
  const high = Math.max(0, ...values);
  const width = binWidth(high - low, wanted);
  const first = Math.floor(low / width);
  const last = Math.max(first + 1, Math.ceil(high / width));
  const bins: Bin[] = [];
  for (let k = first; k < last; k += 1) bins.push({ from: k * width, to: (k + 1) * width, count: 0 });
  for (const value of values) {
    const k = value === 0 && first < 0 ? -1 : Math.floor(value / width);
    bins[Math.min(bins.length - 1, Math.max(0, k - first))].count += 1;
  }
  return bins;
}

// -- breakdown ------------------------------------------------------------------------------------------------------------
export type Category = "origin" | "destination" | "pair" | "hour" | "operator" | "rule" | "reason";

export const CATEGORY_LABELS: Record<Category, string> = {
  origin: "Departure aerodrome",
  destination: "Arrival aerodrome",
  pair: "City pair",
  hour: "Hour off block (UTC)",
  operator: "Operator",
  rule: "Edited rule",
  reason: "Reason for planning again",
};

/** The three letters in front of the flight number; nothing for a registration or a callsign that is not known. */
export function operatorOf(callsign: string | undefined): string {
  return /^([A-Z]{3})\d/.exec(callsign ?? "")?.[1] ?? "";
}

function hourOf(eobt: string): string {
  const found = /T(\d{2}):/.exec(eobt) ?? /^(\d{2}):/.exec(eobt);
  return found ? `${found[1]}:00` : "";
}

/** The groups a flight belongs to. One with several edited rules or reasons counts in each of them. */
export function categoryKeys(flight: ResultFlight, category: Category, callsigns: Map<string, string>): string[] {
  switch (category) {
    case "origin":
      return [flight.origin];
    case "destination":
      return [flight.destination];
    case "pair":
      return [`${flight.origin} to ${flight.destination}`];
    case "hour":
      return [hourOf(flight.eobt) || "unknown"];
    case "operator":
      return [operatorOf(callsigns.get(flight.flight_id)) || "other"];
    case "rule":
      return flight.rules.length ? flight.rules : ["none named"];
    case "reason":
      return flight.groups.length ? flight.groups : ["none named"];
  }
}

export interface BreakdownRow {
  key: string;
  flights: number;
  /** With a route before and after: those that the distance can be compared for. */
  compared: number;
  longer: number;
  shorter: number;
  total: number;
  mean: number | null;
  median: number | null;
  /** The longest extra distance of one flight. */
  worst: number | null;
}

export type BreakdownSort = { by: "key" | "flights" | "total" | "mean" | "median" | "worst"; descending: boolean };

export function breakdown(flights: ResultFlight[], category: Category, callsigns: Map<string, string>): BreakdownRow[] {
  const groups = new Map<string, { flights: number; deltas: number[] }>();
  for (const flight of flights) {
    const delta = flightDelta(flight);
    for (const key of categoryKeys(flight, category, callsigns)) {
      const group = groups.get(key) ?? { flights: 0, deltas: [] };
      group.flights += 1;
      if (delta !== null) group.deltas.push(delta);
      groups.set(key, group);
    }
  }
  return [...groups].map(([key, { flights: n, deltas }]) => {
    const found = distribution(deltas);
    return {
      key,
      flights: n,
      compared: deltas.length,
      longer: deltas.filter((value) => value > 0).length,
      shorter: deltas.filter((value) => value < 0).length,
      total: found?.sum ?? 0,
      mean: found?.mean ?? null,
      median: found?.median ?? null,
      worst: found?.max ?? null,
    };
  });
}

/** By the signed value: descending puts the most extra distance first. Rows without a value come last. */
export function sortBreakdown(rows: BreakdownRow[], sort: BreakdownSort): BreakdownRow[] {
  const sign = sort.descending ? -1 : 1;
  const byKey = (a: BreakdownRow, b: BreakdownRow) => a.key.localeCompare(b.key, "en", { numeric: true });
  if (sort.by === "key") return [...rows].sort((a, b) => sign * byKey(a, b));
  const by = sort.by;
  return [...rows].sort((a, b) => {
    const [x, y] = [a[by], b[by]];
    if (x === null || y === null) return x === y ? byKey(a, b) : x === null ? 1 : -1;
    return sign * (x - y) || byKey(a, b);
  });
}

/** The extra distance of the flights that have a route before and after. */
export function deltas(flights: ResultFlight[]): number[] {
  return flights.map(flightDelta).filter((value): value is number => value !== null);
}

// -- sectors --------------------------------------------------------------------------------------------------------------
/** The counts of some sectors added up, slot by slot. Open sectors do not overlap, so no aircraft is counted twice. */
export function sumSectors(sectors: SectorCounts[], slots: number, metrics: number, id = "*"): SectorCounts {
  const add = (pick: (sector: SectorCounts) => number[][] | undefined) =>
    Array.from({ length: slots }, (_, slot) =>
      Array.from({ length: metrics }, (_, m) => sectors.reduce((sum, sector) => sum + (pick(sector)?.[slot]?.[m] ?? 0), 0)),
    );
  const compared = sectors.some((sector) => sector.edited);
  return {
    sector_id: id,
    open_samples: Array.from({ length: slots }, (_, slot) => Math.max(0, ...sectors.map((sector) => sector.open_samples[slot] ?? 0))),
    base: add((sector) => sector.base),
    edited: compared ? add((sector) => sector.edited ?? sector.base) : undefined,
    min_fl: null,
    max_fl: null,
  };
}

// -- flights over the day ------------------------------------------------------------------------------------------------

/** As the entry and occupancy counts of the traffic volumes: sums over one hour, every 15 minutes. */
export const WINDOW_S = 3600;
export const STRIDE_S = 900;

export interface WindowCounts {
  /** Start of each window, seconds since midnight; a window runs from its start for `window` seconds. */
  starts: number[];
  window: number;
  /** Flights that take off within the window: each flight is in four windows of one hour every 15 minutes. */
  entering: number[];
  /** Flights that are in the air at some moment of the window. */
  present: number[];
}

/**
 * How many of the flights each window holds. The windows cover the day, and go on past midnight as long as a flight is
 * still in the air.
 */
export function windowCounts(flights: readonly { t0: number; t1: number }[], window = WINDOW_S, stride = STRIDE_S): WindowCounts {
  const last = flights.reduce((latest, flight) => Math.max(latest, flight.t1), 86400 - 1);
  const count = Math.floor(last / stride) + 1;
  const starts = Array.from({ length: count }, (_, index) => index * stride);
  const entering = new Array<number>(count).fill(0);
  const present = new Array<number>(count).fill(0);
  for (const flight of flights) {
    if (!(flight.t1 >= flight.t0)) continue;
    // the windows [s, s + window) with s <= t0 < s + window
    const off = Math.floor(flight.t0 / stride);
    for (let index = Math.max(0, Math.floor((flight.t0 - window) / stride) + 1); index <= off && index < count; index++) entering[index]++;
    // the windows that overlap the flight: s <= t1 and s + window > t0
    const down = Math.min(count - 1, Math.floor(flight.t1 / stride));
    for (let index = Math.max(0, Math.floor((flight.t0 - window) / stride) + 1); index <= down; index++) present[index]++;
  }
  return { starts, window, entering, present };
}
